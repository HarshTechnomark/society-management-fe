/** Pure helpers of the slot picker: `HH:mm` arithmetic, the amenity's limits, free-duration starts and lengths, nightly runs. */
import type { AvailabilityDay, BookingConstraints, SlotState } from '@/types/amenities';
import { todayIST } from '@/lib/indiaDate';
import { clockIST } from './format';
import { DEFAULT_DURATION_RULES, type DurationRules } from './timeline';

export const toMin = (hhmm: string): number => {
  const [h, m] = hhmm.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
};
export const toHHMM = (min: number): string =>
  min >= 1440
    ? '24:00'
    : `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;

/** The picker's limits with today's defaults filled in where the API leaves a constraint out. */
export interface PickerRules extends Required<DurationRules> {
  minNoticeMinutes: number;
  /** Last bookable day, counted from today. */
  maxAdvanceDays: number;
  minNights: number;
  maxNights: number;
  maxHeadcount: number;
  checkInTime: string | null;
  checkOutTime: string | null;
}
export const DEFAULT_STEP = 30;
/** Days the date strip shows when the amenity names no booking window. */
export const DEFAULT_ADVANCE_DAYS = 13;
export const DEFAULT_MAX_NIGHTS = 30;

const posInt = (v: number | null | undefined, d: number) => (v != null && v > 0 ? Math.floor(v) : d);

/**
 * The amenity's booking constraints (8.19 item, overridden by the newer 8.5 response) as concrete picker limits:
 * 30-minute steps, a one-step minimum, no maximum, no buffer or notice, 14 days ahead, 1 to 30 nights and up to the
 * capacity when a field is null or missing.
 */
export function pickerRules(
  amenity: Partial<BookingConstraints> & { capacity: number },
  latest?: Partial<BookingConstraints> | null,
): PickerRules {
  const pickOf = <K extends keyof BookingConstraints>(k: K): BookingConstraints[K] | null =>
    latest?.[k] ?? amenity[k] ?? null;
  const step = posInt(pickOf('slotGranularityMinutes'), DEFAULT_STEP);
  const minMinutes = Math.max(step, posInt(pickOf('minDurationMinutes'), step));
  const max = pickOf('maxDurationMinutes');
  const capacity = Math.max(1, amenity.capacity || 1);
  const perBooking = pickOf('maxHeadcountPerBooking');
  const minNights = posInt(pickOf('minNights'), 1);
  return {
    stepMinutes: step,
    minMinutes,
    maxMinutes: max != null && max > 0 ? Math.max(minMinutes, max) : null,
    bufferMinutes: Math.max(0, pickOf('bufferMinutes') ?? 0),
    minNoticeMinutes: Math.max(0, pickOf('minNoticeMinutes') ?? 0),
    maxAdvanceDays: Math.max(0, pickOf('maxAdvanceDays') ?? DEFAULT_ADVANCE_DAYS),
    minNights,
    maxNights: Math.max(minNights, posInt(pickOf('maxNights'), DEFAULT_MAX_NIGHTS)),
    maxHeadcount: Math.max(1, pickOf('maxHeadcount') ?? Math.min(capacity, perBooking ?? capacity)),
    checkInTime: pickOf('checkInTime'),
    checkOutTime: pickOf('checkOutTime'),
  };
}

/** Busy intervals of the day as local minutes (an interval running past midnight ends at 24:00). */
export function busyMinutes(day: AvailabilityDay): { from: number; to: number }[] {
  return (day.busy ?? []).map(b => {
    const from = todayIST(new Date(b.startAt)) < day.date ? 0 : toMin(clockIST(b.startAt));
    const to = todayIST(new Date(b.endAt)) > day.date ? 1440 : toMin(clockIST(b.endAt));
    return { from, to };
  });
}

/**
 * Start times on the `stepMinutes` grid inside an open window, after `nowMin` (today: the clock plus the minimum
 * notice) and with at least one bookable length (`freeLengths`), so a start never shows without a "For" option.
 */
export function freeStarts(
  day: AvailabilityDay,
  nowMin: number | null = null,
  rules: DurationRules = DEFAULT_DURATION_RULES,
): string[] {
  const step = Math.max(1, rules.stepMinutes);
  const out: string[] = [];
  for (const w of day.open ?? []) {
    for (let t = Math.ceil(toMin(w.start) / step) * step; t + step <= toMin(w.end); t += step) {
      if (nowMin !== null && t <= nowMin) continue;
      if (freeLengths(day, toHHMM(t), rules).length) out.push(toHHMM(t));
    }
  }
  return out;
}

/**
 * Lengths from `start` in `stepMinutes` steps between `minMinutes` and `maxMinutes` that end inside the open window
 * and, with the buffer kept after them, before the next booking or society event (a blackout needs no buffer).
 */
export function freeLengths(
  day: AvailabilityDay,
  start: string,
  rules: DurationRules = DEFAULT_DURATION_RULES,
): number[] {
  const s = toMin(start);
  const step = Math.max(1, rules.stepMinutes);
  const w = (day.open ?? []).find(x => toMin(x.start) <= s && s < toMin(x.end));
  if (!w) return [];
  const buffer = rules.bufferMinutes ?? 0;
  const kinds = day.busy ?? [];
  const end = busyMinutes(day).reduce(
    (m, b, i) => (b.to > s ? Math.min(m, b.from - (kinds[i].kind === 'BLACKOUT' ? 0 : buffer)) : m),
    toMin(w.end),
  );
  const first = Math.max(step, Math.ceil(rules.minMinutes / step) * step);
  const most = rules.maxMinutes ?? Infinity;
  const out: number[] = [];
  for (let d = first; d <= most && s + d <= end; d += step) out.push(d);
  return out;
}

export const lengthText = (min: number) => {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return [h ? `${h} h` : '', m ? `${m} min` : ''].filter(Boolean).join(' ');
};

/** Most nights bookable from `date` (consecutive AVAILABLE nights, at most `max`). */
export function nightsFrom(
  nights: { date: string; state: SlotState }[],
  date: string,
  max = DEFAULT_MAX_NIGHTS,
): number {
  const i = nights.findIndex(n => n.date === date);
  if (i < 0) return 0;
  let n = 0;
  for (let k = i; k < nights.length && n < max; k++) {
    if (nights[k].state !== 'AVAILABLE' && nights[k].state !== 'FEW_LEFT') break;
    n++;
  }
  return n;
}
