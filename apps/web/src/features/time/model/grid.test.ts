import { describe, expect, it } from 'vitest';
import type { Cell, ProjectWeek, WeekView } from '@timetrax/shared';
import { weekDays } from '@timetrax/shared';
import {
  copyInto,
  dayDifferences,
  dayTotals,
  getCell,
  overLimitDays,
  reviewFindings,
  setCell,
  typedHoursPatch,
  weekTotals,
} from './grid';

const cell = (taskId: number, date: string, billable: number, nonBillable = 0, desc = ''): Cell => ({
  taskId,
  date,
  billable,
  nonBillable,
  billableDescription: desc,
  nonBillableDescription: '',
});

const project = (id: number, cells: Cell[], overrides: Partial<ProjectWeek> = {}): ProjectWeek => ({
  projectId: id,
  projectName: `Project ${id}`,
  customerName: 'Acme Water',
  timesheetId: 1,
  version: 'v1',
  status: { status: 'draft', code: 10, paid: false, step: null, steps: 1, nextApprover: null },
  dueDate: '2026-12-13',
  rejectComments: null,
  route: [{ id: 'apprA', name: 'Joe Bloggs' }],
  tasks: [
    { taskId: 1, name: 'Build', description: null, isLeave: false },
    { taskId: 2, name: 'Holiday', description: null, isLeave: true },
  ],
  cells,
  allowsExpenses: false,
  expenseReportId: null,
  expenseStatus: 'notStarted',
  expense: null,
  requiresStatusReport: false,
  statusReportDone: false,
  assignmentEnds: null,
  lastWeekHours: 0,
  allowedActions: ['save', 'submit'],
  ...overrides,
});

const days = weekDays('2026-12-07');
const view = (projects: ProjectWeek[]): WeekView => ({
  weekStart: '2026-12-07',
  weekEnd: '2026-12-13',
  weekNumber: 50,
  days,
  expectedHours: 40,
  projects,
});

describe('setCell', () => {
  it('adds, updates and drops empty cells', () => {
    let cells = setCell([], 1, '2026-12-07', { billable: 4 });
    expect(getCell(cells, 1, '2026-12-07').billable).toBe(4);
    cells = setCell(cells, 1, '2026-12-07', { billableDescription: 'Sync job' });
    expect(cells).toHaveLength(1);
    cells = setCell(cells, 1, '2026-12-07', { billable: 0, billableDescription: '' });
    expect(cells).toHaveLength(0);
  });

  it('copies a whole cell into another day without moving it (Ctrl+D)', () => {
    const cells = [cell(1, '2026-12-07', 6, 1, 'Build')];
    const next = setCell(cells, 1, '2026-12-08', getCell(cells, 1, '2026-12-07'));
    expect(next).toHaveLength(2);
    expect(getCell(next, 1, '2026-12-08')).toMatchObject({ date: '2026-12-08', billable: 6, nonBillable: 1, billableDescription: 'Build' });
    expect(getCell(next, 1, '2026-12-07').billable).toBe(6);
  });

  it('stores typed leave hours as non-billable', () => {
    expect(typedHoursPatch(8, true)).toEqual({ billable: 0, nonBillable: 8 });
    expect(typedHoursPatch(8, false)).toEqual({ billable: 8 });
  });
});

describe('totals', () => {
  it('derives day and week totals across projects', () => {
    const a = project(1, [cell(1, '2026-12-07', 6, 2)]);
    const b = project(2, [cell(1, '2026-12-07', 2), cell(1, '2026-12-08', 8)]);
    expect(dayTotals([a, b], days)['2026-12-07']).toBe(10);
    expect(weekTotals([a, b])).toEqual({ billable: 16, nonBillable: 2, total: 18 });
  });

  it('flags days over 24 h across every project', () => {
    const a = project(1, [cell(1, '2026-12-09', 20)]);
    const b = project(2, [cell(1, '2026-12-09', 6)]);
    expect(overLimitDays([a, b], days)).toEqual(['2026-12-09']);
  });
});

describe('reviewFindings', () => {
  it('blocks a project without hours or approver and warns about missing descriptions', () => {
    const empty = project(1, [], { route: [] });
    const filled = project(2, [cell(1, '2026-12-07', 8)]);
    const findings = reviewFindings(view([empty, filled]), [empty, filled]);
    const errors = findings.filter((f) => f.kind === 'error').map((f) => f.text);
    expect(errors).toContain('Project 1 has no hours.');
    expect(errors).toContain('Project 1 has no approver assigned.');
    expect(findings.some((f) => f.kind === 'advisory' && f.text.includes('has no description'))).toBe(true);
    expect(findings.some((f) => f.text.includes('under 40 h'))).toBe(true);
  });
});

describe('copyInto', () => {
  it('copies into empty cells only', () => {
    const target = [cell(1, '2026-12-14', 3)];
    const source = [cell(1, '2026-12-07', 8, 0, 'A'), cell(1, '2026-12-08', 6, 0, 'B')];
    const result = copyInto(target, source, (d) => d.replace('-07', '-14').replace('-08', '-15'));
    expect(getCell(result, 1, '2026-12-14').billable).toBe(3);
    expect(getCell(result, 1, '2026-12-15')).toMatchObject({ billable: 6, billableDescription: 'B' });
  });
});

describe('dayDifferences', () => {
  const days = ['2026-12-07', '2026-12-08', '2026-12-09'];

  it('lists only the days that differ, with both totals', () => {
    const mine = [cell(1, '2026-12-07', 8), cell(1, '2026-12-08', 4)];
    const theirs = [cell(1, '2026-12-07', 8), cell(1, '2026-12-08', 6), cell(1, '2026-12-09', 2)];
    expect(dayDifferences(mine, theirs, days)).toEqual([
      { date: '2026-12-08', mine: 4, theirs: 6, detailsDiffer: false },
      { date: '2026-12-09', mine: 0, theirs: 2, detailsDiffer: false },
    ]);
  });

  it('flags same hours with a different description, and ignores empty cells and order', () => {
    expect(dayDifferences([cell(1, '2026-12-07', 8, 0, 'Design')], [cell(1, '2026-12-07', 8, 0, 'Review')], days)).toEqual([
      { date: '2026-12-07', mine: 8, theirs: 8, detailsDiffer: true },
    ]);
    const a = [cell(1, '2026-12-07', 2), cell(2, '2026-12-07', 0, 3)];
    expect(dayDifferences([...a].reverse(), [...a, cell(1, '2026-12-08', 0)], days)).toEqual([]);
  });
});
