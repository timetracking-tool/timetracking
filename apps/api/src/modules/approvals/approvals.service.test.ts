import { StatusCode } from '@timetrax/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { MemoryDb } from '../../db/memory/memory-db';
import {
  MemoryExpensesRepository,
  MemoryProjectsRepository,
  MemoryReceiptsRepository,
  MemoryReferenceRepository,
  MemoryRouteLogRepository,
  MemoryStatusReportsRepository,
  MemoryTimesheetsRepository,
  MemoryUsersRepository,
} from '../../db/memory/memory.repositories';
import { MemoryFileStorage } from '../../storage/file-storage';
import { ExpensesService } from '../expenses/expenses.service';
import { ReceiptReader } from '../expenses/receipt-reader';
import { ReceiptsService } from '../expenses/receipts.service';
import { TimeService } from '../time/time.service';
import { WorkflowService } from '../workflow/workflow.service';
import { ApprovalsService } from './approvals.service';

class NoReader extends ReceiptReader {
  readonly available = false;
  async read(): Promise<never> {
    throw new Error('not used');
  }
}

describe('recall and bulk approve', () => {
  let db: MemoryDb;
  let approvals: ApprovalsService;
  let time: TimeService;
  let expenses: ExpensesService;
  const user = (id: string) => db.tables.UserMaster.find((u) => u.usr_ID === id)!;
  const header = (id: number) => db.tables.TimeSheetHeader.find((h) => h.tsh_ID === id)!;

  beforeEach(() => {
    db = new MemoryDb();
    const users = new MemoryUsersRepository(db);
    const projects = new MemoryProjectsRepository(db);
    const timesheets = new MemoryTimesheetsRepository(db);
    const expenseRepo = new MemoryExpensesRepository(db);
    const reference = new MemoryReferenceRepository(db);
    const routeLog = new MemoryRouteLogRepository(db);
    const workflow = new WorkflowService(users, routeLog);
    const receipts = new ReceiptsService(
      expenseRepo,
      new MemoryReceiptsRepository(db),
      projects,
      reference,
      routeLog,
      new MemoryFileStorage(),
      new NoReader(),
    );
    time = new TimeService(projects, timesheets, expenseRepo, new MemoryStatusReportsRepository(db), workflow);
    expenses = new ExpensesService(expenseRepo, projects, reference, timesheets, workflow, receipts);
    approvals = new ApprovalsService(timesheets, expenseRepo, projects, routeLog, workflow, time, expenses, receipts);
  });

  it('recalls a timesheet nobody has acted on, back to draft', async () => {
    const inbox = await approvals.inbox(user('apprA'), 'pending', 'timesheet');
    const item = inbox.find((i) => i.resource.id === 'res01')!;
    expect(header(item.id).tsh_Status).toBe(StatusCode.Submitted);

    const r = await time.recall(user('res01'), item.id);
    expect(r.status.status).toBe('draft');
    expect(header(item.id).tsh_NextApproval).toBeNull();
    const log = db.tables.RouteLog.filter((l) => l.rtl_ApprovalId === item.id && l.rtl_ApprovalType === 'T').at(-1)!;
    expect([log.rtl_FromStatus, log.rtl_ToStatus, log.rtl_ApproverId]).toEqual([20, 10, null]);
    expect((await approvals.inbox(user('apprA'), 'pending', 'timesheet')).some((i) => i.id === item.id)).toBe(false);

    await expect(time.recall(user('res01'), item.id)).rejects.toThrow('Only submitted items');
    await expect(time.recall(user('res02'), item.id)).rejects.toThrow('someone else');
  });

  it('recalls a submitted expense report and allows resubmitting it', async () => {
    const h = db.tables.ExpenseHeader.find((e) => e.exh_ResourceID === 'res01' && e.exh_Status === StatusCode.Submitted)!;
    expect((await expenses.get(user('res01'), h.exh_ID)).allowedActions).toEqual(['recall']);
    const report = await expenses.recall(user('res01'), h.exh_ID);
    expect(report.status.status).toBe('draft');
    expect(report.allowedActions).toEqual(['save', 'submit']); // not 'delete': it was submitted once
    const again = await expenses.submit(user('res01'), h.exh_ID);
    expect(again.status.status).toBe('submitted');
    expect(h.exh_resubmittedDate).not.toBeNull();
  });

  it('deletes only drafts that were never submitted', async () => {
    const h = db.tables.ExpenseHeader.find((e) => e.exh_ResourceID === 'res01' && e.exh_Status === StatusCode.Submitted)!;
    await expenses.recall(user('res01'), h.exh_ID);
    await expect(expenses.remove(user('res01'), h.exh_ID)).rejects.toThrow('never submitted');

    const fresh = db.tables.ExpenseHeader.find((e) => e.exh_ResourceID === 'res01' && e.exh_Status === StatusCode.New && !e.exh_SubmittedDate)!;
    await expect(expenses.remove(user('res02'), fresh.exh_ID)).rejects.toThrow();
    await expenses.remove(user('res01'), fresh.exh_ID);
    expect(db.tables.ExpenseHeader.some((e) => e.exh_ID === fresh.exh_ID)).toBe(false);
  });

  it('refuses to recall once an approver has acted', async () => {
    const step2 = db.tables.TimeSheetHeader.find((h) => h.tsh_ResourceID === 'res01' && h.tsh_Status === 30)!;
    await expect(time.recall(user('res01'), step2.tsh_ID)).rejects.toThrow('already acted');
  });

  it('offers recall only while waiting on the first approver', async () => {
    const id = db.tables.TimeSheetHeader.find((h) => h.tsh_ResourceID === 'res01' && h.tsh_Status === 20)!;
    const ws = id.tsh_StartWeekDate.toISOString().slice(0, 10);
    const week = await time.week(user('res01'), ws);
    expect(week.projects.find((p) => p.projectId === id.tsh_ProjectID)!.allowedActions).toEqual(['recall']);
  });

  it('bulk-approves clean timesheets and skips flagged or foreign ones', async () => {
    const inbox = await approvals.inbox(user('apprA'), 'pending', 'timesheet');
    const clean = inbox.filter((i) => i.advisories === 0);
    const flagged = inbox.filter((i) => i.advisories > 0);
    expect(clean.length).toBeGreaterThan(0);
    expect(flagged.length).toBeGreaterThan(0);
    const foreign = db.tables.TimeSheetHeader.find((h) => h.tsh_NextApproval === 'apprB' && h.tsh_Status === 20)!;

    const r = await approvals.bulkApprove(user('apprA'), [...inbox.map((i) => i.id), foreign.tsh_ID]);
    expect(r.approved.map((a) => a.id).sort()).toEqual(clean.map((i) => i.id).sort());
    expect(r.skipped.map((s) => s.id).sort()).toEqual([...flagged.map((i) => i.id), foreign.tsh_ID].sort());
    expect(r.skipped.find((s) => s.id === foreign.tsh_ID)!.reason).toContain('not assigned to you');
    for (const i of clean) expect(header(i.id).tsh_NextApproval).not.toBe('apprA');
    for (const i of flagged) expect(header(i.id).tsh_Status).toBe(StatusCode.Submitted);
  });
});
