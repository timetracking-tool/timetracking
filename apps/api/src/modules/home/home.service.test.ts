import { addDays, todayIso, weekStartOf } from '@timetrax/shared';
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
import { MeService } from '../me/me.service';
import { TimeService } from '../time/time.service';
import { WorkflowService } from '../workflow/workflow.service';
import { HomeService } from './home.service';

describe('Home', () => {
  let db: MemoryDb;
  let home: HomeService;
  let time: TimeService;
  const user = (id: string) => db.tables.UserMaster.find((u) => u.usr_ID === id)!;

  beforeEach(() => {
    db = new MemoryDb();
    const users = new MemoryUsersRepository(db);
    const projects = new MemoryProjectsRepository(db);
    const timesheets = new MemoryTimesheetsRepository(db);
    const expenses = new MemoryExpensesRepository(db);
    time = new TimeService(projects, timesheets, expenses, new MemoryStatusReportsRepository(db), new WorkflowService(users, new MemoryRouteLogRepository(db)));
    home = new HomeService(time, new MeService(users, timesheets, expenses, projects));
  });

  it('lists rejected and overdue weeks, never status reports', async () => {
    const lastWeek = addDays(weekStartOf(todayIso()), -7);
    db.tables.StatusReport = db.tables.StatusReport.filter((r) => r.SR_ResourceId !== 'res01');
    const missingReports = (await time.week(user('res01'), lastWeek)).projects.filter((p) => p.requiresStatusReport && !p.statusReportDone);
    expect(missingReports.length).toBeGreaterThan(0); // would have been listed before

    const view = await home.home(user('res01'), false);
    const kinds = new Set(view.attention.map((a) => a.kind));
    expect(kinds.has('rejected')).toBe(true);
    expect([...kinds].every((k) => ['rejected', 'overdue'].includes(k))).toBe(true);
    expect(view.attention.some((a) => /status report/i.test(a.text))).toBe(false);
    for (const a of view.attention) expect(a.link).toMatch(/^\/time\/\d{4}-\d{2}-\d{2}/);
  });

  it('tells approvers how many items wait for them', async () => {
    const view = await home.home(user('apprA'), true);
    const item = view.attention.find((a) => a.kind === 'approvals');
    expect(item).toMatchObject({ link: '/approvals' });
    expect(item!.text).toMatch(/^\d+ /);
  });

  it('keeps status reports on each project instead', async () => {
    const view = await home.home(user('res01'), false);
    expect(view.projects.some((p) => p.statusReport === 'due' || p.statusReport === 'done')).toBe(true);
  });
});
