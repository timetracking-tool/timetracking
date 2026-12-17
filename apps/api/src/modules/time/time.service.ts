import { createHash } from 'node:crypto';
import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import {
  addDays,
  Cell,
  DecisionResult,
  EXPECTED_WEEK_HOURS,
  isEditableStatus,
  isoWeekNumber,
  MAX_DAY_HOURS,
  ProjectWeek,
  SaveConflict,
  SaveWeekRequest,
  StatusCode,
  statusFromCode,
  SubmitRequest,
  SubmitResult,
  TimesheetDetail,
  TimesheetFilter,
  TimesheetListItem,
  WeekExpense,
  WeekView,
  weekDays,
  weekEndOf,
} from '@timetrax/shared';
import { fromIso, isoOf, round2, timestampOrNull } from '../../common/dates';
import {
  CellWrite,
  ExpensesRepository,
  ProjectsRepository,
  StatusReportsRepository,
  TimesheetsRepository,
} from '../../db/repositories';
import { ExpenseHeader, LEAVE_TASKS, ProjectMaster, RouteType, TimeSheetHeader, UserMaster } from '../../db/tables';
import { compactRoute, recallRefusal, routeOfApproval, toSlots, WorkflowService } from '../workflow/workflow.service';
import { expenseRoute } from '../expenses/expenses.service';

const headerRoute = (h: TimeSheetHeader) =>
  compactRoute([h.tsh_Route1, h.tsh_Route2, h.tsh_Route3, h.tsh_Route4, h.tsh_Route5]);

@Injectable()
export class TimeService {
  constructor(
    private readonly projects: ProjectsRepository,
    private readonly timesheets: TimesheetsRepository,
    private readonly expenses: ExpensesRepository,
    private readonly statusReports: StatusReportsRepository,
    private readonly workflow: WorkflowService,
  ) {}

  async week(user: UserMaster, weekStart: string): Promise<WeekView> {
    const names = await this.workflow.names();
    const projects = await this.projectsForWeek(user.usr_ID, weekStart);
    const weeks = await Promise.all(projects.map((p) => this.projectWeek(user, p, weekStart, names)));
    return {
      weekStart,
      weekEnd: weekEndOf(weekStart),
      weekNumber: isoWeekNumber(weekStart),
      days: weekDays(weekStart),
      expectedHours: EXPECTED_WEEK_HOURS,
      projects: weeks,
    };
  }

  /** Saves several project-weeks together (C8); one header per project, as legacy. */
  async save(user: UserMaster, weekStart: string, req: SaveWeekRequest): Promise<WeekView> {
    const current = await this.week(user, weekStart);
    const byId = new Map(current.projects.map((p) => [p.projectId, p]));
    const days = new Set(current.days);

    // All or nothing: one conflict and nothing is saved.
    const conflicts: (SaveConflict & { title: string })[] = [];
    for (const ts of req.timesheets) {
      const pw = byId.get(ts.projectId);
      if (!pw) throw new BadRequestException(`You're not assigned to project ${ts.projectId} this week.`);
      if (!pw.allowedActions.includes('save')) {
        conflicts.push({ projectId: pw.projectId, reason: 'locked', title: `${pw.projectName} is ${pw.status.status} and can't be changed.` });
      } else if (pw.version !== ts.baseVersion) {
        conflicts.push({ projectId: pw.projectId, reason: 'changed', title: `${pw.projectName} changed elsewhere.` });
      }
    }
    if (conflicts.length) {
      throw new ConflictException({
        title: conflicts.length === 1 ? conflicts[0]!.title : `${conflicts.length} projects changed elsewhere or can't be changed.`,
        conflicts: conflicts.map(({ projectId, reason }) => ({ projectId, reason })),
      });
    }

    for (const ts of req.timesheets) {
      const pw = byId.get(ts.projectId)!;
      const taskIds = new Set(pw.tasks.map((t) => t.taskId));
      for (const c of ts.cells) {
        if (!taskIds.has(c.taskId)) throw new BadRequestException(`Task ${c.taskId} isn't on ${pw.projectName}.`);
        if (!days.has(c.date)) throw new BadRequestException(`${c.date} isn't in this week.`);
      }
      pw.cells = ts.cells;
    }
    assertDayTotals(current.projects);

    for (const ts of req.timesheets) {
      const pw = byId.get(ts.projectId)!;
      await this.writeCells(user, pw, weekStart, ts.cells);
    }
    return this.week(user, weekStart);
  }

