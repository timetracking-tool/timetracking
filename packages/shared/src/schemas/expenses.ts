import { z } from 'zod';
import { isoDate, personRef, statusInfo } from './common';
import { timelineStep } from './time';

const money = z
  .number({ invalid_type_error: 'Enter an amount.' })
  .positive('Amount must be more than 0.')
  .refine((v) => Math.abs(v * 100 - Math.round(v * 100)) < 1e-6, 'Use at most 2 decimals.');

export const paidBy = z.enum(['self', 'company']);
export type PaidBy = z.infer<typeof paidBy>;

export const expenseLineInput = z.object({
  date: isoDate,
  categoryId: z.number({ invalid_type_error: 'Choose a category.' }).int(),
  paidBy,
  amount: money,
  description: z.string().max(2000, 'Keep the description to 2000 characters.'),
});
export type ExpenseLineInput = z.infer<typeof expenseLineInput>;

export const expenseLine = expenseLineInput.extend({ categoryName: z.string() });
export type ExpenseLine = z.infer<typeof expenseLine>;

export const expenseAction = z.enum(['save', 'submit', 'delete']);
export type ExpenseAction = z.infer<typeof expenseAction>;

export const expenseReport = z.object({
  id: z.number(),
  projectId: z.number(),
  projectName: z.string(),
  customerName: z.string(),
  weekStart: isoDate,
  weekEnd: isoDate,
  description: z.string(),
  currency: z.string(),
  /** Assignment's expense currency (res_ExpenseCurr). */
  expenseCurrency: z.string(),
  conversionRate: z.number().nullable(),
  total: z.number(),
  convertedTotal: z.number(),
  reimbursable: z.number(),
  status: statusInfo,
  rejectComments: z.string().nullable(),
  externalLink: z.string().nullable(),
  lines: z.array(expenseLine),
  route: z.array(personRef),
  timeline: z.array(timelineStep),
  allowedActions: z.array(expenseAction),
});
export type ExpenseReport = z.infer<typeof expenseReport>;

export const expenseReportSummary = z.object({
  id: z.number(),
  projectId: z.number(),
  projectName: z.string(),
  customerName: z.string(),
  weekStart: isoDate,
  weekEnd: isoDate,
  description: z.string(),
  currency: z.string(),
  total: z.number(),
  expenseCurrency: z.string(),
  convertedTotal: z.number(),
  lineCount: z.number(),
  status: statusInfo,
  rejectComments: z.string().nullable(),
  neverSubmitted: z.boolean(),
});
export type ExpenseReportSummary = z.infer<typeof expenseReportSummary>;

export const createExpenseReport = z.object({
  projectId: z.number().int(),
  weekStart: isoDate,
  description: z.string().trim().min(1, 'Add a short description.').max(100),
  currency: z.string().min(1, 'Choose a currency.'),
});
export type CreateExpenseReport = z.infer<typeof createExpenseReport>;

export const saveExpenseReport = z.object({
  description: z.string().trim().min(1, 'Add a short description.').max(100),
  currency: z.string().min(1, 'Choose a currency.'),
  conversionRate: z.number().positive('The rate must be more than 0.').nullable(),
  lines: z.array(expenseLineInput),
});
export type SaveExpenseReport = z.infer<typeof saveExpenseReport>;
