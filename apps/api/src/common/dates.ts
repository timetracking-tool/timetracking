import { parseIso, toIso } from '@timetrax/shared';

/** DB datetime (UTC midnight for dates) ↔ ISO date string. */
export const fromIso = (iso: string): Date => parseIso(iso);
export const isoOf = (date: Date): string => toIso(date);
export const isoOrNull = (date: Date | null | undefined): string | null =>
  date && date.getTime() > 0 ? toIso(date) : null;
/** Timestamps go out as full ISO strings. 1900-01-01 sentinels (DEFAULT '') become null. */
export const timestampOrNull = (date: Date | null | undefined): string | null =>
  date && date.getUTCFullYear() > 1900 ? date.toISOString() : null;

export const round2 = (v: number): number => Math.round(v * 100) / 100;
