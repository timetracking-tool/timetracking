import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { exportSeedConfig, seedFromExports } from './export-seed';
import { parseSqlInserts } from './sql-export';

describe('parseSqlInserts', () => {
  it('reads strings, escapes, numbers, NULL and multi-row statements', () => {
    const rows = parseSqlInserts(`
      INSERT INTO Timetrax.dbo.T ([a], b, c, d) VALUES
        (N'O''Brien, Ltd', 12, NULL, -1.5E2),
        ('x)y', 0.25, '', 3);
      INSERT INTO Timetrax.dbo.T (a, b, c, d) VALUES ('second', 1, 2, 3);`);
    expect(rows).toEqual([
      { a: "O'Brien, Ltd", b: 12, c: null, d: -150 },
      { a: 'x)y', b: 0.25, c: '', d: 3 },
      { a: 'second', b: 1, c: 2, d: 3 },
    ]);
  });

  it('rejects malformed values', () => {
    expect(() => parseSqlInserts("INSERT INTO T (a) VALUES (oops);")).toThrow('Unexpected value');
    expect(() => parseSqlInserts("INSERT INTO T (a) VALUES ('open);")).toThrow('Unterminated string');
  });
});

describe('exportSeedConfig', () => {
  it('is off without SEED_EXPORT_DIR and needs a person and an admin with it', () => {
    expect(exportSeedConfig({})).toBeNull();
    expect(() => exportSeedConfig({ SEED_EXPORT_DIR: 'db' })).toThrow('SEED_PERSON and SEED_ADMIN');
    expect(exportSeedConfig({ SEED_EXPORT_DIR: 'db', SEED_PERSON: 'jdoe', SEED_ADMIN: 'admin', SEED_APPROVER: ' ' })).toEqual({
      dir: 'db',
      person: 'jdoe',
      admin: 'admin',
      approver: undefined,
    });
  });
});

describe('seedFromExports (synthetic exports)', () => {
  let dir: string;
  const now = new Date('2026-12-16T12:00:00Z');
  const write = (file: string, sql: string) => writeFileSync(join(dir, file), sql);

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'tt-export-'));
    write(
      'UserMaster_202612010000.sql',
      `INSERT INTO Timetrax.dbo.UserMaster (usr_ID, usr_Password, usr_Name, usr_Email, usr_Type, usr_Status, usr_Phone, usr_Cost, usr_MgrId) VALUES
        ('jdoe', 'hunter2', 'John Doe', 'john.doe@example.com', 'Resource', 'Active', '555 0100', 99.5, 'JBLOGGS'),
        ('jbloggs', 'secret', 'Joe Bloggs', 'joe.bloggs@example.com', 'Resource', 'Active', NULL, NULL, NULL),
        ('admin', 'admin', 'Site Admin', NULL, 'Administrator', 'Active', NULL, NULL, NULL);`,
    );
    // No proj_id column: ids come from the task and assignment references (10, 11).
    write(
      'ProjectMaster_202612010000.sql',
      `INSERT INTO Timetrax.dbo.ProjectMaster (proj_customerid, proj_name, proj_status, proj_startdate, proj_Manager, proj_Expense) VALUES
        (5, 'Pipeline', 'Active', '2026-01-01 00:00:00.0', 'JBloggs', 'No'),
        (5, 'Archive', 'Inactive', '1900-01-01 00:00:00.0', NULL, 'No');`,
    );
    write(
      'ProjectResources_202612010000.sql',
      `INSERT INTO Timetrax.dbo.ProjectResources (res_ResourceId, res_ProjectId, res_FromDate, res_ToDate, res_DefaultBillingRate, res_Cost) VALUES
        ('JDOE', 10, '2026-01-01 00:00:00.0', NULL, 150, 80),
        ('jdoe', 11, '2025-01-01 00:00:00.0', '2025-06-30 00:00:00.0', 150, 80);`,
    );
    write(
      'ProjectTasks_202612010000.sql',
      `INSERT INTO Timetrax.dbo.ProjectTasks (task_id, task_projectid, task_name) VALUES (1, 10, 'Build'), (2, 10, 'Holiday'), (3, 11, 'Build');`,
    );
    // An older export of the same table is ignored.
    write('UserMaster_202501010000.sql', `INSERT INTO Timetrax.dbo.UserMaster (usr_ID, usr_Name) VALUES ('old', 'Old');`);
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('never loads passwords, phone numbers, costs or rates', () => {
    const { tables } = seedFromExports(now, { dir, person: 'jdoe', admin: 'admin' });
    expect(tables.UserMaster.map((u) => u.usr_ID)).toEqual(['jdoe', 'jbloggs', 'admin']);
    for (const u of tables.UserMaster) expect([u.usr_Password, u.usr_Phone, u.usr_Cost]).toEqual(['', null, null]);
    for (const r of tables.ProjectResources) expect([r.res_DefaultBillingRate, r.res_Cost]).toEqual([0, 0]);
  });

  it('infers project ids, matches ids without case and routes to the project manager', () => {
    const { tables } = seedFromExports(now, { dir, person: 'jdoe', admin: 'admin' });
    expect(tables.ProjectMaster.map((p) => [p.proj_id, p.proj_name, p.proj_Manager])).toEqual([
      [10, 'Pipeline', 'jbloggs'],
      [11, 'Archive', null],
    ]);
    expect(tables.ProjectMaster[1]!.proj_startdate).toBeNull(); // 1900-01-01 means blank
    expect(tables.UserMaster[0]!.usr_MgrId).toBe('jbloggs');
    expect(tables.ProjectResources.map((r) => r.res_ResourceId)).toEqual(['jdoe', 'jdoe']);
    expect(tables.RouteApproval.map((r) => [r.rta_ProjectId, r.rta_ApprovalType, r.rta_Route1])).toEqual([
      [10, 'T', 'jbloggs'],
      [10, 'E', 'jbloggs'],
    ]);
    expect(tables.CustomerMaster).toEqual([expect.objectContaining({ cust_Id: 5, cust_Name: 'Customer 5' })]);
  });

  it("generates the person's activity and picks an approver from their projects", () => {
    const { tables, personas } = seedFromExports(now, { dir, person: 'John', admin: 'admin' });
    expect(personas).toEqual([
      { userId: 'jdoe', name: 'John Doe', role: 'Resource' },
      { userId: 'jbloggs', name: 'Joe Bloggs', role: 'Approver' },
      { userId: 'admin', name: 'Site Admin', role: 'Administrator' },
    ]);
    const own = tables.TimeSheetHeader.filter((h) => h.tsh_ResourceID === 'jdoe' && h.tsh_ProjectID === 10);
    expect(own.length).toBeGreaterThan(3);
    expect(new Set(own.map((h) => h.tsh_Status))).toEqual(new Set([10, 15, 20, 90]));
    // Only the current project gets activity; the ended assignment stays empty.
    expect(tables.TimeSheetHeader.some((h) => h.tsh_ProjectID === 11)).toBe(false);
  });

  it('explains what is missing', () => {
    rmSync(join(dir, 'ProjectMaster_202612010000.sql'));
    expect(() => seedFromExports(now, { dir, person: 'jdoe', admin: 'admin' })).toThrow('needs UserMaster_*.sql and ProjectMaster_*.sql');
  });
});
