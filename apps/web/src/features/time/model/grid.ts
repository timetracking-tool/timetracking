import {
  Cell,
  EXPECTED_WEEK_HOURS,
  isWeekend,
  MAX_DAY_HOURS,
  ProjectWeek,
  WeekView,
} from '@timetrax/shared';

/** Pure timesheet-grid logic (frontend-design §7.6). Totals are always derived, never stored. */

export type CellValue = Pick<Cell, 'billable' | 'nonBillable' | 'billableDescription' | 'nonBillableDescription'>;

export const EMPTY_CELL: CellValue = { billable: 0, nonBillable: 0, billableDescription: '', nonBillableDescription: '' };

const r2 = (v: number) => Math.round(v * 100) / 100;

export const cellTotal = (c: CellValue) => r2(c.billable + c.nonBillable);

export const isEmptyCell = (c: CellValue) =>
  c.billable === 0 && c.nonBillable === 0 && !c.billableDescription.trim() && !c.nonBillableDescription.trim();

export const hasDescription = (c: CellValue) => !!(c.billableDescription.trim() || c.nonBillableDescription.trim());

/** A cell with both parts can't be edited as one number; it opens the entry sheet instead. */
export const isSplit = (c: CellValue) => c.billable > 0 && c.nonBillable > 0;

export function getCell(cells: Cell[], taskId: number, date: string): CellValue {
  return cells.find((c) => c.taskId === taskId && c.date === date) ?? EMPTY_CELL;
}

/** Returns a new cell list with the patch applied; empty cells are dropped. */
export function setCell(cells: Cell[], taskId: number, date: string, patch: Partial<CellValue>): Cell[] {
  const current = getCell(cells, taskId, date);
  // Key last: a patch copied from another cell must not move it to that cell's day.
  const next: Cell = { ...current, ...patch, taskId, date };
  const rest = cells.filter((c) => !(c.taskId === taskId && c.date === date));
  return isEmptyCell(next) ? rest : [...rest, next];
}

/** Typing a single number: billable, or non-billable on Holiday/Vacation rows (legacy rule). */
export function typedHoursPatch(hours: number, isLeave: boolean): Partial<CellValue> {
  return isLeave ? { billable: 0, nonBillable: hours } : { billable: hours };
}

export const rowTotal = (cells: Cell[], taskId: number) =>
  r2(cells.filter((c) => c.taskId === taskId).reduce((s, c) => s + cellTotal(c), 0));

export const dayTotal = (cells: Cell[], date: string) =>
  r2(cells.filter((c) => c.date === date).reduce((s, c) => s + cellTotal(c), 0));

export const projectTotal = (cells: Cell[]) => r2(cells.reduce((s, c) => s + cellTotal(c), 0));

export function weekTotals(projects: Pick<ProjectWeek, 'cells'>[]) {
  const all = projects.flatMap((p) => p.cells);
  const billable = r2(all.reduce((s, c) => s + c.billable, 0));
  const nonBillable = r2(all.reduce((s, c) => s + c.nonBillable, 0));
  return { billable, nonBillable, total: r2(billable + nonBillable) };
}

/** Day totals across every project of the week (the real daily total, P4). */
export function dayTotals(projects: Pick<ProjectWeek, 'cells'>[], days: string[]): Record<string, number> {
  return Object.fromEntries(days.map((d) => [d, r2(projects.reduce((s, p) => s + dayTotal(p.cells, d), 0))]));
}

export function overLimitDays(projects: Pick<ProjectWeek, 'cells'>[], days: string[]): string[] {
  const totals = dayTotals(projects, days);
  return days.filter((d) => (totals[d] ?? 0) > MAX_DAY_HOURS);
}

export const isEditable = (p: ProjectWeek) => p.allowedActions.includes('save');

/** Projects that can go into the submit review: Draft or Rejected with hours. */
export const submittable = (view: WeekView) =>
  view.projects.filter((p) => p.allowedActions.includes('submit') && projectTotal(p.cells) > 0);

export interface Finding {
  kind: 'error' | 'advisory';
  text: string;
  /** Day and task to jump to when the person clicks Fix / Add. */
  date?: string;
  projectId?: number;
  taskId?: number;
}

