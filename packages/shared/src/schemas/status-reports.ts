import { z } from 'zod';
import { isoDate } from './common';

const text = z.string().max(5000, 'Keep each section to 5000 characters.');

export const statusReportBody = z.object({
  workCompleted: text,
  workPlanned: text,
  issues: text,
  notes: text,
});
export type StatusReportBody = z.infer<typeof statusReportBody>;

export const statusReport = statusReportBody.extend({
  projectId: z.number(),
  projectName: z.string(),
  customerName: z.string(),
  weekStart: isoDate,
  weekEnd: isoDate,
  exists: z.boolean(),
  lastWeek: statusReportBody.nullable(),
});
export type StatusReport = z.infer<typeof statusReport>;

export const statusReportListItem = z.object({
  projectId: z.number(),
  projectName: z.string(),
  customerName: z.string(),
  weekStart: isoDate,
  weekEnd: isoDate,
  state: z.enum(['done', 'missing', 'due']),
});
export type StatusReportListItem = z.infer<typeof statusReportListItem>;
