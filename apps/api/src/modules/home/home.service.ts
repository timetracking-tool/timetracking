import { Injectable } from '@nestjs/common';
import {
  addDays,
  AttentionItem,
  HomeView,
  isoWeekNumber,
  todayIso,
  weekStartOf,
} from '@timetrax/shared';
import { round2 } from '../../common/dates';
import type { UserMaster } from '../../db/tables';
import { MeService } from '../me/me.service';
import { TimeService } from '../time/time.service';

/** 2026-12-13 → Dec 13 */
const shortDate = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

/** B1 Home: this week, by project, and what needs attention (design §6.7). */
@Injectable()
export class HomeService {
  constructor(
    private readonly time: TimeService,
    private readonly meService: MeService,
  ) {}

  async home(user: UserMaster, isApprover: boolean): Promise<HomeView> {
    const weekStart = weekStartOf(todayIso());
    const week = await this.time.week(user, weekStart);

    const days = week.days.map((date) => ({
      date,
      hours: round2(
        week.projects.reduce(
          (s, p) => s + p.cells.filter((c) => c.date === date).reduce((t, c) => t + c.billable + c.nonBillable, 0),
          0,
        ),
      ),
    }));

    const projects = week.projects.map((p) => ({
      projectId: p.projectId,
      projectName: p.projectName,
      customerName: p.customerName,
      timeStatus: p.status.status,
      hours: round2(p.cells.reduce((s, c) => s + c.billable + c.nonBillable, 0)),
      expenseStatus: p.allowsExpenses ? p.expenseStatus : null,
      expenseReportId: p.expenseReportId,
      statusReport: p.requiresStatusReport ? (p.statusReportDone ? ('done' as const) : ('due' as const)) : null,
    }));

    const attention: AttentionItem[] = [];
    const history = await this.time.list(user, 'open');
    for (const item of history.filter((h) => h.status.status === 'rejected')) {
      attention.push({
        kind: 'rejected',
        text: `Week ${isoWeekNumber(item.weekStart)} · ${item.customerName}: rejected`,
        link: `/time/${item.weekStart}?project=${item.projectId}`,
      });
    }
    for (const item of history.filter((h) => h.status.status === 'draft' && h.weekStart < weekStart)) {
      attention.push({
        kind: 'overdue',
        text: `Week ${isoWeekNumber(item.weekStart)} · ${item.customerName}: overdue, due ${shortDate(item.dueDate)}`,
        link: `/time/${item.weekStart}`,
      });
    }
    if (isApprover) {
      const pending = await this.meService.pendingApprovals(user.usr_ID);
      if (pending > 0) {
        attention.push({
          kind: 'approvals',
          text: `${pending} ${pending === 1 ? 'item' : 'items'} awaiting your approval`,
          link: '/approvals',
        });
      }
    }
    const lastWeek = addDays(weekStart, -7);
    const lastWeekView = await this.time.week(user, lastWeek);
    for (const p of lastWeekView.projects.filter((x) => x.requiresStatusReport && !x.statusReportDone)) {
      attention.push({
        kind: 'statusReport',
        text: `Status report missing: ${p.customerName}, last week`,
        link: `/status/${p.projectId}/${lastWeek}`,
      });
    }

    return {
      weekStart,
      weekEnd: week.weekEnd,
      weekNumber: week.weekNumber,
      dueDate: week.weekEnd,
      expectedHours: week.expectedHours,
      totalHours: round2(days.reduce((s, d) => s + d.hours, 0)),
      days,
      projects,
      attention,
    };
  }
}
