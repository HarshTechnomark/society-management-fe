/**
 * FE-C date and time helpers for the roster, attendance and leave tabs. Society dates are India time
 * (`lib/indiaDate`); instants arrive as ISO UTC and are shown in India time.
 */
import { addDaysIST, monthIST, todayIST } from '@/lib/indiaDate';

export { addDaysIST, monthIST, todayIST };

const DAY = 86_400_000;
const utc = (ymd: string) => {
  const [y, m, d] = ymd.slice(0, 10).split('-').map(Number);
  return Date.UTC(y!, m! - 1, d!);
};

/** Weekday of a `YYYY-MM-DD` day, 0 = Sunday. */
export const weekdayOf = (ymd: string) => new Date(utc(ymd)).getUTCDay();
/** The Monday on or before the day (the roster week runs Monday to Sunday). */
export const weekStartOf = (ymd: string) => addDaysIST(ymd, -((weekdayOf(ymd) + 6) % 7));
export const weekDays = (start: string) => Array.from({ length: 7 }, (_, i) => addDaysIST(start, i));
/** Whole days from `a` to `b` (b − a). */
export const daysBetween = (a: string, b: string) => Math.round((utc(b) - utc(a)) / DAY);

const DAY_FMT = new Intl.DateTimeFormat('en-IN', {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  timeZone: 'UTC',
});
const DATE_FMT = new Intl.DateTimeFormat('en-IN', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});
const MONTH_FMT = new Intl.DateTimeFormat('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' });
/** "Mon, 2 Nov". */
export const dayLabel = (ymd: string) => DAY_FMT.format(new Date(utc(ymd)));
/** "2 Nov 2026". */
export const dateLabel = (ymd: string | null | undefined) =>
  ymd ? DATE_FMT.format(new Date(utc(ymd))) : '-';
/** "October 2026". */
export const monthLabel = (ym: string) => MONTH_FMT.format(new Date(utc(`${ym}-01`)));

const TIME_FMT = new Intl.DateTimeFormat('en-GB', {
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
  timeZone: 'Asia/Kolkata',
});
/** "09:25" in India time; "-" for null. */
export const timeIST = (iso: string | null | undefined) => (iso ? TIME_FMT.format(new Date(iso)) : '-');

/** ISO instant → `YYYY-MM-DDTHH:mm` in India time (a `datetime-local` value). */
export function isoToLocalIST(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${todayIST(d)}T${TIME_FMT.format(d)}`;
}
/** `YYYY-MM-DDTHH:mm` typed in India time → ISO UTC; null when not a valid value. */
export function localISTToIso(v: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(v)) return null;
  const d = new Date(`${v}:00+05:30`);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/** "HH:mm" → minutes of the day. */
export const minutesOfDay = (t: string) => {
  const [h, m] = t.split(':').map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
};
/** Shift length in minutes; an end at or before the start ends the next day (BR-20-38). */
export const shiftMinutes = (start: string, end: string) => {
  const d = minutesOfDay(end) - minutesOfDay(start);
  return d > 0 ? d : d + 1440;
};
/** True when the shift runs past midnight. */
export const overnight = (start: string, end: string) => minutesOfDay(end) <= minutesOfDay(start);
export const timeOk = (t: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(t);
export const ymdOk = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v);
