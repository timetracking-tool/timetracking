import { addDays, parseIso, todayIso, weekStartOf } from '@timetrax/shared';
import type { Database, ExpenseHeader, TimeSheetHeader } from '../tables';

/** Table arrays the memory DB holds. */
export type Tables = { [K in keyof Database]: Database[K][] };

export type CellSeed = [task: string, day: number, billable: number, nonBillable: number, bDesc?: string, nDesc?: string];

export function emptyTables(): Tables {
  return {
    UserMaster: [],
    CustomerMaster: [],
    ProjectMaster: [],
    ProjectResources: [],
    ProjectTasks: [],
    RouteApproval: [],
    RouteLog: [],
    TimeSheetHeader: [],
    TimeSheetDetails: [],
    TimesheetHrsDescription: [],
    ExpenseHeader: [],
    ExpenseDetails: [],
    ExpenseReceipts: [],
    ExpenseCategories: [],
    CurrencyMaster: [],
    StatusReport: [],
  };
}

/** Expense categories and currencies (synthetic reference data). */
export function addReferenceData(t: Tables) {
  const categories: [string, string, string][] = [
    ['Air ticket', 'C', 'Travel'],
    ['Car rental', 'S', 'Travel'],
    ['Hotel', 'S', 'Travel'],
    ['Mileage', 'S', 'Travel'],
    ['Food - Breakfast', 'S', 'Meals'],
    ['Food - Lunch', 'S', 'Meals'],
    ['Food - Dinner', 'S', 'Meals'],
    ['Phone and internet', 'S', 'Office'],
    ['Other', 'S', 'Other'],
  ];
  categories.forEach(([name, paidBy, group], i) =>
    t.ExpenseCategories.push({ ctg_id: i + 1, ctg_name: name, ctg_PaidBy: paidBy, ctg_AccCode: `${group}:${name}:6000`, ctg_group: group }),
  );
  const cat = (name: string) => t.ExpenseCategories.find((c) => c.ctg_name === name)!.ctg_id;

  [
    ['USD', 'US Dollar', 'Y'],
    ['EUR', 'Euro', 'N'],
    ['GBP', 'Pound Sterling', 'N'],
    ['CAD', 'Canadian Dollar', 'N'],
    ['INR', 'Indian Rupee', 'N'],
  ].forEach(([code, description, base]) =>
    t.CurrencyMaster.push({ curr_Code: code!, curr_Description: description!, curr_BaseFlag: base! }),
  );
}

/**
 * Writers for sample activity: routes, timesheets (with RouteLog) and expense reports.
 * Weeks are offsets from the current week; tasks and categories are looked up by name.
 */
