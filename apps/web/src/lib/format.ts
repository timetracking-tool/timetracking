import { isoWeekNumber, parseIso, weekEndOf } from '@timetrax/shared';

// One date style everywhere: day before month ("20 Dec 2026"), whatever the browser locale.
const LOCALE = 'en-GB';
const dayFmt = new Intl.DateTimeFormat(LOCALE, { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
const dayLongFmt = new Intl.DateTimeFormat(LOCALE, { weekday: 'long', day: 'numeric', month: 'short', timeZone: 'UTC' });
const fullDateFmt = new Intl.DateTimeFormat(LOCALE, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const weekdayFmt = new Intl.DateTimeFormat(LOCALE, { weekday: 'short', timeZone: 'UTC' });
const timeFmt = new Intl.DateTimeFormat(LOCALE, { hour: '2-digit', minute: '2-digit' });

/** "Wed 9 Dec": a day inside a week that's already shown */
export const fmtDay = (iso: string) => dayFmt.format(parseIso(iso));
/** "Wednesday 9 Dec" */
export const fmtDayLong = (iso: string) => dayLongFmt.format(parseIso(iso));
/** "9 Dec 2026" */
export const fmtDate = (iso: string) => fullDateFmt.format(parseIso(iso));
/** "Wed" */
export const fmtWeekday = (iso: string) => weekdayFmt.format(parseIso(iso));
/** Day of month: "9" */
export const fmtDom = (iso: string) => String(parseIso(iso).getUTCDate());
/** "14 Dec 2026, 09:12" from a full timestamp, in local time */
export const fmtStamp = (ts: string) => {
  const d = new Date(ts);
  return `${fullDateFmt.format(new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())))}, ${timeFmt.format(d)}`;
};
export const fmtTime = (d: Date) => timeFmt.format(d);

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
