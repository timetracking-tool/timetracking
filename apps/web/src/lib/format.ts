import { isoWeekNumber, parseIso, weekEndOf } from '@timetrax/shared';

const dayFmt = new Intl.DateTimeFormat(undefined, { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
const dayLongFmt = new Intl.DateTimeFormat(undefined, { weekday: 'long', day: 'numeric', month: 'short', timeZone: 'UTC' });
const shortFmt = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', timeZone: 'UTC' });
const weekdayFmt = new Intl.DateTimeFormat(undefined, { weekday: 'short', timeZone: 'UTC' });
const stampFmt = new Intl.DateTimeFormat(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const timeFmt = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' });

/** "Wed 9 Dec" */
export const fmtDay = (iso: string) => dayFmt.format(parseIso(iso));
/** "Wednesday 9 Dec" */
export const fmtDayLong = (iso: string) => dayLongFmt.format(parseIso(iso));
/** "9 Dec" */
export const fmtShort = (iso: string) => shortFmt.format(parseIso(iso));
/** "Wed" */
export const fmtWeekday = (iso: string) => weekdayFmt.format(parseIso(iso));
/** Day of month: "9" */
export const fmtDom = (iso: string) => String(parseIso(iso).getUTCDate());
/** "Mon 14 Dec, 09:12" from a full timestamp */
export const fmtStamp = (ts: string) => stampFmt.format(new Date(ts));
export const fmtTime = (d: Date) => timeFmt.format(d);

// Day-month-year in every locale, so ranges never read as "14–Dec 20".
const fullDateFmt = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

/** "7 Dec 2026 – 13 Dec 2026" */
export const fmtRange = (weekStart: string): string =>
  `${fullDateFmt.format(parseIso(weekStart))} – ${fullDateFmt.format(parseIso(weekEndOf(weekStart)))}`;

/** "Week 50 · 7 Dec 2026 – 13 Dec 2026" */
export const fmtWeek = (weekStart: string) => `Week ${isoWeekNumber(weekStart)} · ${fmtRange(weekStart)}`;

/** Hours as "7.5" or "7:30" per preference. */
export function fmtHours(hours: number, format: 'decimal' | 'hm' = 'decimal'): string {
  if (format === 'hm') {
    const total = Math.round(hours * 60);
    return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
  }
  return Number.isInteger(hours) ? hours.toFixed(1) : String(Math.round(hours * 100) / 100);
}

export function fmtMoney(amount: number, currency: string): string {
  return `${currency} ${new Intl.NumberFormat(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(amount)}`;
}

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
