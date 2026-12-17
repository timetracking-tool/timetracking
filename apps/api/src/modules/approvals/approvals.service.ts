import { ConflictException, ForbiddenException, HttpException, Injectable, NotFoundException } from '@nestjs/common';
import {
  addDays,
  ApprovalItem,
  ApprovalTab,
  BulkApproveResult,
  Cell,
  daysBetween,
  DecisionResult,
  DocType,
  ExpenseLine,
  ExpenseReview,
  isWeekend,
  StatusCode,
  TimesheetReview,
  todayIso,
  weekDays,
  weekEndOf,
} from '@timetrax/shared';
import { fromIso, isoOf, round2 } from '../../common/dates';
import {
  ExpensesRepository,
  ProjectsRepository,
  RouteLogRepository,
  TimesheetsRepository,
} from '../../db/repositories';
import type { ExpenseHeader, ProjectTasks, TimeSheetHeader, UserMaster } from '../../db/tables';
import { expenseRoute, ExpensesService } from '../expenses/expenses.service';
import { ReceiptsService } from '../expenses/receipts.service';
import { TimeService } from '../time/time.service';
import { compactRoute, WorkflowService } from '../workflow/workflow.service';

const tsRoute = (h: TimeSheetHeader) => compactRoute([h.tsh_Route1, h.tsh_Route2, h.tsh_Route3, h.tsh_Route4, h.tsh_Route5]);
const pending = (code: number | null) => code != null && code >= StatusCode.Submitted && code < StatusCode.Approved;

@Injectable()
export class ApprovalsService {
  constructor(
    private readonly timesheets: TimesheetsRepository,
    private readonly expenses: ExpensesRepository,
    private readonly projects: ProjectsRepository,
    private readonly routeLog: RouteLogRepository,
    private readonly workflow: WorkflowService,
    private readonly time: TimeService,
    private readonly expenseService: ExpensesService,
    private readonly receipts: ReceiptsService,
  ) {}

  async inbox(user: UserMaster, tab: ApprovalTab, type?: DocType): Promise<ApprovalItem[]> {
    let tsHeaders: TimeSheetHeader[] = [];
    let exHeaders: ExpenseHeader[] = [];
    if (tab === 'pending') {
      [tsHeaders, exHeaders] = await Promise.all([
        this.timesheets.findHeaders({ nextApproval: user.usr_ID }),
        this.expenses.findHeaders({ nextApproval: user.usr_ID }),
      ]);
      tsHeaders = tsHeaders.filter((h) => pending(h.tsh_Status));
      exHeaders = exHeaders.filter((h) => pending(h.exh_Status));
    } else {
      // Documents this person decided on, from RouteLog (what legacy ?type=A/R lists is not determined).
      const logs = (await this.routeLog.findByApprover(user.usr_ID)).filter((l) =>
        tab === 'rejected' ? l.rtl_ToStatus === StatusCode.Rejected : l.rtl_ToStatus !== StatusCode.Rejected,
      );
      const tsIds = [...new Set(logs.filter((l) => l.rtl_ApprovalType.trim() === 'T').map((l) => l.rtl_ApprovalId))];
      const exIds = [...new Set(logs.filter((l) => l.rtl_ApprovalType.trim() === 'E').map((l) => l.rtl_ApprovalId))];
      [tsHeaders, exHeaders] = await Promise.all([
        tsIds.length ? this.timesheets.findHeaders({ ids: tsIds }) : [],
        exIds.length ? this.expenses.findHeaders({ ids: exIds }) : [],
      ]);
    }
    const names = await this.workflow.names();
    const items: ApprovalItem[] = [];
    if (type !== 'expense') for (const h of tsHeaders) items.push(await this.timesheetItem(h, names));
    if (type !== 'timesheet') for (const h of exHeaders) items.push(await this.expenseItem(h, names));
    return items.sort((a, b) => b.weekStart.localeCompare(a.weekStart) || a.resource.name.localeCompare(b.resource.name));
  }

