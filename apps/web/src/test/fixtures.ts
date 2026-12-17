import type { Cell, HomeProject, HomeView, ProjectWeek, WeekView } from '@timetrax/shared';
import { weekDays } from '@timetrax/shared';

export const WEEK = '2026-12-07';

export const cell = (taskId: number, date: string, billable: number, nonBillable = 0, desc = ''): Cell => ({
  taskId,
  date,
  billable,
  nonBillable,
  billableDescription: desc,
  nonBillableDescription: '',
});

export const projectWeek = (id: number, cells: Cell[] = [], overrides: Partial<ProjectWeek> = {}): ProjectWeek => ({
  projectId: id,
  projectName: `Project ${id}`,
  customerName: 'Acme Water',
  timesheetId: 1,
  version: 'v1',
  status: { status: 'draft', code: 10, paid: false, step: null, steps: 1, nextApprover: null },
  dueDate: '2026-12-13',
  rejectComments: null,
  route: [{ id: 'jbloggs', name: 'Joe Bloggs' }],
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

export const weekView = (projects: ProjectWeek[]): WeekView => ({
  weekStart: WEEK,
  weekEnd: '2026-12-13',
  weekNumber: 50,
  days: weekDays(WEEK),
  expectedHours: 40,
  projects,
});

export const homeProject = (id: number, overrides: Partial<HomeProject> = {}): HomeProject => ({
  projectId: id,
  projectName: `Project ${id}`,
  customerName: 'Acme Water',
  timeStatus: 'notStarted',
  hours: 0,
  expenseStatus: null,
  expenseReportId: null,
  statusReport: null,
  ...overrides,
});

export const homeView = (overrides: Partial<HomeView> = {}): HomeView => ({
  weekStart: WEEK,
  weekEnd: '2026-12-13',
  weekNumber: 50,
  dueDate: '2026-12-13',
  expectedHours: 40,
  totalHours: 0,
  days: weekDays(WEEK).map((date) => ({ date, hours: 0 })),
  projects: [],
  attention: [],
  ...overrides,
});
