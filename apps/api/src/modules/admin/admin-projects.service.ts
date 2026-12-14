import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { CustomerOption, ProjectDetail, SaveProject, SaveRoutes, SaveTask, StatusCode, todayIso } from '@timetrax/shared';
import { fromIso, isoOrNull } from '../../common/dates';
import {
  ExpensesRepository,
  ProjectsRepository,
  StatusReportsRepository,
  TimesheetsRepository,
  UsersRepository,
} from '../../db/repositories';
import { LEAVE_TASKS, ProjectMaster, ProjectTasks, RouteType } from '../../db/tables';
import { routeOfApproval } from '../workflow/workflow.service';
import { AdminAssignmentsService } from './admin-assignments.service';

const isLeave = (t: ProjectTasks) => LEAVE_TASKS.includes(t.task_name.trim());
const isPending = (code: number | null) => code != null && code >= StatusCode.Submitted && code < StatusCode.Approved;
const yesNo = (v: boolean) => (v ? 'Yes' : 'No');

/** I6: project details, tasks, team and approval routes. */
@Injectable()
export class AdminProjectsService {
  constructor(
    private readonly projects: ProjectsRepository,
    private readonly users: UsersRepository,
    private readonly timesheets: TimesheetsRepository,
    private readonly expenses: ExpensesRepository,
    private readonly statusReports: StatusReportsRepository,
    private readonly assignments: AdminAssignmentsService,
  ) {}

  async customers(): Promise<CustomerOption[]> {
    const rows = await this.projects.findCustomers();
    return rows.map((c) => ({ id: c.cust_Id, name: c.cust_Name, active: c.cust_Status === 'Active' })).sort((a, b) => a.name.localeCompare(b.name));
  }

  async get(id: number): Promise<ProjectDetail> {
    const p = await this.find(id);
    const [customer, tasks, team, ts, ex, statusReports, tRoute, eRoute] = await Promise.all([
      this.projects.findCustomer(p.proj_customerid),
      this.projects.findTasks(id),
      this.assignments.list({ projectId: id }),
      this.timesheets.findHeaders({ projectId: id }),
      this.expenses.findHeaders({ projectId: id }),
      this.statusReports.countForProject(id),
      this.projects.findRoute(id, RouteType.Timesheet),
      this.projects.findRoute(id, RouteType.Expense),
    ]);
    const taskRows = await Promise.all(
      tasks.map(async (t) => ({
        taskId: t.task_id,
        name: t.task_name,
        description: t.task_description,
        isLeave: isLeave(t),
        hasTime: (await this.timesheets.countCellsByTask(t.task_id)) > 0,
      })),
    );
    const usage = { timesheets: ts.length, expenses: ex.length, statusReports };
    return {
      projectId: p.proj_id,
      name: p.proj_name,
      customerId: p.proj_customerid,
      customerName: customer?.cust_Name ?? '',
      description: p.proj_description,
      active: p.proj_status === 'Active',
      startDate: isoOrNull(p.proj_startdate),
      endDate: isoOrNull(p.proj_endDate),
      managerId: p.proj_Manager?.trim() || null,
      expensesAllowed: p.proj_Expense?.trim() === 'Yes',
      statusReportRequired: p.proj_WeeklyStatusReporting?.trim() === 'Yes',
      tasks: taskRows,
      team,
      routes: { timesheet: routeOfApproval(tRoute), expense: routeOfApproval(eRoute) },
      usage,
      inFlight: ts.filter((h) => isPending(h.tsh_Status)).length + ex.filter((h) => isPending(h.exh_Status)).length,
      canDelete: !usage.timesheets && !usage.expenses && !usage.statusReports && !team.length,
    };
  }

  /** New projects get the Holiday and Vacation system tasks. */
  async create(req: SaveProject): Promise<ProjectDetail> {
    await this.validate(req);
    const p = await this.projects.insertProject({
      ...this.columns(req),
      proj_status: 'Active',
      proj_StartDay: 'MON',
      proj_EndDay: 'SUN',
      proj_DueTime: null,
      proj_reminderday: '',
      proj_reminderduetime: '',
      proj_SmartsheetProjectId: '',
    });
    for (const [i, name] of LEAVE_TASKS.entries()) {
      await this.projects.insertTask({ task_projectid: p.proj_id, task_name: name, task_description: null, task_displayOrder: i + 1 });
    }
    return this.get(p.proj_id);
  }

  async update(id: number, req: SaveProject): Promise<ProjectDetail> {
    await this.find(id);
    await this.validate(req, id);
    await this.projects.updateProject(id, this.columns(req));
    return this.get(id);
  }

  /** Archive hides the project from pickers and ends open assignments today; history stays. */
  async setActive(id: number, active: boolean): Promise<ProjectDetail> {
    await this.find(id);
    await this.projects.updateProject(id, { proj_status: active ? 'Active' : 'Inactive' });
    if (!active) {
      const today = fromIso(todayIso());
      const open = (await this.projects.findAssignments({ projectId: id })).filter((a) => !a.res_ToDate || a.res_ToDate > today);
      for (const a of open) await this.projects.updateAssignment(a.res_ResourceId, id, { res_ToDate: today });
    }
    return this.get(id);
  }

  async remove(id: number): Promise<void> {
    const d = await this.get(id);
    if (!d.canDelete) {
      const used = [
        d.usage.timesheets && `${d.usage.timesheets} timesheets`,
        d.usage.expenses && `${d.usage.expenses} expense reports`,
        d.usage.statusReports && `${d.usage.statusReports} status reports`,
        d.team.length && `${d.team.length} team members`,
      ].filter(Boolean);
      throw new ConflictException(`It has ${used.join(', ')}, so it can't be deleted. Archive it instead.`);
    }
    await this.projects.deleteProject(id);
  }