  async submit(user: UserMaster, req: SubmitRequest): Promise<SubmitResult> {
    const view = await this.week(user, req.weekStart);
    const names = await this.workflow.names();
    assertDayTotals(view.projects);
    const chosen = req.projectIds.map((id) => {
      const pw = view.projects.find((p) => p.projectId === id);
      if (!pw) throw new BadRequestException(`You're not assigned to project ${id} this week.`);
      if (!pw.allowedActions.includes('submit')) throw new ConflictException(`${pw.projectName} has already been submitted.`);
      if (!pw.timesheetId || totalOf(pw.cells) <= 0) {
        throw new BadRequestException(`${pw.projectName} has no hours. Add hours before you submit.`);
      }
      return pw;
    });

    const submitted: SubmitResult['submitted'] = [];
    for (const pw of chosen) {
      const routeRow = await this.projects.findRoute(pw.projectId, RouteType.Timesheet);
      const route = routeOfApproval(routeRow);
      if (!route.length) throw new BadRequestException(`${pw.projectName} has no approver. Contact your admin.`);
      const header = (await this.timesheets.findHeaderById(pw.timesheetId!))!;
      const slots = toSlots(route);
      const now = new Date();
      await this.timesheets.updateHeader(header.tsh_ID, {
        tsh_Status: StatusCode.Submitted,
        tsh_StatusDate: now,
        tsh_SubmittedDate: now,
        tsh_ApprovingRouteID: routeRow!.rta_RouteId,
        tsh_NextApproval: route[0]!,
        tsh_Route1: slots[0],
        tsh_Route2: slots[1],
        tsh_Route3: slots[2],
        tsh_Route4: slots[3],
        tsh_Route5: slots[4],
      });
      await this.workflow.log('T', header.tsh_ID, routeRow!.rta_RouteId, header.tsh_Status, StatusCode.Submitted, null);
      submitted.push({ projectId: pw.projectId, projectName: pw.projectName, sentTo: names.get(route[0]!) ?? route[0]! });
    }
    return { submitted };
  }

  /**
   * NF-11: back to draft while the first approver hasn't acted (status 20; any decision
   * moves it to 30, 90 or 15). Logged as 20 → 10 with no approver.
   */
  async recall(user: UserMaster, timesheetId: number): Promise<DecisionResult> {
    const h = await this.timesheets.findHeaderById(timesheetId);
    if (!h) throw new NotFoundException('Timesheet not found.');
    if (h.tsh_ResourceID.trim() !== user.usr_ID) throw new ForbiddenException('This timesheet belongs to someone else.');
    if (h.tsh_Status !== StatusCode.Submitted) throw new ConflictException(recallRefusal(statusFromCode(h.tsh_Status)));
    const updated = await this.timesheets.updateHeader(timesheetId, {
      tsh_Status: StatusCode.New,
      tsh_NextApproval: null,
      tsh_StatusDate: new Date(),
    });
    await this.workflow.log('T', timesheetId, h.tsh_ApprovingRouteID, h.tsh_Status, StatusCode.New, null);
    const names = await this.workflow.names();
    return {
      status: this.workflow.statusInfo(updated.tsh_Status, [], null, updated.tsh_Paid, names),
      message: 'Recalled. The timesheet is a draft again.',
    };
  }