  async reviewTimesheet(user: UserMaster, id: number): Promise<TimesheetReview> {
    const h = await this.timesheets.findHeaderById(id);
    if (!h) throw new NotFoundException('Timesheet not found.');
    const route = tsRoute(h);
    await this.assertCanView(user, route, id, 'T');
    const names = await this.workflow.names();
    const weekStart = isoOf(h.tsh_StartWeekDate);
    const days = weekDays(weekStart);
    const tasks = await this.projects.findTasks(h.tsh_ProjectID);
    const cells = await this.time.cellsOf(id);

    const flags = timesheetFlags(weekStart, cells, tasks);
    const leaveIds = leaveTaskIds(tasks);

    const others = (await this.timesheets.findHeaders({ resourceId: h.tsh_ResourceID, weekStart: h.tsh_StartWeekDate }))
      .filter((o) => o.tsh_ID !== id);
    const otherProjects = await Promise.all(
      others.map(async (o) => ({
        projectName: (await this.projects.findProject(o.tsh_ProjectID))?.proj_name ?? '',
        hours: round2(o.tsh_TotalHrs),
        status: this.workflow.statusInfo(o.tsh_Status, tsRoute(o), o.tsh_NextApproval, o.tsh_Paid, names),
      })),
    );
    const lastWeeks = await Promise.all(
      [1, 2, 3, 4].map(async (n) => {
        const ws = addDays(weekStart, -7 * n);
        const prev = await this.timesheets.findHeader(h.tsh_ProjectID, h.tsh_ResourceID, fromIso(ws));
        return { weekStart: ws, hours: round2(prev?.tsh_TotalHrs ?? 0) };
      }),
    );

    const expenseHeader = await this.expenses.findHeader(h.tsh_ProjectID, h.tsh_ResourceID, h.tsh_StartWeekDate);
    const expenseOpenable =
      !!expenseHeader &&
      (await this.assertCanView(user, expenseRoute(expenseHeader), expenseHeader.exh_ID, 'E').then(
        () => true,
        () => false,
      ));

    return {
      item: await this.timesheetItem(h, names),
      days,
      tasks: tasks.map((t) => ({ taskId: t.task_id, name: t.task_name, description: t.task_description, isLeave: leaveIds.has(t.task_id) })),
      cells,
      route: this.workflow.people(route, names),
      timeline: await this.workflow.timeline('T', id, h.tsh_Status, route, h.tsh_SubmittedDate, names),
      flags,
      otherProjects,
      lastWeeks,
      expense: await this.time.weekExpense(expenseHeader, names),
      expenseOpenable,
      canDecide: pending(h.tsh_Status) && h.tsh_NextApproval?.trim() === user.usr_ID,
    };
  }

  async reviewExpense(user: UserMaster, id: number): Promise<ExpenseReview> {
    const h = await this.expenses.findHeaderById(id);
    if (!h) throw new NotFoundException('Expense report not found.');
    const route = expenseRoute(h);
    await this.assertCanView(user, route, id, 'E');
    const names = await this.workflow.names();
    const lines = await this.expenseService.lines(id);
    const flags = expenseFlags(lines);
    return {
      item: await this.expenseItem(h, names),
      description: h.exh_Description,
      conversionRate: h.exh_ConversionRate,
      convertedAmount: h.exh_ConvertedAmount,
      lines,
      receipts: await this.receipts.list(id),
      route: this.workflow.people(route, names),
      timeline: await this.workflow.timeline('E', id, h.exh_Status, route, h.exh_SubmittedDate, names),
      flags,
      canDecide: pending(h.exh_Status) && h.exh_NextApproval?.trim() === user.usr_ID,
    };
  }

  async approve(user: UserMaster, docType: DocType, id: number): Promise<DecisionResult> {
    const names = await this.workflow.names();
    if (docType === 'timesheet') return this.approveTimesheet(user, await this.decidableTimesheet(user, id), names);
    const h = await this.decidableExpense(user, id);
    const route = expenseRoute(h);
    const next = this.workflow.afterApprove(h.exh_Status!, route);
    const now = new Date();
    const updated = await this.expenses.updateHeader(id, {
      exh_Status: next.code,
      exh_NextApproval: next.next,
      exh_StatusDate: now,
      exh_ApprovedBy: next.code === StatusCode.Approved ? user.usr_ID : h.exh_ApprovedBy,
      exh_approvedDate: next.code === StatusCode.Approved ? now : h.exh_approvedDate,
    });
    await this.workflow.log('E', id, h.exh_RouteID, h.exh_Status, next.code, user.usr_ID);
    return {
      status: this.workflow.statusInfo(updated.exh_Status, route, updated.exh_NextApproval, updated.exh_paid, names),
      message: next.next ? `Approved. Forwarded to ${names.get(next.next) ?? next.next}.` : 'Approved.',
    };
  }

