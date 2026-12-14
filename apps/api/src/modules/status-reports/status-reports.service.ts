import { BadRequestException, Injectable } from '@nestjs/common';
import {
  addDays,
  StatusReport,
  StatusReportBody,
  StatusReportListItem,
  todayIso,
  weekEndOf,
  weekStartOf,
} from '@timetrax/shared';
import { fromIso, isoOf } from '../../common/dates';
import { ProjectsRepository, StatusReportsRepository } from '../../db/repositories';
import type { ProjectMaster, StatusReport as StatusReportRow, UserMaster } from '../../db/tables';

const LIST_WEEKS = 8;

const body = (r: StatusReportRow | undefined): StatusReportBody | null =>
  r
    ? {
        workCompleted: r.SR_WorkCompletedLastWeek ?? '',
        workPlanned: r.SR_WorkPlannedNextWeek ?? '',
        issues: r.SR_Issues ?? '',
        notes: r.SR_ProjectNotes ?? '',
      }
    : null;

@Injectable()
export class StatusReportsService {
  constructor(
    private readonly projects: ProjectsRepository,
    private readonly reports: StatusReportsRepository,
  ) {}

  /** Weeks × projects that require a report (proj_WeeklyStatusReporting, inferred); missing first. */
  async list(user: UserMaster): Promise<StatusReportListItem[]> {
    const thisWeek = weekStartOf(todayIso());
    const required = await this.requiredProjects(user.usr_ID);
    const stored = await this.reports.findForResource(user.usr_ID);
    const items: StatusReportListItem[] = [];
    for (const { project, customerName } of required) {
      for (let i = 0; i < LIST_WEEKS; i++) {
        const weekStart = addDays(thisWeek, -7 * i);
        const done = stored.some((r) => r.SR_ProjectID === project.proj_id && isoOf(r.SR_StartWeekDate) === weekStart);
        items.push({
          projectId: project.proj_id,
          projectName: project.proj_name,
          customerName,
          weekStart,
          weekEnd: weekEndOf(weekStart),
          state: done ? 'done' : i === 0 ? 'due' : 'missing',
        });
      }
    }
    const rank = { missing: 0, due: 1, done: 2 };
    return items.sort((a, b) => rank[a.state] - rank[b.state] || b.weekStart.localeCompare(a.weekStart));
  }

  async get(user: UserMaster, projectId: number, weekStart: string): Promise<StatusReport> {
    const { project, customerName } = await this.requiredProject(user.usr_ID, projectId);
    const [current, last] = await Promise.all([
      this.reports.find(projectId, user.usr_ID, fromIso(weekStart)),
      this.reports.find(projectId, user.usr_ID, fromIso(addDays(weekStart, -7))),
    ]);
    const empty = { workCompleted: '', workPlanned: '', issues: '', notes: '' };
    return {
      ...(body(current) ?? empty),
      projectId,
      projectName: project.proj_name,
      customerName,
      weekStart,
      weekEnd: weekEndOf(weekStart),
      exists: !!current,
      lastWeek: body(last),
    };
  }

  /** Upserts on (project, resource, week start). No approval, as in legacy. */
  async save(user: UserMaster, projectId: number, weekStart: string, req: StatusReportBody): Promise<StatusReport> {
    await this.requiredProject(user.usr_ID, projectId);
    await this.reports.upsert({
      SR_ProjectID: projectId,
      SR_ResourceId: user.usr_ID,
      SR_StartWeekDate: fromIso(weekStart),
      SR_EndWeekDate: fromIso(weekEndOf(weekStart)),
      SR_WorkCompletedLastWeek: req.workCompleted,
      SR_WorkPlannedNextWeek: req.workPlanned,
      SR_Issues: req.issues,
      SR_ProjectNotes: req.notes,
    });
    return this.get(user, projectId, weekStart);
  }

  private async requiredProjects(resourceId: string) {
    const assignments = await this.projects.findAssignments({ resourceId });
    const result: { project: ProjectMaster; customerName: string }[] = [];
    for (const a of assignments) {
      const project = await this.projects.findProject(a.res_ProjectId);
      if (project?.proj_status === 'Active' && project.proj_WeeklyStatusReporting?.trim() === 'Yes') {
        const customer = await this.projects.findCustomer(project.proj_customerid);
        result.push({ project, customerName: customer?.cust_Name ?? '' });
      }
    }
    return result;
  }

  private async requiredProject(resourceId: string, projectId: number) {
    const found = (await this.requiredProjects(resourceId)).find((p) => p.project.proj_id === projectId);
    if (!found) throw new BadRequestException("That project doesn't need a status report from you.");
    return found;
  }
}