  async list(user: UserMaster, filter: TimesheetFilter, projectId?: number): Promise<TimesheetListItem[]> {
    const names = await this.workflow.names();
    const headers = await this.timesheets.findHeaders({ resourceId: user.usr_ID, projectId });
    const items: TimesheetListItem[] = [];
    for (const h of headers) {
      const status = statusFromCode(h.tsh_Status);
      const keep =
        filter === 'all' ||
        (filter === 'approved' && status === 'approved') ||
        (filter === 'rejected' && status === 'rejected') ||
        (filter === 'open' && status !== 'approved');
      if (!keep) continue;
      const project = await this.projects.findProject(h.tsh_ProjectID);
      const customer = project && (await this.projects.findCustomer(project.proj_customerid));
      const cells = await this.timesheets.findCells(h.tsh_ID);
      const billable = cells.flatMap((c) => c.entries).filter((e) => e.thd_Type === 'B').reduce((s, e) => s + (e.thd_Hours ?? 0), 0);
      items.push({
        timesheetId: h.tsh_ID,
        projectId: h.tsh_ProjectID,
        projectName: project?.proj_name ?? 'Unknown project',
        customerName: customer?.cust_Name ?? '',
        weekStart: isoOf(h.tsh_StartWeekDate),
        weekEnd: isoOf(h.tsh_EndWeekDate),
        totalHours: round2(h.tsh_TotalHrs),
        billableHours: round2(billable),
        status: this.workflow.statusInfo(h.tsh_Status, headerRoute(h), h.tsh_NextApproval, h.tsh_Paid, names),
        rejectComments: status === 'rejected' ? h.tsh_RejectComments : null,
        // A recalled draft keeps tsh_SubmittedDate (audit); it isn't shown as submitted.
        submittedDate: status === 'draft' ? null : timestampOrNull(h.tsh_SubmittedDate),
        dueDate: isoOf(h.tsh_DueDate ?? h.tsh_EndWeekDate),
      });
    }
    return items.sort((a, b) => b.weekStart.localeCompare(a.weekStart) || a.projectName.localeCompare(b.projectName));
  }

  async detail(user: UserMaster, weekStart: string, projectId: number): Promise<TimesheetDetail> {
    const view = await this.week(user, weekStart);
    let project = view.projects.find((p) => p.projectId === projectId);
    if (!project) {
      // Assignment may have ended; show the stored week if there is one.
      const p = await this.projects.findProject(projectId);
      if (!p) throw new NotFoundException('Project not found.');
      project = await this.projectWeek(user, p, weekStart, await this.workflow.names());
    }
    const header = project.timesheetId ? await this.timesheets.findHeaderById(project.timesheetId) : undefined;
    const names = await this.workflow.names();
    return {
      week: { weekStart, weekEnd: view.weekEnd, weekNumber: view.weekNumber, days: view.days },
      project,
      submittedDate: project.status.status === 'draft' ? null : timestampOrNull(header?.tsh_SubmittedDate),
      paidDate: timestampOrNull(header?.tsh_TimeSheet_PaidDate),
      timeline: header
        ? await this.workflow.timeline('T', header.tsh_ID, header.tsh_Status, headerRoute(header), header.tsh_SubmittedDate, names)
        : [],
    };
  }

  /** Cells of a stored timesheet in API shape. Shared with approvals. */
  async cellsOf(timesheetId: number): Promise<Cell[]> {
    const stored = await this.timesheets.findCells(timesheetId);
    return stored
      .filter((c) => c.detail.tsd_date && c.detail.tsd_taskID != null)
      .map((c) => {
        const b = c.entries.find((e) => e.thd_Type === 'B');
        const n = c.entries.find((e) => e.thd_Type === 'N');
        return {
          taskId: c.detail.tsd_taskID!,
          date: isoOf(c.detail.tsd_date!),
          billable: round2(b?.thd_Hours ?? 0),
          nonBillable: round2(n?.thd_Hours ?? 0),
          billableDescription: b?.thd_Description?.trim() ?? '',
          nonBillableDescription: n?.thd_Description?.trim() ?? '',
        };
      });
  }

