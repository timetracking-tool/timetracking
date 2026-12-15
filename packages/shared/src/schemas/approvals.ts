import { z } from 'zod';
import { isoDate, personRef, statusInfo } from './common';
import { cell, taskRow, timelineStep, weekExpense } from './time';
import { expenseLine, expenseReceipt } from './expenses';

export const docType = z.enum(['timesheet', 'expense']);
export type DocType = z.infer<typeof docType>;

export const approvalTab = z.enum(['pending', 'approved', 'rejected']);
export type ApprovalTab = z.infer<typeof approvalTab>;

export const approvalItem = z.object({
  docType,
  id: z.number(),
  resource: personRef,
  projectId: z.number(),
  projectName: z.string(),
  customerName: z.string(),
  weekStart: isoDate,
  weekEnd: isoDate,
  /** Hours for timesheets, amount for expenses. */
  quantity: z.number(),
  currency: z.string().nullable(),
  status: statusInfo,
  waitingSince: z.string().nullable(),
  waitingDays: z.number(),
  /** Advisory flags on the document (weekend hours, long days, duplicates …). */
  advisories: z.number(),
});
export type ApprovalItem = z.infer<typeof approvalItem>;

export const timesheetReview = z.object({
  item: approvalItem,
  days: z.array(isoDate),
  tasks: z.array(taskRow),
  cells: z.array(cell),
  route: z.array(personRef),
  timeline: z.array(timelineStep),
  flags: z.array(z.string()),
  otherProjects: z.array(z.object({ projectName: z.string(), hours: z.number(), status: statusInfo })),
  lastWeeks: z.array(z.object({ weekStart: isoDate, hours: z.number() })),
  /** The same person's expense report for this project and week. */
  expense: weekExpense.nullable(),
  /** The reviewer is on that report's route, so it can be opened from here. */
  expenseOpenable: z.boolean(),
  canDecide: z.boolean(),
});
export type TimesheetReview = z.infer<typeof timesheetReview>;

export const expenseReview = z.object({
  item: approvalItem,
  description: z.string(),
  conversionRate: z.number().nullable(),
  convertedAmount: z.number().nullable(),
  lines: z.array(expenseLine),
  receipts: z.array(expenseReceipt),
  route: z.array(personRef),
  timeline: z.array(timelineStep),
  flags: z.array(z.string()),
  canDecide: z.boolean(),
});
export type ExpenseReview = z.infer<typeof expenseReview>;

export const rejectRequest = z.object({
  reason: z
    .string()
    .trim()
    .min(1, 'Say why, so the person knows what to fix.')
    .max(1000, 'Keep the reason to 1000 characters.'),
});
export type RejectRequest = z.infer<typeof rejectRequest>;

export const decisionResult = z.object({ status: statusInfo, message: z.string() });
export type DecisionResult = z.infer<typeof decisionResult>;

export const BULK_APPROVE_MAX = 100;

/** NF-24: timesheets only (F9 default); each must still be mine and have no advisories. */
export const bulkApproveRequest = z.object({
  timesheetIds: z
    .array(z.number().int())
    .min(1, 'Select at least one timesheet.')
    .max(BULK_APPROVE_MAX, `Approve at most ${BULK_APPROVE_MAX} at a time.`),
});
export type BulkApproveRequest = z.infer<typeof bulkApproveRequest>;

export const bulkApproveResult = z.object({
  approved: z.array(z.object({ id: z.number(), message: z.string() })),
  skipped: z.array(z.object({ id: z.number(), reason: z.string() })),
});
export type BulkApproveResult = z.infer<typeof bulkApproveResult>;
