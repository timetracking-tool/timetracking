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

/** Receipt files: PDF, JPEG, PNG and iPhone HEIC/HEIF. */
export const RECEIPT_TYPES = ['application/pdf', 'image/jpeg', 'image/png', 'image/heic', 'image/heif'] as const;
export const RECEIPT_EXTENSIONS = ['.pdf', '.jpg', '.jpeg', '.png', '.heic', '.heif'] as const;
export const RECEIPT_MAX_MB = 10;
export const RECEIPT_MAX_FILES = 20;

export const expenseReceipt = z.object({
  id: z.number(),
  fileName: z.string(),
  contentType: z.string(),
  size: z.number(),
  uploadedAt: z.string().nullable(),
  /** An image preview is available (JPEG, PNG, HEIC). */
  previewable: z.boolean(),
});
export type ExpenseReceipt = z.infer<typeof expenseReceipt>;

export const readReceiptsRequest = z.object({
  receiptIds: z.array(z.number().int()).min(1, 'Select at least one receipt.').max(RECEIPT_MAX_FILES),
  /** The editor's current lines, saved or not, checked for duplicates instead of the saved ones. */
  lines: z.array(expenseLineInput).max(500).optional(),
});
export type ReadReceiptsRequest = z.infer<typeof readReceiptsRequest>;

/** A line proposed from a receipt. Never saved until the person adds it to the report. */
export const receiptSuggestion = z.object({
  receiptId: z.number(),
  fileName: z.string(),
  /** In the report's week, or null when missing or outside it (see receiptDate). */
  date: isoDate.nullable(),
  receiptDate: z.string().nullable(),
  categoryId: z.number().nullable(),
  paidBy,
  amount: z.number(),
  currency: z.string().nullable(),
  description: z.string(),
  confidence: z.enum(['high', 'medium', 'low']),
  /** Why this looks like an expense already entered; null when it doesn't. */
  duplicate: z.string().nullable(),
  warnings: z.array(z.string()),
});
export type ReceiptSuggestion = z.infer<typeof receiptSuggestion>;

export const readReceiptsResult = z.object({
  suggestions: z.array(receiptSuggestion),
  skipped: z.array(z.object({ receiptId: z.number(), fileName: z.string(), reason: z.string() })),
});
export type ReadReceiptsResult = z.infer<typeof readReceiptsResult>;

export const expenseAction = z.enum(['save', 'submit', 'delete', 'recall']);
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
  receipts: z.array(expenseReceipt),
  /** Receipts can be added or removed (Draft / Rejected). */
  canEditReceipts: z.boolean(),
  /** The receipt reader (AI) is switched on for this server. */
  receiptReader: z.boolean(),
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
