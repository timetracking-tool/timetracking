import { z } from 'zod';
import { docStatus, isoDate } from './common';

export const attentionItem = z.object({
  kind: z.enum(['rejected', 'overdue', 'approvals', 'statusReport']),
  text: z.string(),
  /** In-app link, e.g. /time/2026-12-07 */
  link: z.string(),
});
export type AttentionItem = z.infer<typeof attentionItem>;

export const homeProject = z.object({
  projectId: z.number(),
  projectName: z.string(),
  customerName: z.string(),
  timeStatus: docStatus,
  hours: z.number(),
  expenseStatus: docStatus.nullable(),
  expenseReportId: z.number().nullable(),
  statusReport: z.enum(['done', 'due']).nullable(),
});
export type HomeProject = z.infer<typeof homeProject>;

export const homeView = z.object({
  weekStart: isoDate,
  weekEnd: isoDate,
  weekNumber: z.number(),
  dueDate: isoDate,
  expectedHours: z.number(),
  totalHours: z.number(),
  days: z.array(z.object({ date: isoDate, hours: z.number() })),
  projects: z.array(homeProject),
  attention: z.array(attentionItem),
});
export type HomeView = z.infer<typeof homeView>;
