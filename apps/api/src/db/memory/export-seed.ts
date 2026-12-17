import { addDays } from '@timetrax/shared';
import type { DevPersona } from '@timetrax/shared';
import type { RouteApproval, UserMaster } from '../tables';
import { addReferenceData, CellSeed, createWriters, emptyTables, Tables } from './seed-writers';
import { readTableExport, SqlRow, SqlValue } from './sql-export';

/**
 * Local development data from table exports (`<Table>_<timestamp>.sql`) kept outside git.
 * Masters (users, projects, assignments, tasks) come from the exports; timesheets,
 * expenses and status reports are generated for one person, as in the synthetic seed.
 *
 * Never loaded: passwords, citizenship and visa details, phone, address, costs and rates.
 * Without a RouteApproval export, each project's manager is its approver (inferred).
 * Without a CustomerMaster export, customers get placeholder names.
 * The person's main project allows expenses even when the export says otherwise.
 */
export interface ExportSeedConfig {
  /** Folder holding the exports, relative to the API's working folder. */
  dir: string;
  /** User id or part of the name of the person whose work is generated. */
  person: string;
  /** User id or part of the name of the administrator persona. */
  admin: string;
  /** Approver persona; default: the manager of the person's first current project. */
  approver?: string;
}

export function exportSeedConfig(env: NodeJS.ProcessEnv = process.env): ExportSeedConfig | null {
  const dir = env.SEED_EXPORT_DIR?.trim();
  if (!dir) return null;
  const person = env.SEED_PERSON?.trim();
  const admin = env.SEED_ADMIN?.trim();
  if (!person || !admin) throw new Error('SEED_EXPORT_DIR needs SEED_PERSON and SEED_ADMIN as well.');
  return { dir, person, admin, approver: env.SEED_APPROVER?.trim() || undefined };
}

export interface ExportSeed {
  tables: Tables;
  personas: DevPersona[];
}

const str = (v: SqlValue | undefined): string | null => (v == null ? null : String(v).trim());
const num = (v: SqlValue | undefined): number | null => (v == null || v === '' ? null : Number(v));
/** Export dates look like '2026-10-05 00:00:00.0'; 1900-01-01 is legacy for "blank". */
const date = (v: SqlValue | undefined): Date | null => {
  const s = str(v);
  if (!s) return null;
  const d = new Date(`${s.slice(0, 10)}T00:00:00Z`);
  return Number.isNaN(d.getTime()) || d.getUTCFullYear() <= 1900 ? null : d;
};

