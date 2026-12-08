/**
 * Part c schedule rules (BR-24-28, BR-24-29): local preview of the next runs in the society time zone before the
 * schedule is saved (after a save the API's `nextRuns` are shown), and the client checks of the editor.
 */
import type { DatePreset, ScheduleFrequency } from '@/types/reports';
import { DEFAULT_TZ } from '../format';

export interface ScheduleRule {
  frequency: ScheduleFrequency;
  dayOfWeek: number | null;
  dayOfMonth: number | null;
  timeOfDay: string;
}

export const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;
export const MAX_RECIPIENTS = 20;
export const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

interface Wall {
  y: number;
  m: number;
  d: number;
  hh: number;
  mm: number;
}

/** The wall clock of `at` in `tz`. */
function wallOf(at: Date, tz: string): Wall {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(at);
  const n = (t: string) => Number(parts.find(p => p.type === t)?.value ?? 0);
  return { y: n('year'), m: n('month'), d: n('day'), hh: n('hour') % 24, mm: n('minute') };
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const pad = (n: number) => String(n).padStart(2, '0');

/**
 * The next `n` run times of `rule` after `now`, as society wall-clock text ("Mon 2 Nov 2026 09:00"). Pure calendar
 * maths on the society's date (India has no daylight saving; the zone still comes from the IANA name).
 */
export function nextRunsLocal(rule: ScheduleRule, now: Date, tz = DEFAULT_TZ, n = 3): string[] {
  const m = TIME_RE.exec(rule.timeOfDay);
  if (!m) return [];
  const hh = Number(m[1]);
  const mm = Number(m[2]);
  const w = wallOf(now, tz);
  const nowKey = w.hh * 60 + w.mm;
  const out: string[] = [];
  // Calendar days counted in UTC so the loop never shifts with the browser's own zone.
  const base = Date.UTC(w.y, w.m - 1, w.d);
  for (let i = 0; out.length < n && i < 400; i++) {
    const day = new Date(base + i * 86_400_000);
    const dow = ((day.getUTCDay() + 6) % 7) + 1; // Monday = 1
    const dom = day.getUTCDate();
    const fits =
      rule.frequency === 'DAILY' ||
      (rule.frequency === 'WEEKLY' && dow === rule.dayOfWeek) ||
      (rule.frequency === 'MONTHLY' && dom === rule.dayOfMonth);
    if (!fits) continue;
    if (i === 0 && hh * 60 + mm <= nowKey) continue;
    out.push(
      `${WEEKDAYS[dow - 1]} ${dom} ${MONTHS[day.getUTCMonth()]} ${day.getUTCFullYear()} ${pad(hh)}:${pad(mm)}`,
    );
  }
  return out;
}

/** Client checks before the call (the API decides; spec 8.8). */
export function scheduleFormErrors(v: {
  name: string;
  rule: ScheduleRule;
  preset: DatePreset | null;
  recipients: number;
}): Record<string, string> {
  const e: Record<string, string> = {};
  const name = v.name.trim();
  if (name.length < 2 || name.length > 80) e.name = 'Use 2 to 80 characters.';
  const t = TIME_RE.exec(v.rule.timeOfDay);
  if (!t) e.timeOfDay = 'Pick a time.';
  else if (Number(t[2]) % 5 !== 0) e.timeOfDay = 'Pick a time in 5 minute steps.';
  if (v.rule.frequency === 'WEEKLY' && !(v.rule.dayOfWeek && v.rule.dayOfWeek >= 1 && v.rule.dayOfWeek <= 7))
    e.dayOfWeek = 'Pick a day of the week.';
  if (
    v.rule.frequency === 'MONTHLY' &&
    !(v.rule.dayOfMonth && v.rule.dayOfMonth >= 1 && v.rule.dayOfMonth <= 28)
  )
    e.dayOfMonth = 'Pick a day from 1 to 28.';
  if (v.preset === 'CUSTOM') e.preset = 'A schedule needs a date preset, not custom dates.';
  if (v.recipients < 1) e.recipients = 'Add at least one role or person.';
  else if (v.recipients > MAX_RECIPIENTS) e.recipients = `At most ${MAX_RECIPIENTS} recipients.`;
  return e;
}

/** Schedules keep presets only: custom dates and fixed as-of dates are dropped (BR-24-29). */
export function scheduleParams(params: Record<string, unknown>, preset: DatePreset | null) {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(params)) {
    if (['from', 'to', 'asOf', 'preset', 'page', 'limit'].includes(k)) continue;
    if (v === null || v === undefined || v === '') continue;
    out[k] = v;
  }
  if (preset) out.preset = preset;
  return out;
}
