import { z } from 'zod';

/** ISO calendar date, e.g. 2026-12-07. Used in URLs and the API. */
export const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use a date like 2026-12-07.');
export type IsoDate = z.infer<typeof isoDate>;

/**
 * Workflow codes stored in tsh_Status / exh_Status.
 * 15 and 30–60 are inferred from the legacy app (no ASP source).
 */
export const StatusCode = {
  New: 10,
  Rejected: 15,
  Submitted: 20,
  Approved: 90,
} as const;

/** UI status keys; "notStarted" means no header row exists. */
export const docStatus = z.enum([
  'notStarted',
  'draft',
  'submitted',
  'inApproval',
  'approved',
  'rejected',
]);
export type DocStatus = z.infer<typeof docStatus>;

export function statusFromCode(code: number | null | undefined): DocStatus {
  if (code == null) return 'notStarted';
  if (code === StatusCode.New) return 'draft';
  if (code === StatusCode.Rejected) return 'rejected';
  if (code === StatusCode.Submitted) return 'submitted';
  if (code > StatusCode.Submitted && code < StatusCode.Approved) return 'inApproval';
  if (code === StatusCode.Approved) return 'approved';
  return 'draft';
}

/** Approval level waiting for a decision: 20 → 1, 30 → 2 … 60 → 5. */
export function approvalLevel(code: number): number {
  return Math.max(1, Math.floor((code - 10) / 10));
}

export function isEditableStatus(status: DocStatus): boolean {
  return status === 'notStarted' || status === 'draft' || status === 'rejected';
}

export const statusInfo = z.object({
  status: docStatus,
  code: z.number().nullable(),
  paid: z.boolean(),
  /** Approval step waiting now (1-based), when in approval. */
  step: z.number().nullable(),
  steps: z.number(),
  nextApprover: z.string().nullable(),
});
export type StatusInfo = z.infer<typeof statusInfo>;

export const personRef = z.object({ id: z.string(), name: z.string() });
export type PersonRef = z.infer<typeof personRef>;

/** Hours: 0–24, at most 2 decimals (numeric(18,2)). */
export const hours = z
  .number({ invalid_type_error: 'Enter hours as a number.' })
  .min(0, 'Hours can’t be negative.')
  .max(24, 'A day can have at most 24 h.')
  .refine((v) => Math.abs(v * 100 - Math.round(v * 100)) < 1e-6, 'Use at most 2 decimals.');

export const MAX_DAY_HOURS = 24;
export const EXPECTED_WEEK_HOURS = 40;
export const DESCRIPTION_MAX = 500;