/**
 * Errors block submit; advisories warn (frontend-design §7.5).
 * `selected` are the projects being submitted; day totals count every project.
 */
export function reviewFindings(view: WeekView, selected: ProjectWeek[], label: (iso: string) => string = (d) => d): Finding[] {
  const findings: Finding[] = [];
  for (const d of overLimitDays(view.projects, view.days)) {
    findings.push({ kind: 'error', text: `${label(d)} has more than ${MAX_DAY_HOURS} h across your projects.`, date: d });
  }
  for (const p of selected) {
    if (projectTotal(p.cells) <= 0) findings.push({ kind: 'error', text: `${p.projectName} has no hours.`, projectId: p.projectId });
    if (!p.route.length) findings.push({ kind: 'error', text: `${p.projectName} has no approver assigned.`, projectId: p.projectId });
  }

  const totals = dayTotals(view.projects, view.days);
  for (const d of view.days) {
    if (!isWeekend(d) && (totals[d] ?? 0) === 0) findings.push({ kind: 'advisory', text: `${label(d)} has no hours.`, date: d });
    if ((totals[d] ?? 0) > 12 && (totals[d] ?? 0) <= MAX_DAY_HOURS) {
      findings.push({ kind: 'advisory', text: `${label(d)} has ${totals[d]} h, above 12 h.`, date: d });
    }
  }
  const weekTotal = weekTotals(view.projects).total;
  if (weekTotal < (view.expectedHours || EXPECTED_WEEK_HOURS)) {
    findings.push({ kind: 'advisory', text: `Week total ${weekTotal} h is under ${view.expectedHours} h.` });
  }
  for (const p of selected) {
    const tasks = new Map(p.tasks.map((t) => [t.taskId, t]));
    for (const c of [...p.cells].sort((a, b) => a.date.localeCompare(b.date))) {
      const task = tasks.get(c.taskId);
      if (!task || task.isLeave) continue;
      if (c.billable > 0 && !c.billableDescription.trim()) {
        findings.push({ kind: 'advisory', text: `${label(c.date)}, ${task.name} has no description.`, date: c.date, projectId: p.projectId, taskId: c.taskId });
      }
    }
  }
  return findings;
}

/**
 * Copies hours and descriptions from `source` into empty cells of `target` (NF-03).
 * Never overwrites a cell that already has something.
 */
export function copyInto(target: Cell[], source: Cell[], mapDate: (sourceDate: string) => string): Cell[] {
  let result = target;
  for (const c of source) {
    const date = mapDate(c.date);
    if (!isEmptyCell(getCell(result, c.taskId, date))) continue;
    result = setCell(result, c.taskId, date, {
      billable: c.billable,
      nonBillable: c.nonBillable,
      billableDescription: c.billableDescription,
      nonBillableDescription: c.nonBillableDescription,
    });
  }
  return result;
}

/** Last non-empty billable description used on a task this week, for "Use last description". */
export function lastDescription(cells: Cell[], taskId: number, beforeDate: string): string | null {
  const prior = cells
    .filter((c) => c.taskId === taskId && c.date < beforeDate && c.billableDescription.trim())
    .sort((a, b) => b.date.localeCompare(a.date));
  return prior[0]?.billableDescription ?? null;
}

export interface DayDifference {
  date: string;
  mine: number;
  theirs: number;
  /** Same hours, different descriptions or task split. */
  detailsDiffer: boolean;
}

/** The days where my draft and the server's hours differ, for the conflict sheet. */
export function dayDifferences(mine: Cell[], theirs: Cell[], days: string[]): DayDifference[] {
  const key = (c: Cell) => `${c.taskId}|${c.billable}|${c.nonBillable}|${c.billableDescription}|${c.nonBillableDescription}`;
  const onDay = (cells: Cell[], date: string) =>
    cells
      .filter((c) => c.date === date && !isEmptyCell(c))
      .map(key)
      .sort()
      .join(';');
  return days
    .filter((date) => onDay(mine, date) !== onDay(theirs, date))
    .map((date) => {
      const m = dayTotal(mine, date);
      const t = dayTotal(theirs, date);
      return { date, mine: m, theirs: t, detailsDiffer: m === t };
    });
}