export function createWriters(t: Tables, now: Date) {
  const thisWeek = weekStartOf(todayIso(now));
  const week = (offset: number) => addDays(thisWeek, offset * 7);
  const d = (iso: string) => parseIso(iso);
  const at = (iso: string, hour: number) => new Date(parseIso(iso).getTime() + hour * 3_600_000);
  const cat = (name: string) => t.ExpenseCategories.find((c) => c.ctg_name === name)!.ctg_id;
  let routeId = Math.max(0, ...t.RouteApproval.map((r) => r.rta_RouteId));
  const route = (projectId: number, type: 'T' | 'E', approvers: string[]) =>
    t.RouteApproval.push({
      rta_RouteId: ++routeId,
      rta_ProjectId: projectId,
      rta_ApprovalType: type,
      rta_Route1: approvers[0] ?? null,
      rta_Route2: approvers[1] ?? null,
      rta_Route3: approvers[2] ?? null,
      rta_Route4: approvers[3] ?? null,
      rta_Route5: approvers[4] ?? null,
    });

  const taskId = (projectId: number, name: string) =>
    t.ProjectTasks.find((x) => x.task_projectid === projectId && x.task_name === name)!.task_id;
  const routeOf = (projectId: number, type: string) =>
    t.RouteApproval.find((r) => r.rta_ProjectId === projectId && r.rta_ApprovalType === type);

  let tshId = 0;
  let lineNo = 0;
  let thdId = 0;

  const timesheet = (
    resourceId: string,
    projectId: number,
    weekOffset: number,
    status: number,
    cells: CellSeed[],
    opts: { next?: string | null; reject?: string; paid?: boolean; log?: [string | null, number, number][] } = {},
  ): TimeSheetHeader => {
    const start = week(weekOffset);
    const end = addDays(start, 6);
    const id = ++tshId;
    let total = 0;
    for (const [task, day, b, n, bDesc, nDesc] of cells) {
      const line = ++lineNo;
      t.TimeSheetDetails.push({ tsd_ID: id, tsd_LineNo: line, tsd_date: d(addDays(start, day)), tsd_taskID: taskId(projectId, task) });
      if (b || bDesc) t.TimesheetHrsDescription.push({ thd_ID: ++thdId, thd_Line: line, thd_Type: 'B', thd_Hours: b, thd_Description: bDesc ?? '' });
      if (n || nDesc) t.TimesheetHrsDescription.push({ thd_ID: ++thdId, thd_Line: line, thd_Type: 'N', thd_Hours: n, thd_Description: nDesc ?? '' });
      total += b + n;
    }
    const submitted = status >= 15 && status !== 10;
    const r = submitted ? routeOf(projectId, 'T') : undefined;
    const header: TimeSheetHeader = {
      tsh_ID: id,
      tsh_ProjectID: projectId,
      tsh_ResourceID: resourceId,
      tsh_StartWeekDate: d(start),
      tsh_EndWeekDate: d(end),
      tsh_DueDate: d(end),
      tsh_TotalHrs: total,
      tsh_ApprovingRouteID: r?.rta_RouteId ?? null,
      tsh_SubmittedDate: submitted ? at(addDays(end, 1), 9) : null,
      tsh_Status: status,
      tsh_ApprovedBy: status === 90 ? (r?.rta_Route2 ?? r?.rta_Route1 ?? null) : null,
      tsh_StatusDate: at(addDays(end, 1), 9),
      tsh_NextApproval: opts.next ?? null,
      tsh_ExpenseID: null,
      tsh_ExpenseFlag: 'No',
      tsh_Route1: r?.rta_Route1 ?? null,
      tsh_Route2: r?.rta_Route2 ?? null,
      tsh_Route3: r?.rta_Route3 ?? null,
      tsh_Route4: r?.rta_Route4 ?? null,
      tsh_Route5: r?.rta_Route5 ?? null,
      tsh_RejectComments: opts.reject ?? null,
      tsh_Paid: opts.paid ? 'Yes' : 'N',
      tsh_TimeSheet_PaidDate: opts.paid ? d(addDays(end, 18)) : null,
    };
    t.TimeSheetHeader.push(header);
    // Route log: [approver, fromStatus, toStatus], one day apart after submit.
    (opts.log ?? (submitted ? defaultLog(r?.rta_Route1 ?? null, r?.rta_Route2 ?? null, status) : [])).forEach(
      ([approver, from, to], i) =>
        t.RouteLog.push({
          rtl_RouteId: String(r?.rta_RouteId ?? 0),
          rtl_RouteNo: i + 1,
          rtl_Date: at(addDays(end, 1 + i), 9 + i * 3),
          rtl_FromStatus: from,
          rtl_ToStatus: to,
          rtl_ApproverId: approver,
          rtl_ApprovalId: id,
          rtl_ApprovalType: 'T',
        }),
    );
    return header;
  };

  let exhId = 0;
  const expense = (
    resourceId: string,
    projectId: number,
    weekOffset: number,
    status: number,
    description: string,
    currency: string,
    rate: number | null,
    lines: [day: number, category: string, paidBy: 'Self' | 'Company', amount: number, desc?: string][],
    opts: { next?: string; reject?: string; log?: [string | null, number, number][] } = {},
  ): ExpenseHeader => {
    const start = week(weekOffset);
    const end = addDays(start, 6);
    const id = ++exhId;
    const total = lines.reduce((s, l) => s + l[3], 0);
    lines.forEach(([day, category, paidBy, amount, desc]) =>
      t.ExpenseDetails.push({
        exd_ID: id,
        exd_Date: d(addDays(start, day)),
        exh_ExpenseType: String(cat(category)),
        exh_Remiburse: paidBy,
        exh_Amount: amount,
        exd_Description: desc ?? '',
      }),
    );
    const submitted = status !== 10;
    const r = submitted ? routeOf(projectId, 'E') : undefined;
    const header: ExpenseHeader = {
      exh_ID: id,
      exh_Description: description,
      exh_Currency: currency,
      exh_ProjectID: projectId,
      exh_ResourceID: resourceId,
      exh_FromDate: d(start),
      exh_ToDate: d(end),
      exh_DueDate: d(end),
      exh_RouteID: r?.rta_RouteId ?? null,
      exh_TotalAmount: round2(total),
      exh_SubmittedDate: submitted ? at(addDays(end, 1), 10) : null,
      exh_Status: status,
      exh_ApprovedBy: status === 90 ? (r?.rta_Route1 ?? null) : null,
      exh_StatusDate: at(addDays(end, 1), 10),
      exh_NextApproval: opts.next ?? null,
      exh_Route1: r?.rta_Route1 ?? null,
      exh_Route2: r?.rta_Route2 ?? null,
      exh_Route3: r?.rta_Route3 ?? null,
      exh_Route4: r?.rta_Route4 ?? null,
      exh_Route5: r?.rta_Route5 ?? null,
      exh_RejectComments: opts.reject ?? null,
      exh_ConversionRate: rate,
      exh_ConvertedAmount: round2(rate ? total / rate : total),
      exh_InvoiceNo: '',
      exh_paid: 'N',
      exh_approvedDate: status === 90 ? at(addDays(end, 3), 15) : null,
      exh_rejectedDate: status === 15 ? at(addDays(end, 2), 11) : null,
      exh_resubmittedDate: null,
      exh_googledrivelink: null,
    };
    t.ExpenseHeader.push(header);
    (opts.log ?? []).forEach(([approver, from, to], i) =>
      t.RouteLog.push({
        rtl_RouteId: String(r?.rta_RouteId ?? 0),
        rtl_RouteNo: i + 1,
        rtl_Date: at(addDays(end, 1 + i), 10 + i * 3),
        rtl_FromStatus: from,
        rtl_ToStatus: to,
        rtl_ApproverId: approver,
        rtl_ApprovalId: id,
        rtl_ApprovalType: 'E',
      }),
    );
    return header;
  };

  return { thisWeek, week, d, at, route, timesheet, expense };
}

function defaultLog(first: string | null, _second: string | null, status: number): [string | null, number, number][] {
  const log: [string | null, number, number][] = [[null, 10, 20]];
  if (status === 15) log.push([first, 20, 15]);
  return log;
}

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}