  /** Projects shown for a week: active assignments covering it, plus any with a stored header. */
  private async projectsForWeek(resourceId: string, weekStart: string): Promise<ProjectMaster[]> {
    const start = fromIso(weekStart);
    const end = fromIso(weekEndOf(weekStart));
    const assignments = await this.projects.findAssignments({ resourceId });
    const ids = new Set<number>();
    for (const a of assignments) {
      const covers = (!a.res_FromDate || a.res_FromDate <= end) && (!a.res_ToDate || a.res_ToDate >= start);
      if (covers) ids.add(a.res_ProjectId);
    }
    const headers = await this.timesheets.findHeaders({ resourceId, weekStart: start });
    headers.forEach((h) => ids.add(h.tsh_ProjectID));

    const result: ProjectMaster[] = [];
    for (const id of ids) {
      const p = await this.projects.findProject(id);
      const hasHeader = headers.some((h) => h.tsh_ProjectID === id);
      if (p && (p.proj_status === 'Active' || hasHeader)) result.push(p);
    }
    return result.sort((a, b) => a.proj_id - b.proj_id);
  }

  /** An expense report summarised for showing beside a week's hours. */
  async weekExpense(h: ExpenseHeader | undefined, names: Map<string, string>): Promise<WeekExpense | null> {
    if (!h) return null;
    const lines = await this.expenses.findLines(h.exh_ID);
    const sum = (list: typeof lines) => round2(list.reduce((s, l) => s + (l.exh_Amount ?? 0), 0));
    return {
      id: h.exh_ID,
      status: this.workflow.statusInfo(h.exh_Status, expenseRoute(h), h.exh_NextApproval, h.exh_paid, names),
      currency: h.exh_Currency?.trim() || 'USD',
      total: sum(lines),
      reimbursable: sum(lines.filter((l) => !l.exh_Remiburse?.trim().toLowerCase().startsWith('c'))),
      lineCount: lines.length,
    };
  }

  private async projectWeek(
    user: UserMaster,
    p: ProjectMaster,
    weekStart: string,
    names: Map<string, string>,
  ): Promise<ProjectWeek> {
    const start = fromIso(weekStart);
    const [customer, tasks, header, lastWeek, expense, report, assignments, routeRow] = await Promise.all([
      this.projects.findCustomer(p.proj_customerid),
      this.projects.findTasks(p.proj_id),
      this.timesheets.findHeader(p.proj_id, user.usr_ID, start),
      this.timesheets.findHeader(p.proj_id, user.usr_ID, fromIso(addDays(weekStart, -7))),
      this.expenses.findHeader(p.proj_id, user.usr_ID, start),
      this.statusReports.find(p.proj_id, user.usr_ID, start),
      this.projects.findAssignments({ resourceId: user.usr_ID, projectId: p.proj_id }),
      this.projects.findRoute(p.proj_id, RouteType.Timesheet),
    ]);
    const code = header?.tsh_Status ?? null;
    const status = statusFromCode(code);
    const submitted = header && status !== 'draft' && status !== 'notStarted';
    const route = submitted ? headerRoute(header) : routeOfApproval(routeRow);
    const editable = isEditableStatus(status) && p.proj_status === 'Active';
    const toDate = assignments[0]?.res_ToDate;
    const cells = header ? await this.cellsOf(header.tsh_ID) : [];

    return {
      projectId: p.proj_id,
      projectName: p.proj_name,
      customerName: customer?.cust_Name ?? '',
      timesheetId: header?.tsh_ID ?? null,
      version: weekVersion(code, cells),
      status: this.workflow.statusInfo(code, route, header?.tsh_NextApproval ?? null, header?.tsh_Paid ?? null, names),
      dueDate: isoOf(header?.tsh_DueDate ?? fromIso(weekEndOf(weekStart))),
      rejectComments: status === 'rejected' ? (header?.tsh_RejectComments ?? null) : null,
      route: this.workflow.people(route, names),
      tasks: tasks.map((t) => ({
        taskId: t.task_id,
        name: t.task_name,
        description: t.task_description,
        isLeave: LEAVE_TASKS.includes(t.task_name),
      })),
      cells,
      allowsExpenses: p.proj_Expense?.trim() === 'Yes',
      expenseReportId: expense?.exh_ID ?? null,
      expenseStatus: statusFromCode(expense?.exh_Status ?? null),
      expense: await this.weekExpense(expense, names),
      requiresStatusReport: p.proj_WeeklyStatusReporting?.trim() === 'Yes',
      statusReportDone: !!report,
      assignmentEnds: toDate && toDate.getTime() > 0 ? isoOf(toDate) : null,
      lastWeekHours: round2(lastWeek?.tsh_TotalHrs ?? 0),
      allowedActions: editable ? ['save', 'submit'] : code === StatusCode.Submitted ? ['recall'] : [],
    };
  }