export function seedFromExports(now: Date, cfg: ExportSeedConfig): ExportSeed {
  const read = (table: string) => readTableExport(cfg.dir, table);
  const userRows = read('UserMaster');
  const projectRows = read('ProjectMaster');
  const resourceRows = read('ProjectResources');
  const taskRows = read('ProjectTasks');
  if (!userRows.length || !projectRows.length) {
    throw new Error(`SEED_EXPORT_DIR (${cfg.dir}) needs UserMaster_*.sql and ProjectMaster_*.sql exports.`);
  }

  const t = emptyTables();
  addReferenceData(t);

  // Users. SQL Server compares ids without case; the memory DB doesn't, so ids are canonicalised.
  t.UserMaster = userRows.map(toUser);
  const canonical = new Map(t.UserMaster.map((u) => [u.usr_ID.toLowerCase(), u.usr_ID]));
  const id = (v: SqlValue | undefined) => {
    const s = str(v);
    return s ? (canonical.get(s.toLowerCase()) ?? s) : null;
  };
  t.UserMaster.forEach((u) => {
    u.usr_MgrId = id(u.usr_MgrId);
    u.usr_COEManagerID = id(u.usr_COEManagerID);
    u.usr_SubstituteUser = id(u.usr_SubstituteUser);
  });

  // Projects. Exports often leave out the IDENTITY column; ids are then the export order
  // starting at the lowest id tasks and assignments refer to, which must leave no gaps.
  const firstId = projectRows[0]!.proj_id != null ? null : inferFirstProjectId(projectRows.length, [...taskRows, ...resourceRows]);
  t.ProjectMaster = projectRows.map((p, i) => ({
    proj_id: firstId == null ? num(p.proj_id)! : firstId + i,
    proj_customerid: num(p.proj_customerid) ?? 0,
    proj_name: str(p.proj_name) ?? '',
    proj_description: str(p.proj_description),
    proj_status: str(p.proj_status) ?? 'Inactive',
    proj_startdate: date(p.proj_startdate),
    proj_endDate: date(p.proj_endDate),
    proj_StartDay: str(p.proj_StartDay) || 'MON',
    proj_EndDay: str(p.proj_EndDay) || 'SUN',
    proj_Expense: str(p.proj_Expense),
    proj_WeeklyStatusReporting: str(p.proj_WeeklyStatusReporting),
    proj_Manager: id(p.proj_Manager),
    proj_DueTime: str(p.proj_DueTime),
    proj_reminderday: str(p.proj_reminderday) ?? '',
    proj_reminderduetime: str(p.proj_reminderduetime) ?? '',
    proj_SmartsheetProjectId: str(p.proj_SmartsheetProjectId) ?? '',
  }));

  const customerRows = read('CustomerMaster').filter((c) => c.cust_Id != null);
  const customerIds = [...new Set(t.ProjectMaster.map((p) => p.proj_customerid))];
  t.CustomerMaster = customerIds.map((cid) => {
    const c = customerRows.find((r) => num(r.cust_Id) === cid);
    return {
      cust_Id: cid,
      cust_Name: str(c?.cust_Name) || `Customer ${cid}`,
      cust_Status: str(c?.cust_Status) || 'Active',
      cust_City: null,
      cust_State: null,
      cust_Country: str(c?.cust_Country),
      cust_CreatedDate: date(c?.cust_CreatedDate) ?? new Date(0),
      cust_BillToCustomer: null,
    };
  });

  t.ProjectTasks = taskRows.map((r, i) => ({
    task_id: num(r.task_id) ?? i + 1,
    task_projectid: num(r.task_projectid)!,
    task_name: str(r.task_name) ?? '',
    task_description: str(r.task_description),
    task_displayOrder: num(r.task_displayOrder),
  }));

  t.ProjectResources = resourceRows.map((r) => ({
    res_ResourceId: id(r.res_ResourceId)!,
    res_ProjectId: num(r.res_ProjectId)!,
    res_FromDate: date(r.res_FromDate),
    res_ToDate: date(r.res_ToDate),
    res_DefaultBillingRate: 0,
    res_Cost: 0,
    res_ExpenseCurr: str(r.res_ExpenseCurr) || 'USD',
    res_BillHourCurr: str(r.res_BillHourCurr) || 'USD',
  }));

  // Routes: the export when there is one, else the project manager for timesheets and expenses.
  const routeRows = read('RouteApproval').filter((r) => r.rta_ProjectId != null);
  if (routeRows.length) {
    t.RouteApproval = routeRows.map((r, i) => ({
      rta_RouteId: num(r.rta_RouteId) ?? i + 1,
      rta_ProjectId: num(r.rta_ProjectId)!,
      rta_ApprovalType: str(r.rta_ApprovalType) ?? 'T',
      rta_Route1: id(r.rta_Route1),
      rta_Route2: id(r.rta_Route2),
      rta_Route3: id(r.rta_Route3),
      rta_Route4: id(r.rta_Route4),
      rta_Route5: id(r.rta_Route5),
    }));
  } else {
    let routeId = 0;
    for (const p of t.ProjectMaster) {
      if (!p.proj_Manager || !canonical.has(p.proj_Manager.toLowerCase())) continue;
      for (const type of ['T', 'E']) {
        t.RouteApproval.push({
          rta_RouteId: ++routeId,
          rta_ProjectId: p.proj_id,
          rta_ApprovalType: type,
          rta_Route1: p.proj_Manager,
          rta_Route2: null,
          rta_Route3: null,
          rta_Route4: null,
          rta_Route5: null,
        });
      }
    }
  }

  const person = findUser(t.UserMaster, cfg.person, 'SEED_PERSON');
  const admin = findUser(t.UserMaster, cfg.admin, 'SEED_ADMIN');
  const approverId = generateActivity(t, now, person, cfg.approver ? findUser(t.UserMaster, cfg.approver, 'SEED_APPROVER') : null);
  const approver = t.UserMaster.find((u) => u.usr_ID === approverId);

  const personas: DevPersona[] = [
    { userId: person.usr_ID, name: person.usr_Name, role: 'Resource' },
    ...(approver ? [{ userId: approver.usr_ID, name: approver.usr_Name, role: 'Approver' }] : []),
    { userId: admin.usr_ID, name: admin.usr_Name, role: 'Administrator' },
  ];
  return { tables: t, personas };
}

