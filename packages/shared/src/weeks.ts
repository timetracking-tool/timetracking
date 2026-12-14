/**
 * Week maths on ISO date strings, done in UTC so time zones never shift a day.
 * Weeks run Monday to Sunday (default for F1 until per-project weeks are decided).
 */

const DAY_MS = 86_400_000;

export function parseIso(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y!, m! - 1, d!));
}

export function toIso(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function addDays(iso: string, days: number): string {
  return toIso(new Date(parseIso(iso).getTime() + days * DAY_MS));
}

export function todayIso(now: Date = new Date()): string {
  return toIso(new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())));
}

export function weekStartOf(iso: string): string {
  const dow = parseIso(iso).getUTCDay(); // 0 = Sunday
  return addDays(iso, dow === 0 ? -6 : 1 - dow);
}

export function weekEndOf(weekStart: string): string {
  return addDays(weekStart, 6);
}

export function weekDays(weekStart: string): string[] {
  return Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
}

/** ISO-8601 week number. */
export function isoWeekNumber(iso: string): number {
  const date = parseIso(iso);
  const dow = date.getUTCDay() || 7;
  date.setUTCDate(date.getUTCDate() + 4 - dow);
  const yearStart = Date.UTC(date.getUTCFullYear(), 0, 1);
  return Math.ceil(((date.getTime() - yearStart) / DAY_MS + 1) / 7);
}

export function daysBetween(fromIso: string, toIso_: string): number {
  return Math.round((parseIso(toIso_).getTime() - parseIso(fromIso).getTime()) / DAY_MS);
}

export function isWeekend(iso: string): boolean {
  const dow = parseIso(iso).getUTCDay();
  return dow === 0 || dow === 6;
}

export function isValidWeekStart(iso: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(iso) && !Number.isNaN(parseIso(iso).getTime()) && weekStartOf(iso) === iso;
}
