import { Injectable } from '@nestjs/common';
import { addDays, MyHours, MyHoursPeriod, StatusInfo, todayIso, weekStartOf } from '@timetrax/shared';
import { isoOf, round2 } from '../../common/dates';
import { ProjectsRepository, TimesheetsRepository } from '../../db/repositories';
import { LEAVE_TASKS, UserMaster } from '../../db/tables';
import { compactRoute, WorkflowService } from '../workflow/workflow.service';

/** Lower rank = needs more attention; the week shows its worst timesheet. */
const RANK: Record<StatusInfo['status'], number> = {
  rejected: 0,
  draft: 1,
  notStarted: 2,
  submitted: 3,
  inApproval: 4,
  approved: 5,
};

@Injectable()
export class ReportsService {
  constructor(
    private readonly timesheets: TimesheetsRepository,
    private readonly projects: ProjectsRepository,
    private readonly workflow: WorkflowService,
  ) {}

  async myHours(user: UserMaster, period: MyHoursPeriod): Promise<MyHours> {
    const today = todayIso();
    const thisWeek = weekStartOf(today);
    const from =
      period === '4w' ? addDays(thisWeek, -21) : period === 'month' ? `${today.slice(0, 7)}-01` : `${today.slice(0, 4)}-01-01`;
    const firstWeek = period === '4w' ? from : weekStartOf(from) < from ? addDays(weekStartOf(from), 7) : weekStartOf(from);

    const names = await this.workflow.names();
    const headers = (await this.timesheets.findHeaders({ resourceId: user.usr_ID })).filter((h) => {
      const ws = isoOf(h.tsh_StartWeekDate);
      return ws >= firstWeek && ws <= thisWeek;
    });

    let billable = 0;
    let leave = 0;
    const byProject = new Map<number, number>();
    const byWeek = new Map<string, { hours: number; status: StatusInfo | null }>();
    for (let w = firstWeek; w <= thisWeek; w = addDays(w, 7)) byWeek.set(w, { hours: 0, status: null });

    for (const h of headers) {
      const tasks = await this.projects.findTasks(h.tsh_ProjectID);
      const leaveIds = new Set(tasks.filter((t) => LEAVE_TASKS.includes(t.task_name)).map((t) => t.task_id));
      const cells = await this.timesheets.findCells(h.tsh_ID);
      for (const c of cells) {
        for (const e of c.entries) {
          if (e.thd_Type === 'B') billable += e.thd_Hours ?? 0;
          if (leaveIds.has(c.detail.tsd_taskID ?? -1) && e.thd_Type !== 'M') leave += e.thd_Hours ?? 0;
        }
      }
      byProject.set(h.tsh_ProjectID, (byProject.get(h.tsh_ProjectID) ?? 0) + h.tsh_TotalHrs);
      const week = byWeek.get(isoOf(h.tsh_StartWeekDate))!;
      week.hours += h.tsh_TotalHrs;
      const status = this.workflow.statusInfo(
        h.tsh_Status,
        compactRoute([h.tsh_Route1, h.tsh_Route2, h.tsh_Route3, h.tsh_Route4, h.tsh_Route5]),
        h.tsh_NextApproval,
        h.tsh_Paid,
        names,
      );
      if (!week.status || RANK[status.status] < RANK[week.status.status]) week.status = status;
    }

    const projectRows = await Promise.all(
      [...byProject].map(async ([id, hours]) => {
        const p = await this.projects.findProject(id);
        const c = p && (await this.projects.findCustomer(p.proj_customerid));
        return { projectName: p?.proj_name ?? '', customerName: c?.cust_Name ?? '', hours: round2(hours) };
      }),
    );
    const total = round2([...byProject.values()].reduce((s, h) => s + h, 0));
    return {
      period,
      from: firstWeek,
      to: addDays(thisWeek, 6),
      total,
      billable: round2(billable),
      leaveHours: round2(leave),
      byProject: projectRows.sort((a, b) => b.hours - a.hours),
      byWeek: [...byWeek].map(([weekStart, w]) => ({ weekStart, hours: round2(w.hours), status: w.status })).reverse(),
    };
  }
}