function toUser(u: SqlRow): UserMaster {
  return {
    usr_ID: str(u.usr_ID) ?? '',
    usr_Password: '', // never loaded
    usr_Name: str(u.usr_Name) ?? '',
    usr_Email: str(u.usr_Email),
    usr_Type: str(u.usr_Type) ?? 'Resource',
    usr_Status: str(u.usr_Status) ?? 'Inactive',
    usr_datecreated: date(u.usr_datecreated),
    usr_Phone: null,
    usr_EmpCont: str(u.usr_EmpCont),
    usr_InactiveDate: date(u.usr_InactiveDate),
    usr_Cost: null,
    usr_SubstituteUser: str(u.usr_SubstituteUser),
    usr_ContractingCompany: str(u.usr_ContractingCompany) ?? '',
    usr_SRLeadFlag: str(u.usr_SRLeadFlag) || 'N',
    usr_empStartDate: date(u.usr_empStartDate),
    usr_Country: str(u.usr_Country),
    usr_MgrId: str(u.usr_MgrId),
    usr_COEManagerID: str(u.usr_COEManagerID),
  };
}

function inferFirstProjectId(count: number, refs: SqlRow[]): number {
  const ids = refs.map((r) => num(r.task_projectid ?? r.res_ProjectId)).filter((v): v is number => v != null);
  const min = Math.min(...ids);
  const max = Math.max(...ids);
  if (!ids.length || max - min + 1 !== count) {
    throw new Error(
      `ProjectMaster export has no proj_id and ids ${min}–${max} don't match its ${count} rows. Export it with proj_id.`,
    );
  }
  return min;
}

/** Exact id first (any case), then an active user whose name contains the text. */
function findUser(users: UserMaster[], text: string, setting: string): UserMaster {
  const q = text.toLowerCase();
  const byId = users.find((u) => u.usr_ID.toLowerCase() === q);
  const byName = users.filter((u) => u.usr_Name.toLowerCase().includes(q));
  const found = byId ?? byName.find((u) => u.usr_Status === 'Active') ?? byName[0];
  if (!found) throw new Error(`${setting}: no user matches "${text}".`);
  return found;
}

const WORK = ['Configuration and testing', 'Requirements follow-up', 'Status meeting and action items', 'Documentation', 'Data checks'];

/**
 * Sample weeks for the person on up to three current projects, an expense trail and a
 * status report on the first, plus teammates' weeks waiting for the approver.
 * Returns the approver's id.
 */
