/**
 * Pure helpers of the free-duration timeline (spec 11.5): the day cut into steps with their state, and the range a
 * drag, tap or Shift + arrow selects. The step, the duration bounds and the buffer are the amenity's own rules
 * (`slotGranularityMinutes`, `minDurationMinutes`, `maxDurationMinutes`, `bufferMinutes`, see `pickerRules`); the
 * defaults are 30-minute steps, at least 30 minutes, no upper bound but the free time and no buffer.
 */
import type { AvailabilityDay, BusyKind } from '@/types/amenities';
import { busyMinutes, toHHMM, toMin } from './slots';

export interface DurationRules {
  stepMinutes: number;
  minMinutes: number;
  maxMinutes: number | null;
  /** Gap an exclusive booking keeps before the next booking or society event (not before a blackout). */
  bufferMinutes?: number;
}
export const DEFAULT_DURATION_RULES: DurationRules = {
  stepMinutes: 30,
  minMinutes: 30,
  maxMinutes: null,
  bufferMinutes: 0,
};

/** BUFFER: free, but a booking over it would not leave the buffer before the next booking. */
export type CellState = 'FREE' | 'PAST' | 'CLOSED' | 'BUFFER' | BusyKind;
export interface TimelineCell {
  /** Local minutes of the day. */
  start: number;
  end: number;
  state: CellState;
  /** Blackout title or booked flat, when the API shares it. */
  note: string | null;
}
export interface DurationPick {
  start: string;
  minutes: number;
}

const BUSY_RANK: Record<BusyKind, number> = { BLACKOUT: 3, SOCIETY_EVENT: 2, BOOKED: 1 };

/**
 * The day from the first opening to the last closing in `stepMinutes` cells. A cell is CLOSED outside the opening
 * hours, PAST when it starts at or before `nowMin` (today only), busy (BLACKOUT before SOCIETY_EVENT before BOOKED)
 * when any busy interval overlaps it, BUFFER when a booking or society event starts within `bufferMinutes` after
 * it, else FREE.
 */
export function timelineCells(
  day: AvailabilityDay,
  nowMin: number | null = null,
  rules: DurationRules = DEFAULT_DURATION_RULES,
): TimelineCell[] {
  const open = (day.open ?? []).map(w => ({ from: toMin(w.start), to: toMin(w.end) }));
  if (open.length === 0) return [];
  const step = Math.max(1, rules.stepMinutes);
  const first = Math.min(...open.map(w => w.from));
  const last = Math.max(...open.map(w => w.to));
  const busy = busyMinutes(day).map((b, i) => ({ ...b, src: (day.busy ?? [])[i] }));
  const buffer = Math.max(0, rules.bufferMinutes ?? 0);
  const cells: TimelineCell[] = [];
  for (let t = first; t + step <= last; t += step) {
    const end = t + step;
    let state: CellState = 'FREE';
    let note: string | null = null;
    if (!open.some(w => w.from <= t && end <= w.to)) state = 'CLOSED';
    else {
      const hit = busy
        .filter(b => b.from < end && b.to > t)
        .sort((a, b) => BUSY_RANK[b.src.kind] - BUSY_RANK[a.src.kind])[0];
      if (hit) {
        state = hit.src.kind;
        note = (hit.src.kind === 'BLACKOUT' ? hit.src.title : hit.src.unitLabel) ?? null;
      } else if (nowMin !== null && t <= nowMin) state = 'PAST';
      else if (buffer > 0 && busy.some(b => b.src.kind !== 'BLACKOUT' && b.from < end + buffer && b.to > end))
        state = 'BUFFER';
    }
    cells.push({ start: t, end, state, note });
  }
  return cells;
}

/**
 * The range picked from cell `anchor` towards cell `target`: it stops at the first cell that is not free, is
 * stretched to `minMinutes` (forwards, then backwards) and cut to `maxMinutes` on the side away from the anchor.
 * Null when the anchor is not free or the free run around it is shorter than `minMinutes`.
 */
export function selectRange(
  cells: TimelineCell[],
  anchor: number,
  target: number,
  rules: DurationRules = DEFAULT_DURATION_RULES,
): DurationPick | null {
  const free = (i: number) => cells[i]?.state === 'FREE';
  if (!free(anchor)) return null;
  const step = Math.max(1, rules.stepMinutes);
  let lo = anchor;
  let hi = anchor;
  if (target > anchor) while (hi < target && free(hi + 1)) hi++;
  else while (lo > target && free(lo - 1)) lo--;
  const minCells = Math.max(1, Math.ceil(rules.minMinutes / step));
  while (hi - lo + 1 < minCells && free(hi + 1)) hi++;
  while (hi - lo + 1 < minCells && free(lo - 1)) lo--;
  if (hi - lo + 1 < minCells) return null;
  if (rules.maxMinutes != null) {
    const maxCells = Math.max(minCells, Math.floor(rules.maxMinutes / step));
    if (hi - lo + 1 > maxCells) {
      if (target >= anchor) hi = lo + maxCells - 1;
      else lo = hi - maxCells + 1;
    }
  }
  return { start: toHHMM(cells[lo].start), minutes: (hi - lo + 1) * step };
}

/** Whether `cell` lies inside the picked range. */
export function inPick(cell: TimelineCell, pick: DurationPick | null): boolean {
  if (!pick) return false;
  const s = toMin(pick.start);
  return cell.start >= s && cell.end <= s + pick.minutes;
}