  async addTask(id: number, req: SaveTask): Promise<ProjectDetail> {
    await this.find(id);
    const tasks = await this.projects.findTasks(id);
    this.assertTaskName(req.name, tasks);
    await this.projects.insertTask({ task_projectid: id, task_name: req.name, task_description: req.description, task_displayOrder: tasks.length + 1 });
    await this.normaliseOrder(id);
    return this.get(id);
  }

  async updateTask(id: number, taskId: number, req: SaveTask): Promise<ProjectDetail> {
    const tasks = await this.projects.findTasks(id);
    const task = this.taskOf(tasks, taskId);
    this.assertTaskName(req.name, tasks, taskId);
    await this.projects.updateTask(task.task_id, { task_name: req.name, task_description: req.description });
    return this.get(id);
  }

  async deleteTask(id: number, taskId: number): Promise<ProjectDetail> {
    const task = this.taskOf(await this.projects.findTasks(id), taskId);
    if ((await this.timesheets.countCellsByTask(taskId)) > 0) {
      throw new ConflictException(`Hours are booked on "${task.task_name}", so it can't be deleted.`);
    }
    await this.projects.deleteTask(taskId);
    await this.normaliseOrder(id);
    return this.get(id);
  }

  async reorderTasks(id: number, taskIds: number[]): Promise<ProjectDetail> {
    const tasks = await this.projects.findTasks(id);
    if (taskIds.length !== tasks.length || !tasks.every((t) => taskIds.includes(t.task_id))) {
      throw new BadRequestException('Send every task of the project exactly once.');
    }
    await this.normaliseOrder(id, taskIds);
    return this.get(id);
  }

  /** In-flight documents keep the route copied at submit; new submissions use this one. */
  async saveRoutes(id: number, req: SaveRoutes): Promise<ProjectDetail> {
    await this.find(id);
    const users = await this.users.findAll();
    for (const approver of [...req.timesheet, ...req.expense]) {
      const u = users.find((x) => x.usr_ID === approver);
      if (!u) throw new BadRequestException(`Approver "${approver}" doesn't exist.`);
      if (u.usr_Status !== 'Active') throw new BadRequestException(`${u.usr_Name} is inactive and can't approve.`);
    }
    await this.projects.saveRoute(id, RouteType.Timesheet, req.timesheet);
    await this.projects.saveRoute(id, RouteType.Expense, req.expense);
    return this.get(id);
  }

  private async find(id: number): Promise<ProjectMaster> {
    const p = await this.projects.findProject(id);
    if (!p) throw new NotFoundException('Project not found.');
    return p;
  }

  private columns(req: SaveProject) {
    return {
      proj_name: req.name,
      proj_customerid: req.customerId,
      proj_description: req.description,
      proj_startdate: req.startDate ? fromIso(req.startDate) : null,
      proj_endDate: req.endDate ? fromIso(req.endDate) : null,
      proj_Manager: req.managerId,
      proj_Expense: yesNo(req.expensesAllowed),
      proj_WeeklyStatusReporting: yesNo(req.statusReportRequired),
    };
  }

  private async validate(req: SaveProject, selfId?: number) {
    const customer = await this.projects.findCustomer(req.customerId);
    if (!customer) throw new BadRequestException('Choose a customer.');
    if (req.managerId && !(await this.users.findById(req.managerId))) throw new BadRequestException(`Manager "${req.managerId}" doesn't exist.`);
    const clash = (await this.projects.findProjects()).find(
      (p) => p.proj_customerid === req.customerId && p.proj_id !== selfId && p.proj_name.trim().toLowerCase() === req.name.trim().toLowerCase(),
    );
    if (clash) throw new ConflictException(`${customer.cust_Name} already has a project called "${clash.proj_name}".`);
  }

  private taskOf(tasks: ProjectTasks[], taskId: number): ProjectTasks {
    const task = tasks.find((t) => t.task_id === taskId);
    if (!task) throw new NotFoundException('Task not found.');
    if (isLeave(task)) throw new BadRequestException(`${task.task_name} is a system task and can't be changed.`);
    return task;
  }

  private assertTaskName(name: string, tasks: ProjectTasks[], exceptId?: number) {
    const n = name.trim().toLowerCase();
    if (LEAVE_TASKS.some((l) => l.toLowerCase() === n)) throw new BadRequestException(`"${name}" is reserved for the system task.`);
    if (tasks.some((t) => t.task_id !== exceptId && t.task_name.trim().toLowerCase() === n)) {
      throw new ConflictException(`There's already a task called "${name}".`);
    }
  }

  /** Renumbers task_displayOrder 1..n in the given order, Holiday and Vacation always last. */
  private async normaliseOrder(projectId: number, order?: number[]) {
    const tasks = await this.projects.findTasks(projectId);
    const position = (t: ProjectTasks) => (order ? order.indexOf(t.task_id) : (t.task_displayOrder ?? 0));
    const sorted = [...tasks].sort((a, b) => Number(isLeave(a)) - Number(isLeave(b)) || position(a) - position(b));
    for (const [i, t] of sorted.entries()) {
      if (t.task_displayOrder !== i + 1) await this.projects.updateTask(t.task_id, { task_displayOrder: i + 1 });
    }
  }
}
