import { isoWeekNumber, parseIso, weekEndOf } from '@timetrax/shared';

// One date style everywhere, US order ("Dec 14, 2026"), whatever the browser locale.
const LOCALE = 'en-US';
const dayFmt = new Intl.DateTimeFormat(LOCALE, { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' });
const dayLongFmt = new Intl.DateTimeFormat(LOCALE, { weekday: 'long', month: 'short', day: 'numeric', timeZone: 'UTC' });
const fullDateFmt = new Intl.DateTimeFormat(LOCALE, { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
const monthDayFmt = new Intl.DateTimeFormat(LOCALE, { month: 'short', day: 'numeric', timeZone: 'UTC' });
const weekdayFmt = new Intl.DateTimeFormat(LOCALE, { weekday: 'short', timeZone: 'UTC' });
const timeFmt = new Intl.DateTimeFormat(LOCALE, { hour: 'numeric', minute: '2-digit' });

/** "Wed, Dec 9": a day inside a week that's already shown */
export const fmtDay = (iso: string) => dayFmt.format(parseIso(iso));
/** "Wednesday, Dec 9" */
export const fmtDayLong = (iso: string) => dayLongFmt.format(parseIso(iso));
/** "Dec 9, 2026" */
export const fmtDate = (iso: string) => fullDateFmt.format(parseIso(iso));
/** "Wed" */
export const fmtWeekday = (iso: string) => weekdayFmt.format(parseIso(iso));
/** Day of month: "9" */
export const fmtDom = (iso: string) => String(parseIso(iso).getUTCDate());
/** "Dec 14, 2026, 4:00 AM" from a full timestamp, in local time */
export const fmtStamp = (ts: string) => {
  const d = new Date(ts);
  return `${fullDateFmt.format(new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())))}, ${timeFmt.format(d)}`;
};
export const fmtTime = (d: Date) => timeFmt.format(d);

/**
 * "Dec 7 – Dec 13, 2026"; "Dec 28, 2026 – Jan 3, 2027" across a new year.
 * Both ends keep their month, so a range never reads as "7–Dec 13".
 */
export const fmtRange = (weekStart: string): string => {
  const start = parseIso(weekStart);
  const end = parseIso(weekEndOf(weekStart));
  return start.getUTCFullYear() === end.getUTCFullYear()
    ? `${monthDayFmt.format(start)} – ${fullDateFmt.format(end)}`
    : `${fullDateFmt.format(start)} – ${fullDateFmt.format(end)}`;
};

/** "Week 50 · Dec 7 – Dec 13, 2026" */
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
  return `${currency} ${new Intl.NumberFormat(LOCALE, { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(amount)}`;
}

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
