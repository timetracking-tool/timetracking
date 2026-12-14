import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import {
  addDays,
  AdminHome,
  AdminProject,
  AdminTodo,
  AdminUser,
  ApprovalItem,
  daysBetween,
  DocType,
  ExpenseCategory,
  SaveExpenseCategory,
  StatusCode,
  todayIso,
  UserStatusChange,
  weekStartOf,
  WorkItemStatus,
} from '@timetrax/shared';
import { fromIso, isoOrNull } from '../../common/dates';
import {
  ExpensesRepository,
  ProjectsRepository,
  ReferenceRepository,
  TimesheetsRepository,
  UsersRepository,
} from '../../db/repositories';
import { RouteApproval, RouteType } from '../../db/tables';
import { ApprovalsService } from '../approvals/approvals.service';
import { routeOfApproval, WorkflowService } from '../workflow/workflow.service';

/** usr_Status literal for inactive users isn't determined (the UI filter says "InActive"). */
const INACTIVE = 'Inactive';
const isPending = (code: number | null) => code != null && code >= StatusCode.Submitted && code < StatusCode.Approved;

@Injectable()
export class AdminService {
  constructor(
    private readonly users: UsersRepository,
    private readonly projects: ProjectsRepository,
    private readonly timesheets: TimesheetsRepository,
    private readonly expenses: ExpensesRepository,
    private readonly reference: ReferenceRepository,
    private readonly approvals: ApprovalsService,
    private readonly workflow: WorkflowService,
  ) {}

  /** I1: a to-do list; rows at zero are dropped (design §6.7). */
  async home(): Promise<AdminHome> {
    const today = todayIso();
    const lastWeek = addDays(weekStartOf(today), -7);
    const [users, projects, routes, assignments, ts, ex] = await Promise.all([
      this.users.findAll(),
      this.projects.findProjects(),
      this.projects.findRoutes(),
      this.projects.findAssignments({}),
      this.timesheets.findHeaders({}),
      this.expenses.findHeaders({}),
    ]);
    const active = users.filter((u) => u.usr_Status === 'Active');
    const covers = (from: Date | null, to: Date | null, start: string, end: string) =>
      (!from || from <= fromIso(end)) && (!to || to >= fromIso(start));

    const missingLastWeek = active.filter((u) =>
      assignments
        .filter((a) => a.res_ResourceId === u.usr_ID && covers(a.res_FromDate, a.res_ToDate, lastWeek, addDays(lastWeek, 6)))
        .some((a) => {
          const h = ts.find((t) => t.tsh_ResourceID === u.usr_ID && t.tsh_ProjectID === a.res_ProjectId && t.tsh_StartWeekDate.getTime() === fromIso(lastWeek).getTime());
          return !h || h.tsh_Status < StatusCode.Submitted;
        }),
    ).length;

    const waitingDays = (d: Date | null) => (d ? daysBetween(d.toISOString().slice(0, 10), today) : 0);
    const pendingDocs = [
      ...ts.filter((h) => isPending(h.tsh_Status)).map((h) => waitingDays(h.tsh_SubmittedDate)),
      ...ex.filter((h) => isPending(h.exh_Status)).map((h) => waitingDays(h.exh_SubmittedDate)),
    ];
    const activeProjects = projects.filter((p) => p.proj_status === 'Active');
    const noApprover = activeProjects.filter((p) => !routeOfApproval(routes.find((r) => r.rta_ProjectId === p.proj_id && r.rta_ApprovalType === RouteType.Timesheet)).length).length;
    const ending = assignments.filter((a) => a.res_ToDate && a.res_ToDate >= fromIso(today) && a.res_ToDate <= fromIso(addDays(today, 14))).length;
    const unassigned = active.filter(
      (u) => u.usr_Type === 'Resource' && !assignments.some((a) => a.res_ResourceId === u.usr_ID && covers(a.res_FromDate, a.res_ToDate, today, today)),
    ).length;

    const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
    const todos: AdminTodo[] = [
      { group: 'fixNow', count: missingLastWeek, text: `${plural(missingLastWeek, "person hasn't", "people haven't")} sent last week's timesheet`, action: 'See who', link: '/admin/work-items?status=draft' },
      { group: 'fixNow', count: pendingDocs.filter((d) => d > 7 && d <= 90).length, text: `${plural(pendingDocs.filter((d) => d > 7 && d <= 90).length, 'approval has', 'approvals have')} waited more than a week`, action: 'See who', link: '/admin/work-items?status=pending' },
      { group: 'fixNow', count: noApprover, text: `${plural(noApprover, 'active project has', 'active projects have')} no approver`, action: 'Set approvers', link: '/admin/projects?attention=1' },
      { group: 'fixNow', count: pendingDocs.filter((d) => d > 90).length, text: `${plural(pendingDocs.filter((d) => d > 90).length, 'item has', 'items have')} been pending for over 3 months`, action: 'Review', link: '/admin/work-items?status=pending' },
      { group: 'comingUp', count: ending, text: `${plural(ending, 'project assignment ends', 'project assignments end')} in the next 2 weeks`, action: 'Review', link: '/admin/projects' },
      { group: 'comingUp', count: unassigned, text: `${plural(unassigned, "person can't", "people can't")} log time yet`, action: 'Assign', link: '/admin/users?unassigned=1' },
    ];
    return { todos: todos.filter((t) => t.count > 0) };
  }