  private async writeCells(user: UserMaster, pw: ProjectWeek, weekStart: string, cells: Cell[]) {
    const leave = new Set(pw.tasks.filter((t) => t.isLeave).map((t) => t.taskId));
    const writes: CellWrite[] = [];
    let total = 0;
    for (const c of cells) {
      // Holiday and Vacation hours are stored as non-billable (legacy rule).
      const billable = leave.has(c.taskId) ? 0 : c.billable;
      const nonBillable = leave.has(c.taskId) ? c.billable + c.nonBillable : c.nonBillable;
      const entries: CellWrite['entries'] = [];
      if (billable > 0 || c.billableDescription.trim()) {
        entries.push({ type: 'B', hours: billable, description: c.billableDescription.trim() });
      }
      if (nonBillable > 0 || c.nonBillableDescription.trim()) {
        entries.push({ type: 'N', hours: nonBillable, description: c.nonBillableDescription.trim() });
      }
      if (entries.length) writes.push({ date: fromIso(c.date), taskId: c.taskId, entries });
      total += billable + nonBillable;
    }

    let headerId = pw.timesheetId;
    if (!headerId) {
      if (!writes.length) return; // nothing typed: no header (F2)
      const expense = await this.expenses.findHeader(pw.projectId, user.usr_ID, fromIso(weekStart));
      const header = await this.timesheets.insertHeader({
        tsh_ProjectID: pw.projectId,
        tsh_ResourceID: user.usr_ID,
        tsh_StartWeekDate: fromIso(weekStart),
        tsh_EndWeekDate: fromIso(weekEndOf(weekStart)),
        tsh_DueDate: fromIso(weekEndOf(weekStart)),
        tsh_TotalHrs: 0,
        tsh_ApprovingRouteID: null,
        tsh_SubmittedDate: null,
        tsh_Status: StatusCode.New,
        tsh_ApprovedBy: null,
        tsh_StatusDate: new Date(),
        tsh_NextApproval: null,
        tsh_ExpenseID: expense?.exh_ID ?? null,
        tsh_ExpenseFlag: expense ? 'Yes' : 'No',
        tsh_Route1: null,
        tsh_Route2: null,
        tsh_Route3: null,
        tsh_Route4: null,
        tsh_Route5: null,
        tsh_RejectComments: null,
        tsh_Paid: 'N',
        tsh_TimeSheet_PaidDate: null,
      });
      headerId = header.tsh_ID;
    }
    await this.timesheets.replaceCells(headerId, writes);
    await this.timesheets.updateHeader(headerId, { tsh_TotalHrs: round2(total), tsh_StatusDate: new Date() });
  }
}

/** A short hash of what an edit can conflict with: the status and every cell. */
export function weekVersion(statusCode: number | null, cells: Cell[]): string {
  const sorted = [...cells].sort((a, b) => a.taskId - b.taskId || a.date.localeCompare(b.date));
  return createHash('sha256')
    .update(JSON.stringify([statusCode, sorted]))
    .digest('base64url')
    .slice(0, 16);
}

function totalOf(cells: Cell[]): number {
  return cells.reduce((s, c) => s + c.billable + c.nonBillable, 0);
}

/** A day can have at most 24 h across every project. */
function assertDayTotals(projects: ProjectWeek[]) {
  const byDay = new Map<string, number>();
  for (const p of projects) for (const c of p.cells) byDay.set(c.date, (byDay.get(c.date) ?? 0) + c.billable + c.nonBillable);
  for (const [day, total] of byDay) {
    if (total > MAX_DAY_HOURS + 1e-9) {
      throw new BadRequestException({
        title: `${day} totals ${round2(total)} h. A day can have at most ${MAX_DAY_HOURS} h.`,
        errors: [{ path: day, message: `Over ${MAX_DAY_HOURS} h` }],
      });
    }
  }
}