  /**
   * NF-24: approves each timesheet that is still mine and has no advisories; the rest
   * are skipped with a reason, so one stale row doesn't block the others.
   */
  async bulkApprove(user: UserMaster, ids: number[]): Promise<BulkApproveResult> {
    const names = await this.workflow.names();
    const result: BulkApproveResult = { approved: [], skipped: [] };
    for (const id of [...new Set(ids)]) {
      try {
        const h = await this.decidableTimesheet(user, id);
        const flags = timesheetFlags(isoOf(h.tsh_StartWeekDate), await this.time.cellsOf(id), await this.projects.findTasks(h.tsh_ProjectID));
        if (flags.length) {
          result.skipped.push({ id, reason: `Has ${flags.length === 1 ? 'a flag' : `${flags.length} flags`}. Review it on its own.` });
          continue;
        }
        const r = await this.approveTimesheet(user, h, names);
        result.approved.push({ id, message: r.message });
      } catch (e) {
        if (!(e instanceof HttpException)) throw e;
        result.skipped.push({ id, reason: e.message });
      }
    }
    return result;
  }

  private async approveTimesheet(user: UserMaster, h: TimeSheetHeader, names: Map<string, string>): Promise<DecisionResult> {
    const route = tsRoute(h);
    const next = this.workflow.afterApprove(h.tsh_Status, route);
    const updated = await this.timesheets.updateHeader(h.tsh_ID, {
      tsh_Status: next.code,
      tsh_NextApproval: next.next,
      tsh_StatusDate: new Date(),
      tsh_ApprovedBy: next.code === StatusCode.Approved ? user.usr_ID : h.tsh_ApprovedBy,
    });
    await this.workflow.log('T', h.tsh_ID, h.tsh_ApprovingRouteID, h.tsh_Status, next.code, user.usr_ID);
    return {
      status: this.workflow.statusInfo(updated.tsh_Status, route, updated.tsh_NextApproval, updated.tsh_Paid, names),
      message: next.next ? `Approved. Forwarded to ${names.get(next.next) ?? next.next}.` : 'Approved.',
    };
  }

  async reject(user: UserMaster, docType: DocType, id: number, reason: string): Promise<DecisionResult> {
    const names = await this.workflow.names();
    const now = new Date();
    if (docType === 'timesheet') {
      const h = await this.decidableTimesheet(user, id);
      const updated = await this.timesheets.updateHeader(id, {
        tsh_Status: StatusCode.Rejected,
        tsh_NextApproval: null,
        tsh_StatusDate: now,
        tsh_RejectComments: reason,
      });
      await this.workflow.log('T', id, h.tsh_ApprovingRouteID, h.tsh_Status, StatusCode.Rejected, user.usr_ID);
      return { status: this.workflow.statusInfo(updated.tsh_Status, tsRoute(h), null, updated.tsh_Paid, names), message: 'Rejected.' };
    }
    const h = await this.decidableExpense(user, id);
    const updated = await this.expenses.updateHeader(id, {
      exh_Status: StatusCode.Rejected,
      exh_NextApproval: null,
      exh_StatusDate: now,
      exh_rejectedDate: now,
      exh_RejectComments: reason,
    });
    await this.workflow.log('E', id, h.exh_RouteID, h.exh_Status, StatusCode.Rejected, user.usr_ID);
    return { status: this.workflow.statusInfo(updated.exh_Status, expenseRoute(h), null, updated.exh_paid, names), message: 'Rejected.' };
  }

  private async decidableTimesheet(user: UserMaster, id: number) {
    const h = await this.timesheets.findHeaderById(id);
    if (!h) throw new NotFoundException('Timesheet not found.');
    if (!pending(h.tsh_Status)) throw new ConflictException('This timesheet is no longer waiting for approval.');
    if (h.tsh_NextApproval?.trim() !== user.usr_ID) throw new ForbiddenException('This item is not assigned to you.');
    return h;
  }

  private async decidableExpense(user: UserMaster, id: number) {
    const h = await this.expenses.findHeaderById(id);
    if (!h) throw new NotFoundException('Expense report not found.');
    if (!pending(h.exh_Status)) throw new ConflictException('This report is no longer waiting for approval.');
    if (h.exh_NextApproval?.trim() !== user.usr_ID) throw new ForbiddenException('This item is not assigned to you.');
    return h;
  }

  private async assertCanView(user: UserMaster, route: string[], id: number, kind: 'T' | 'E') {
    if (user.usr_Type === 'Administrator' || route.includes(user.usr_ID)) return;
    const logs = await this.routeLog.findForDocument(id, kind);
    if (!logs.some((l) => l.rtl_ApproverId === user.usr_ID)) throw new ForbiddenException('You are not an approver of this document.');
  }

