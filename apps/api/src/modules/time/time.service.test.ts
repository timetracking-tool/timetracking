import { addDays, Cell, StatusCode, weekStartOf } from '@timetrax/shared';
import { ConflictException } from '@nestjs/common';
import { beforeEach, describe, expect, it } from 'vitest';
import { MemoryDb } from '../../db/memory/memory-db';
import {
  MemoryExpensesRepository,
  MemoryProjectsRepository,
  MemoryRouteLogRepository,
  MemoryStatusReportsRepository,
  MemoryTimesheetsRepository,
  MemoryUsersRepository,
} from '../../db/memory/memory.repositories';
import { WorkflowService } from '../workflow/workflow.service';
import { TimeService, weekVersion } from './time.service';

describe('saving hours with versions (NF-04)', () => {
  let db: MemoryDb;
  let time: TimeService;
  const user = () => db.tables.UserMaster.find((u) => u.usr_ID === 'res01')!;

  beforeEach(() => {
    db = new MemoryDb();
    const workflow = new WorkflowService(new MemoryUsersRepository(db), new MemoryRouteLogRepository(db));
    time = new TimeService(
      new MemoryProjectsRepository(db),
      new MemoryTimesheetsRepository(db),
      new MemoryExpensesRepository(db),
      new MemoryStatusReportsRepository(db),
      workflow,
    );
  });

  /** A week ahead with an editable project, and a cell for its first task. */
  async function editableWeek() {
    for (let i = 1; i < 8; i++) {
      const weekStart = addDays(weekStartOf(new Date().toISOString().slice(0, 10)), 7 * i);
      const view = await time.week(user(), weekStart);
      const pw = view.projects.find((p) => p.allowedActions.includes('save') && p.tasks.length);
      if (pw) {
        const cell = (billable: number): Cell => ({
          taskId: pw.tasks[0]!.taskId,
          date: view.days[0]!,
          billable,
          nonBillable: 0,
          billableDescription: '',
          nonBillableDescription: '',
        });
        return { weekStart, pw, cell };
      }
    }
    throw new Error('no editable week in the sample data');
  }

  const conflictsOf = async (p: Promise<unknown>) => {
    const e = await p.catch((err: unknown) => err);
    expect(e).toBeInstanceOf(ConflictException);
    return ((e as ConflictException).getResponse() as { conflicts: unknown }).conflicts;
  };

  it('saves from the current version and returns a new one', async () => {
    const { weekStart, pw, cell } = await editableWeek();
    const saved = await time.save(user(), weekStart, { timesheets: [{ projectId: pw.projectId, baseVersion: pw.version, cells: [cell(4)] }] });
    const after = saved.projects.find((p) => p.projectId === pw.projectId)!;
    expect(after.cells.map((c) => c.billable)).toEqual([4]);
    expect(after.version).not.toBe(pw.version);
  });

  it('refuses a save based on an old version, and saves nothing', async () => {
    const { weekStart, pw, cell } = await editableWeek();
    await time.save(user(), weekStart, { timesheets: [{ projectId: pw.projectId, baseVersion: pw.version, cells: [cell(4)] }] });

    // A second device still holds the first version.
    const stale = time.save(user(), weekStart, { timesheets: [{ projectId: pw.projectId, baseVersion: pw.version, cells: [cell(8)] }] });
    expect(await conflictsOf(stale)).toEqual([{ projectId: pw.projectId, reason: 'changed' }]);
    const now = (await time.week(user(), weekStart)).projects.find((p) => p.projectId === pw.projectId)!;
    expect(now.cells.map((c) => c.billable)).toEqual([4]);
  });

  it('reports a week that was submitted meanwhile as locked', async () => {
    const { weekStart, pw, cell } = await editableWeek();
    const saved = await time.save(user(), weekStart, { timesheets: [{ projectId: pw.projectId, baseVersion: pw.version, cells: [cell(4)] }] });
    const version = saved.projects.find((p) => p.projectId === pw.projectId)!.version;
    const header = db.tables.TimeSheetHeader.find((h) => h.tsh_ID === saved.projects.find((p) => p.projectId === pw.projectId)!.timesheetId)!;
    header.tsh_Status = StatusCode.Submitted; // e.g. submitted in classic Timetrax

    const locked = time.save(user(), weekStart, { timesheets: [{ projectId: pw.projectId, baseVersion: version, cells: [cell(8)] }] });
    expect(await conflictsOf(locked)).toEqual([{ projectId: pw.projectId, reason: 'locked' }]);
  });

  it('versions ignore cell order but not hours or status', () => {
    const a: Cell = { taskId: 1, date: '2026-12-14', billable: 1, nonBillable: 0, billableDescription: '', nonBillableDescription: '' };
    const b: Cell = { ...a, date: '2026-12-15' };
    expect(weekVersion(10, [a, b])).toBe(weekVersion(10, [b, a]));
    expect(weekVersion(10, [a])).not.toBe(weekVersion(10, [{ ...a, billable: 2 }]));
    expect(weekVersion(10, [a])).not.toBe(weekVersion(20, [a]));
  });
});