function generateActivity(t: Tables, now: Date, person: UserMaster, chosen: UserMaster | null): string | null {
  const w = createWriters(t, now);
  const active = new Set(t.UserMaster.filter((u) => u.usr_Status === 'Active').map((u) => u.usr_ID));
  const routeOf = (projectId: number, type: string): RouteApproval | undefined =>
    t.RouteApproval.find((r) => r.rta_ProjectId === projectId && r.rta_ApprovalType === type);
  const workTasks = (projectId: number) =>
    t.ProjectTasks.filter((x) => x.task_projectid === projectId && !['Holiday', 'Vacation'].includes(x.task_name))
      .filter((x) => !x.task_name.startsWith('Archived'))
      .sort((a, b) => (a.task_displayOrder ?? 0) - (b.task_displayOrder ?? 0));
  const covers = (resourceId: string, projectId: number, offset: number) => {
    const start = new Date(`${w.week(offset)}T00:00:00Z`);
    const end = new Date(`${addDays(w.week(offset), 6)}T00:00:00Z`);
    return t.ProjectResources.some(
      (r) =>
        r.res_ResourceId === resourceId &&
        r.res_ProjectId === projectId &&
        (!r.res_FromDate || r.res_FromDate <= end) &&
        (!r.res_ToDate || r.res_ToDate >= start),
    );
  };

  const current = t.ProjectMaster.filter(
    (p) => p.proj_status === 'Active' && covers(person.usr_ID, p.proj_id, 0) && workTasks(p.proj_id).length && routeOf(p.proj_id, 'T'),
  ).sort((a, b) => b.proj_id - a.proj_id);
  const approverOf = (projectId: number) => routeOf(projectId, 'T')?.rta_Route1 ?? null;
  const approverId =
    chosen?.usr_ID ?? current.map((p) => approverOf(p.proj_id)).find((a) => a && a !== person.usr_ID && active.has(a)) ?? null;
  if (!approverId) return null;

  // The approver's project first, so the person's submitted week lands in their inbox.
  const main = current.find((p) => approverOf(p.proj_id) === approverId);
  const picks = [main, ...current.filter((p) => p !== main)].filter((p): p is (typeof current)[number] => !!p).slice(0, 3);
  const logFor = (projectId: number, type: 'T' | 'E', status: number): [string | null, number, number][] => {
    const r = routeOf(projectId, type);
    const route = r ? [r.rta_Route1, r.rta_Route2, r.rta_Route3, r.rta_Route4, r.rta_Route5].filter((a): a is string => !!a) : [];
    const log: [string | null, number, number][] = [[null, 10, 20]];
    if (status === 15) log.push([route[0] ?? null, 20, 15]);
    if (status === 90) route.forEach((a, i) => log.push([a, 20 + i * 10, i === route.length - 1 ? 90 : 30 + i * 10]));
    return log;
  };
  const days = (task: string, perDay: number, from = 0, to = 4): CellSeed[] =>
    Array.from({ length: to - from + 1 }, (_, k) => [task, from + k, perDay, 0, WORK[(from + k) % WORK.length]] as CellSeed);
  const sheet = (projectId: number, offset: number, status: number, cells: CellSeed[], opts: { reject?: string; paid?: boolean } = {}) => {
    if (!covers(person.usr_ID, projectId, offset)) return;
    const pending = status >= 20 && status < 90;
    w.timesheet(person.usr_ID, projectId, offset, status, cells, {
      ...opts,
      next: pending ? approverOf(projectId) : null,
      log: status === 10 ? [] : logFor(projectId, 'T', status),
    });
  };

  const [p1, p2, p3] = picks;
  if (p1) {
    const task = workTasks(p1.proj_id)[0]!.task_name;
    sheet(p1.proj_id, 0, 10, [[task, 0, 6, 0, WORK[0]]]);
    sheet(p1.proj_id, -1, 20, days(task, 6));
    sheet(p1.proj_id, -2, 15, days(task, 8), { reject: 'Add descriptions for Thursday and Friday, please.' });
    for (const offset of [-3, -4, -5, -6]) sheet(p1.proj_id, offset, 90, days(task, 7), { paid: offset <= -4 });
  }
  if (p2) {
    const task = workTasks(p2.proj_id)[0]!.task_name;
    sheet(p2.proj_id, 0, 10, [[task, 0, 2, 0, WORK[2]]]);
    for (const offset of [-1, -2, -3]) sheet(p2.proj_id, offset, 90, days(task, 2));
  }
  if (p3) sheet(p3.proj_id, -1, 10, [[workTasks(p3.proj_id)[0]!.task_name, 3, 4, 0, WORK[4]]]);

  // Expense trail on the first project. Few exported projects allow expenses, so it is
  // switched on here (local data only) to give the expense screens something to show.
  if (p1 && routeOf(p1.proj_id, 'E')) {
    p1.proj_Expense = 'Yes';
    const pid = p1.proj_id;
    const ok = (offset: number) => covers(person.usr_ID, pid, offset);
    if (ok(0)) w.expense(person.usr_ID, pid, 0, 10, 'Site visit', 'USD', null, [[0, 'Hotel', 'Self', 180]]);
    if (ok(-1))
      w.expense(person.usr_ID, pid, -1, 20, 'Client workshop travel', 'USD', null, [
        [1, 'Air ticket', 'Company', 320],
        [1, 'Food - Dinner', 'Self', 38],
        [2, 'Car rental', 'Self', 145.5],
      ], { next: approverOf(pid) ?? undefined, log: logFor(pid, 'E', 20) });
    if (ok(-2))
      w.expense(person.usr_ID, pid, -2, 15, 'Go-live support travel', 'USD', null, [
        [2, 'Hotel', 'Self', 210],
        [3, 'Food - Lunch', 'Self', 18.5],
      ], { reject: 'Attach the hotel invoice, please.', log: logFor(pid, 'E', 15) });
    if (ok(-3))
      w.expense(person.usr_ID, pid, -3, 90, 'Kick-off workshop', 'USD', null, [
        [2, 'Mileage', 'Self', 64.4],
        [2, 'Food - Lunch', 'Self', 22],
      ], { log: logFor(pid, 'E', 90) });
  }
  if (p1 && p1.proj_WeeklyStatusReporting === 'Yes') {
    t.StatusReport.push({
      SR_ID: 1,
      SR_ProjectID: p1.proj_id,
      SR_ResourceId: person.usr_ID,
      SR_StartWeekDate: w.d(w.week(-1)),
      SR_EndWeekDate: w.d(addDays(w.week(-1), 6)),
      SR_WorkCompletedLastWeek: '- Completed configuration for the current release\n- Ran regression checks',
      SR_WorkPlannedNextWeek: '- Prepare UAT scripts\n- Review open defects',
      SR_Issues: 'Waiting on test environment access.',
      SR_ProjectNotes: '',
    });
  }

  // Teammates on the approver's projects with last week waiting; one has weekend hours (a flag).
  const approverProjects = new Set(t.RouteApproval.filter((r) => r.rta_ApprovalType === 'T' && r.rta_Route1 === approverId).map((r) => r.rta_ProjectId));
  const seen = new Set([person.usr_ID, approverId]);
  for (const r of t.ProjectResources) {
    if (seen.size >= 5) break;
    if (seen.has(r.res_ResourceId) || !active.has(r.res_ResourceId) || !approverProjects.has(r.res_ProjectId)) continue;
    if (t.ProjectMaster.find((p) => p.proj_id === r.res_ProjectId)?.proj_status !== 'Active') continue;
    if (!covers(r.res_ResourceId, r.res_ProjectId, -1)) continue;
    const task = workTasks(r.res_ProjectId)[0]?.task_name;
    if (!task) continue;
    const weekend = seen.size === 3;
    w.timesheet(r.res_ResourceId, r.res_ProjectId, -1, 20, [...days(task, 8), ...(weekend ? ([[task, 5, 4, 0, 'Weekend cut-over']] as CellSeed[]) : [])], {
      next: approverId,
      log: logFor(r.res_ProjectId, 'T', 20),
    });
    seen.add(r.res_ResourceId);
  }
  return approverId;
}