  async timesheetItem(h: TimeSheetHeader, names: Map<string, string>): Promise<ApprovalItem> {
    const project = await this.projects.findProject(h.tsh_ProjectID);
    const customer = project && (await this.projects.findCustomer(project.proj_customerid));
    const since = await this.waitingSince(h.tsh_ID, 'T', h.tsh_SubmittedDate);
    const weekStart = isoOf(h.tsh_StartWeekDate);
    const flags = timesheetFlags(weekStart, await this.time.cellsOf(h.tsh_ID), await this.projects.findTasks(h.tsh_ProjectID));
    return {
      docType: 'timesheet',
      id: h.tsh_ID,
      resource: { id: h.tsh_ResourceID, name: names.get(h.tsh_ResourceID) ?? h.tsh_ResourceID },
      projectId: h.tsh_ProjectID,
      projectName: project?.proj_name ?? '',
      customerName: customer?.cust_Name ?? '',
      weekStart,
      weekEnd: isoOf(h.tsh_EndWeekDate),
      quantity: round2(h.tsh_TotalHrs),
      currency: null,
      status: this.workflow.statusInfo(h.tsh_Status, tsRoute(h), h.tsh_NextApproval, h.tsh_Paid, names),
      waitingSince: since?.toISOString() ?? null,
      waitingDays: since && pending(h.tsh_Status) ? Math.max(0, daysBetween(isoOf(since), todayIso())) : 0,
      advisories: flags.length,
    };
  }

  async expenseItem(h: ExpenseHeader, names: Map<string, string>): Promise<ApprovalItem> {
    const project = await this.projects.findProject(h.exh_ProjectID);
    const customer = project && (await this.projects.findCustomer(project.proj_customerid));
    const since = await this.waitingSince(h.exh_ID, 'E', h.exh_SubmittedDate);
    const weekStart = isoOf(h.exh_FromDate);
    return {
      docType: 'expense',
      id: h.exh_ID,
      resource: { id: h.exh_ResourceID, name: names.get(h.exh_ResourceID) ?? h.exh_ResourceID },
      projectId: h.exh_ProjectID,
      projectName: project?.proj_name ?? '',
      customerName: customer?.cust_Name ?? '',
      weekStart,
      weekEnd: weekEndOf(weekStart),
      quantity: round2(h.exh_TotalAmount ?? 0),
      currency: h.exh_Currency?.trim() ?? null,
      status: this.workflow.statusInfo(h.exh_Status, expenseRoute(h), h.exh_NextApproval, h.exh_paid, names),
      waitingSince: since?.toISOString() ?? null,
      waitingDays: since && pending(h.exh_Status) ? Math.max(0, daysBetween(isoOf(since), todayIso())) : 0,
      advisories: expenseFlags(await this.expenseService.lines(h.exh_ID)).length,
    };
  }

  private async waitingSince(id: number, kind: 'T' | 'E', submitted: Date | null): Promise<Date | null> {
    const logs = await this.routeLog.findForDocument(id, kind);
    return logs.at(-1)?.rtl_Date ?? submitted;
  }
}

const leaveTaskIds = (tasks: ProjectTasks[]) =>
  new Set(tasks.filter((t) => ['Holiday', 'Vacation'].includes(t.task_name)).map((t) => t.task_id));

const dayLabel = (d: string) =>
  new Date(`${d}T00:00:00Z`).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' });

/** NF-26 advisories: weekend hours, days over 10 h, empty weekdays, leave. */
export function timesheetFlags(weekStart: string, cells: Cell[], tasks: ProjectTasks[]): string[] {
  const flags: string[] = [];
  const dayTotal = (d: string) => cells.filter((c) => c.date === d).reduce((s, c) => s + c.billable + c.nonBillable, 0);
  for (const d of weekDays(weekStart)) {
    const total = dayTotal(d);
    if (isWeekend(d) && total > 0) flags.push(`${dayLabel(d)} has ${round2(total)} h (weekend)`);
    if (total > 10) flags.push(`${dayLabel(d)} has ${round2(total)} h`);
    if (!isWeekend(d) && total === 0) flags.push(`${dayLabel(d)} has no hours`);
  }
  const leaveIds = leaveTaskIds(tasks);
  const leave = cells.filter((c) => leaveIds.has(c.taskId)).reduce((s, c) => s + c.nonBillable + c.billable, 0);
  if (leave > 0) flags.push(`${round2(leave)} h of leave`);
  return flags;
}

/** Weekend lines and possible duplicates (same day and amount). */
export function expenseFlags(lines: ExpenseLine[]): string[] {
  const flags: string[] = [];
  lines.forEach((l) => {
    if (isWeekend(l.date)) flags.push(`${l.categoryName} on ${l.date} is on a weekend`);
  });
  const seen = new Set<string>();
  lines.forEach((l) => {
    const key = `${l.date}:${l.amount}`;
    if (seen.has(key)) flags.push(`Possible duplicate: ${l.amount} on ${l.date}`);
    seen.add(key);
  });
  return flags;
}
