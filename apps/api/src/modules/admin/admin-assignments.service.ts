import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Assignment, AssignmentDates, SaveAssignment, todayIso } from '@timetrax/shared';
import { fromIso, isoOrNull } from '../../common/dates';
import { ExpensesRepository, ProjectsRepository, TimesheetsRepository, UsersRepository } from '../../db/repositories';
import type { ProjectResources } from '../../db/tables';

const dateOrNull = (iso: string | null) => (iso ? fromIso(iso) : null);

/** ProjectResources rows: who can log time on which project, and when. */
@Injectable()
export class AdminAssignmentsService {
  constructor(
    private readonly users: UsersRepository,
    private readonly projects: ProjectsRepository,
    private readonly timesheets: TimesheetsRepository,
    private readonly expenses: ExpensesRepository,
  ) {}

  async list(filter: { resourceId?: string; projectId?: number }): Promise<Assignment[]> {
    const rows = await this.projects.findAssignments(filter);
    const result = await Promise.all(rows.map((r) => this.toDto(r)));
    return result.sort((a, b) => Number(b.current) - Number(a.current) || a.resourceName.localeCompare(b.resourceName) || a.projectName.localeCompare(b.projectName));
  }

  async create(req: SaveAssignment): Promise<Assignment> {
    const user = await this.users.findById(req.resourceId);
    if (!user) throw new NotFoundException('User not found.');
    if (user.usr_Status !== 'Active') throw new BadRequestException(`${user.usr_Name} is inactive. Reactivate the user first.`);
    const project = await this.projects.findProject(req.projectId);
    if (!project) throw new NotFoundException('Project not found.');
    if (project.proj_status !== 'Active') throw new BadRequestException(`${project.proj_name} is archived. Restore it first.`);
    const existing = await this.projects.findAssignments({ resourceId: req.resourceId, projectId: req.projectId });
    if (existing.length) throw new ConflictException(`${user.usr_Name} is already on ${project.proj_name}. Edit the existing dates instead.`);

    // Rates and currencies aren't edited here yet; NOT NULL rates start at 0.
    await this.projects.insertAssignment({
      res_ResourceId: req.resourceId,
      res_ProjectId: req.projectId,
      res_FromDate: dateOrNull(req.from),
      res_ToDate: dateOrNull(req.to),
      res_DefaultBillingRate: 0,
      res_Cost: 0,
      res_ExpenseCurr: null,
      res_BillHourCurr: null,
    });
    return this.get(req.resourceId, req.projectId);
  }

  async updateDates(resourceId: string, projectId: number, req: AssignmentDates): Promise<Assignment> {
    await this.get(resourceId, projectId);
    await this.projects.updateAssignment(resourceId, projectId, { res_FromDate: dateOrNull(req.from), res_ToDate: dateOrNull(req.to) });
    return this.get(resourceId, projectId);
  }

  /** Only rows nobody logged against; otherwise set an end date. */
  async remove(resourceId: string, projectId: number): Promise<void> {
    const a = await this.get(resourceId, projectId);
    if (a.hasTime) throw new ConflictException(`${a.resourceName} has timesheets or expenses on ${a.projectName}. Set an end date instead.`);
    await this.projects.deleteAssignment(resourceId, projectId);
  }

  private async get(resourceId: string, projectId: number): Promise<Assignment> {
    const [row] = await this.projects.findAssignments({ resourceId, projectId });
    if (!row) throw new NotFoundException('Assignment not found.');
    return this.toDto(row);
  }

  private async toDto(r: ProjectResources): Promise<Assignment> {
    const today = fromIso(todayIso());
    const [user, project, ts, ex] = await Promise.all([
      this.users.findById(r.res_ResourceId),
      this.projects.findProject(r.res_ProjectId),
      this.timesheets.findHeaders({ resourceId: r.res_ResourceId, projectId: r.res_ProjectId }),
      this.expenses.findHeaders({ resourceId: r.res_ResourceId, projectId: r.res_ProjectId }),
    ]);
    const customer = project && (await this.projects.findCustomer(project.proj_customerid));
    return {
      resourceId: r.res_ResourceId,
      resourceName: user?.usr_Name ?? r.res_ResourceId,
      projectId: r.res_ProjectId,
      projectName: project?.proj_name ?? String(r.res_ProjectId),
      customerName: customer?.cust_Name ?? '',
      from: isoOrNull(r.res_FromDate),
      to: isoOrNull(r.res_ToDate),
      current: (!r.res_FromDate || r.res_FromDate <= today) && (!r.res_ToDate || r.res_ToDate >= today),
      hasTime: ts.length > 0 || ex.length > 0,
    };
  }
}