  async listUsers(): Promise<AdminUser[]> {
    const today = fromIso(todayIso());
    const [users, assignments, routes] = await Promise.all([
      this.users.findAll(),
      this.projects.findAssignments({}),
      this.projects.findRoutes(),
    ]);
    const names = new Map(users.map((u) => [u.usr_ID, u.usr_Name]));
    return users
      .map((u) => ({
        userId: u.usr_ID,
        name: u.usr_Name,
        email: u.usr_Email,
        type: u.usr_Type,
        employment: u.usr_EmpCont?.trim() ?? null,
        status: u.usr_Status,
        active: u.usr_Status === 'Active',
        manager: u.usr_MgrId ? (names.get(u.usr_MgrId.trim()) ?? u.usr_MgrId) : null,
        projectCount: assignments.filter((a) => a.res_ResourceId === u.usr_ID && (!a.res_ToDate || a.res_ToDate >= today)).length,
        onRoutes: routes.filter((r) => routeOfApproval(r).includes(u.usr_ID)).length,
      }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  /** Users are never deleted; deactivating stops sign-in and ends open assignments today. */
  async setUserStatus(userId: string, change: UserStatusChange): Promise<AdminUser> {
    const user = await this.users.findById(userId);
    if (!user) throw new NotFoundException('User not found.');
    const today = fromIso(todayIso());
    if (change.active) {
      await this.users.update(userId, { usr_Status: 'Active', usr_InactiveDate: null });
    } else {
      await this.users.update(userId, { usr_Status: INACTIVE, usr_InactiveDate: today });
      const open = (await this.projects.findAssignments({ resourceId: userId })).filter((a) => !a.res_ToDate || a.res_ToDate > today);
      for (const a of open) await this.projects.updateAssignment(userId, a.res_ProjectId, { res_ToDate: today });
    }
    return (await this.listUsers()).find((u) => u.userId === userId)!;
  }

  async listProjects(): Promise<AdminProject[]> {
    const [projects, routes, assignments, users] = await Promise.all([
      this.projects.findProjects(),
      this.projects.findRoutes(),
      this.projects.findAssignments({}),
      this.users.findAll(),
    ]);
    const names = new Map(users.map((u) => [u.usr_ID, u.usr_Name]));
    const hasRoute = (id: number, type: string) =>
      routeOfApproval(routes.find((r: RouteApproval) => r.rta_ProjectId === id && r.rta_ApprovalType === type)).length > 0;
    const result: AdminProject[] = [];
    for (const p of projects) {
      const customer = await this.projects.findCustomer(p.proj_customerid);
      result.push({
        projectId: p.proj_id,
        projectName: p.proj_name,
        customerName: customer?.cust_Name ?? '',
        status: p.proj_status,
        active: p.proj_status === 'Active',
        startDate: isoOrNull(p.proj_startdate),
        endDate: isoOrNull(p.proj_endDate),
        manager: p.proj_Manager ? (names.get(p.proj_Manager.trim()) ?? p.proj_Manager) : null,
        hasTimesheetRoute: hasRoute(p.proj_id, RouteType.Timesheet),
        hasExpenseRoute: p.proj_Expense?.trim() === 'Yes' ? hasRoute(p.proj_id, RouteType.Expense) : true,
        teamSize: assignments.filter((a) => a.res_ProjectId === p.proj_id).length,
      });
    }
    return result.sort((a, b) => a.customerName.localeCompare(b.customerName) || a.projectName.localeCompare(b.projectName));
  }

  /** I10: every timesheet and expense report, filtered by status. */
  async workItems(status: WorkItemStatus, type?: DocType): Promise<ApprovalItem[]> {
    const names = await this.workflow.names();
    const keep = (code: number | null) =>
      status === 'all' ||
      (status === 'pending' && isPending(code)) ||
      (status === 'draft' && code === StatusCode.New) ||
      (status === 'rejected' && code === StatusCode.Rejected) ||
      (status === 'approved' && code === StatusCode.Approved);
    const items: ApprovalItem[] = [];
    if (type !== 'expense') {
      for (const h of (await this.timesheets.findHeaders({})).filter((h) => keep(h.tsh_Status))) {
        items.push(await this.approvals.timesheetItem(h, names));
      }
    }
    if (type !== 'timesheet') {
      for (const h of (await this.expenses.findHeaders({})).filter((h) => keep(h.exh_Status))) {
        items.push(await this.approvals.expenseItem(h, names));
      }
    }
    return items.sort((a, b) => b.weekStart.localeCompare(a.weekStart));
  }

  async listCategories(): Promise<ExpenseCategory[]> {
    const rows = await this.reference.findCategories();
    return Promise.all(
      rows.map(async (c) => ({
        id: c.ctg_id,
        name: c.ctg_name,
        group: c.ctg_group,
        paidBy: c.ctg_PaidBy?.trim() === 'S' ? ('self' as const) : ('company' as const),
        accountCode: c.ctg_AccCode,
        usedOn: await this.expenses.countLinesByCategory(c.ctg_id),
      })),
    ).then((list) => list.sort((a, b) => a.name.localeCompare(b.name)));
  }

  async createCategory(req: SaveExpenseCategory): Promise<ExpenseCategory> {
    await this.assertUniqueName(req.name);
    const row = await this.reference.insertCategory({
      ctg_name: req.name,
      ctg_group: req.group,
      ctg_PaidBy: req.paidBy === 'self' ? 'S' : 'C',
      ctg_AccCode: req.accountCode,
    });
    return (await this.listCategories()).find((c) => c.id === row.ctg_id)!;
  }

  async updateCategory(id: number, req: SaveExpenseCategory): Promise<ExpenseCategory> {
    if (!(await this.reference.findCategory(id))) throw new NotFoundException('Category not found.');
    await this.assertUniqueName(req.name, id);
    await this.reference.updateCategory(id, {
      ctg_name: req.name,
      ctg_group: req.group,
      ctg_PaidBy: req.paidBy === 'self' ? 'S' : 'C',
      ctg_AccCode: req.accountCode,
    });
    return (await this.listCategories()).find((c) => c.id === id)!;
  }

  /** Hard delete only when no expense line uses the category (avoids orphaned lines). */
  async deleteCategory(id: number): Promise<void> {
    if (!(await this.reference.findCategory(id))) throw new NotFoundException('Category not found.');
    const used = await this.expenses.countLinesByCategory(id);
    if (used > 0) throw new ConflictException(`It's used on ${used} expense lines, so it can't be deleted.`);
    await this.reference.deleteCategory(id);
  }

  private async assertUniqueName(name: string, exceptId?: number) {
    const clash = (await this.reference.findCategories()).find(
      (c) => c.ctg_name.trim().toLowerCase() === name.trim().toLowerCase() && c.ctg_id !== exceptId,
    );
    if (clash) throw new ConflictException(`There's already a category called "${clash.ctg_name}".`);
  }
}
