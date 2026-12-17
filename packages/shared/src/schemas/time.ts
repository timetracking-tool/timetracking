import { z } from 'zod';
import { DESCRIPTION_MAX, docStatus, hours, isoDate, personRef, statusInfo } from './common';

const description = z.string().max(DESCRIPTION_MAX, `Keep descriptions to ${DESCRIPTION_MAX} characters.`);

/** One task on one day: TimesheetHrsDescription rows of type B and N. */
export const cell = z.object({
  taskId: z.number().int(),
  date: isoDate,
  billable: hours,
  nonBillable: hours,
  billableDescription: description,
  nonBillableDescription: description,
});
export type Cell = z.infer<typeof cell>;

export const taskRow = z.object({
  taskId: z.number().int(),
  name: z.string(),
  description: z.string().nullable(),
  /** Holiday and Vacation rows: hours are stored as non-billable. */
  isLeave: z.boolean(),
});
export type TaskRow = z.infer<typeof taskRow>;

/** recall: submitted and nobody has acted yet (status 20, NF-11). */
export const timesheetAction = z.enum(['save', 'submit', 'recall']);
export type TimesheetAction = z.infer<typeof timesheetAction>;

/** The project's expense report for the week, summarised beside its hours. */
export const weekExpense = z.object({
  id: z.number(),
  status: statusInfo,
  currency: z.string(),
  total: z.number(),
  /** Paid by the person (exh_Remiburse = Self). */
  reimbursable: z.number(),
  lineCount: z.number(),
});
export type WeekExpense = z.infer<typeof weekExpense>;

export const projectWeek = z.object({
  projectId: z.number().int(),
  projectName: z.string(),
  customerName: z.string(),
  timesheetId: z.number().nullable(),
  /** Changes whenever the status or the hours change, here or in classic Timetrax. Saves send it back as baseVersion. */
  version: z.string(),
  status: statusInfo,
  dueDate: isoDate,
  rejectComments: z.string().nullable(),
  route: z.array(personRef),
  tasks: z.array(taskRow),
  cells: z.array(cell),
  allowsExpenses: z.boolean(),
  expenseReportId: z.number().nullable(),
  expenseStatus: docStatus,
  expense: weekExpense.nullable(),
  requiresStatusReport: z.boolean(),
  statusReportDone: z.boolean(),
  assignmentEnds: isoDate.nullable(),
  lastWeekHours: z.number(),
  allowedActions: z.array(timesheetAction),
});
export type ProjectWeek = z.infer<typeof projectWeek>;

export const weekView = z.object({
  weekStart: isoDate,
  weekEnd: isoDate,
  weekNumber: z.number(),
  days: z.array(isoDate),
  expectedHours: z.number(),
  projects: z.array(projectWeek),
});
export type WeekView = z.infer<typeof weekView>;

export const saveWeekRequest = z.object({
  timesheets: z
    .array(
      z.object({
        projectId: z.number().int(),
        /** The version the edits started from; a different current version is a conflict (409). */
        baseVersion: z.string(),
        /** Every cell of the project for the week; missing cells are cleared. */
        cells: z.array(cell),
      }),
    )
    .min(1),
});
export type SaveWeekRequest = z.infer<typeof saveWeekRequest>;

/** In a 409 from a save: changed = edited elsewhere since baseVersion; locked = no longer a draft. Nothing was saved. */
export const saveConflict = z.object({
  projectId: z.number().int(),
  reason: z.enum(['changed', 'locked']),
});
export type SaveConflict = z.infer<typeof saveConflict>;

export const submitRequest = z.object({
  weekStart: isoDate,
  projectIds: z.array(z.number().int()).min(1, 'Choose at least one project to submit.'),
});
export type SubmitRequest = z.infer<typeof submitRequest>;

export const submitResult = z.object({
  submitted: z.array(z.object({ projectId: z.number(), projectName: z.string(), sentTo: z.string() })),
});
export type SubmitResult = z.infer<typeof submitResult>;

export const timesheetFilter = z.enum(['open', 'rejected', 'approved', 'all']);
export type TimesheetFilter = z.infer<typeof timesheetFilter>;

export const timesheetListItem = z.object({
  timesheetId: z.number(),
  projectId: z.number(),
  projectName: z.string(),
  customerName: z.string(),
  weekStart: isoDate,
  weekEnd: isoDate,
  totalHours: z.number(),
  billableHours: z.number(),
  status: statusInfo,
  rejectComments: z.string().nullable(),
  submittedDate: z.string().nullable(),
  dueDate: isoDate,
});
export type TimesheetListItem = z.infer<typeof timesheetListItem>;

export const timelineStep = z.object({
  label: z.string(),
  who: z.string().nullable(),
  at: z.string().nullable(),
  state: z.enum(['done', 'current', 'todo', 'rejected']),
});
export type TimelineStep = z.infer<typeof timelineStep>;

export const timesheetDetail = z.object({
  week: z.object({ weekStart: isoDate, weekEnd: isoDate, weekNumber: z.number(), days: z.array(isoDate) }),
  project: projectWeek,
  submittedDate: z.string().nullable(),
  paidDate: z.string().nullable(),
  timeline: z.array(timelineStep),
});
export type TimesheetDetail = z.infer<typeof timesheetDetail>;
