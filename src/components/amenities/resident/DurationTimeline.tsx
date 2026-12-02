'use client';
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { cx } from '@/components/ui/cx';
import type { AvailabilityDay } from '@/types/amenities';
import { lengthText, toHHMM, toMin } from './slots';
import {
  DEFAULT_DURATION_RULES,
  inPick,
  selectRange,
  timelineCells,
  type CellState,
  type DurationPick,
  type DurationRules,
  type TimelineCell,
} from './timeline';

const CELL_TONE: Record<CellState, string> = {
  FREE: 'bg-[#dcefe5] text-[#14583a] hover:bg-[#c9e6d6]',
  PAST: 'bg-[rgba(20,35,44,0.05)] text-muted',
  CLOSED: 'bg-[rgba(20,35,44,0.05)] text-muted',
  BUFFER: 'bg-[rgba(20,35,44,0.08)] text-muted',
  BOOKED: 'bg-[rgba(20,35,44,0.16)] text-muted',
  SOCIETY_EVENT: 'bg-[rgba(201,169,97,0.45)] text-gold-ink',
  BLACKOUT: 'bg-[repeating-linear-gradient(45deg,#f3d6d3_0_6px,#fbeceb_6px_12px)] text-bad',
};
const CELL_TEXT: Record<CellState, string> = {
  FREE: 'free',
  PAST: 'already passed',
  CLOSED: 'closed',
  BUFFER: 'kept free before the next booking',
  BOOKED: 'booked',
  SOCIETY_EVENT: 'society event',
  BLACKOUT: 'closed',
};
const LEGEND: [CellState, string][] = [
  ['FREE', 'Free'],
  ['BOOKED', 'Booked'],
  ['SOCIETY_EVENT', 'Society event'],
  ['BLACKOUT', 'Closed'],
];

const cellLabel = (c: TimelineCell) =>
  `${toHHMM(c.start)} to ${toHHMM(c.end)}, ${CELL_TEXT[c.state]}${c.note ? ` (${c.note})` : ''}`;

/**
 * Free-duration timeline (spec 11.5): drag across free times, or tap a start, to pick a range; booked, society-event
 * and closed times show from the availability response. Keyboard: arrows move between free times, Shift + arrow
 * stretches the range, Enter or Space picks a start. The Start / For selects next to it stay as the fallback.
 */
export function DurationTimeline({
  day,
  nowMin,
  value,
  onChange,
  rules = DEFAULT_DURATION_RULES,
}: {
  day: AvailabilityDay;
  nowMin: number | null;
  value: DurationPick | null;
  onChange: (pick: DurationPick | null) => void;
  rules?: DurationRules;
}) {
  const cells = useMemo(() => timelineCells(day, nowMin, rules), [day, nowMin, rules]);
  const helpId = useId();
  const [drag, setDragState] = useState<{ anchor: number; target: number } | null>(null);
  const dragRef = useRef(drag);
  const setDrag = (d: { anchor: number; target: number } | null) => {
    dragRef.current = d;
    setDragState(d);
  };
  /** When the last drag ended: the click a browser fires right after it must not pick a single start again. */
  const dragEndedAt = useRef(0);
  const anchorRef = useRef<number | null>(null);
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const selectedFirst = cells.findIndex(c => inPick(c, value));
  const firstFree = cells.findIndex(c => c.state === 'FREE');
  const [focus, setFocus] = useState<number>(-1);
  const current =
    focus >= 0 && cells[focus]?.state === 'FREE' ? focus : selectedFirst >= 0 ? selectedFirst : firstFree;

  // A drag ends wherever the pointer is let go, also outside the timeline.
  useEffect(() => {
    if (!drag) return;
    const end = () => {
      const d = dragRef.current;
      dragRef.current = null;
      setDragState(null);
      if (!d) return;
      dragEndedAt.current = Date.now();
      anchorRef.current = d.anchor;
      onChange(selectRange(cells, d.anchor, d.target, rules));
    };
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
    return () => {
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
    };
  }, [drag, cells, rules, onChange]);

  if (cells.length === 0) return null;
  const preview = drag ? selectRange(cells, drag.anchor, drag.target, rules) : value;

  const pickStart = (i: number) => {
    anchorRef.current = i;
    onChange(selectRange(cells, i, i, rules));
  };
  /** The next free cell from `from` in `dir`, or `from` when there is none. */
  const step = (from: number, dir: 1 | -1): number => {
    for (let i = from + dir; i >= 0 && i < cells.length; i += dir) if (cells[i].state === 'FREE') return i;
    return from;
  };
  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>, i: number) => {
    let next: number | null = null;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') next = step(i, 1);
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') next = step(i, -1);
    else if (e.key === 'Home') next = step(-1, 1);
    else if (e.key === 'End') next = step(cells.length, -1);
    if (next === null) return;
    e.preventDefault();
    setFocus(next);
    buttons.current[next]?.focus();
    if (e.shiftKey) {
      // Stretch from where the range was started; a range picked with the selects stretches from its start.
      const kept = anchorRef.current;
      const anchor =
        kept != null && cells[kept] && inPick(cells[kept], value)
          ? kept
          : selectedFirst >= 0
            ? selectedFirst
            : i;
      anchorRef.current = anchor;
      onChange(selectRange(cells, anchor, next, rules));
    }
  };

  return (
    <div className="grid gap-2">
      <p id={helpId} className="text-[12.5px] text-muted">
        Drag across the free times, or tap a start time. Keyboard: arrow keys move, Shift + arrow stretches
        the time, Enter picks a start.
      </p>
      <div
        role="group"
        aria-label="Timeline"
        aria-describedby={helpId}
        className="grid touch-none select-none grid-cols-8 gap-1 sm:grid-cols-12"
      >
        {cells.map((c, i) => {
          const free = c.state === 'FREE';
          const on = !!preview && inPick(c, preview);
          return (
            <button
              key={c.start}
              ref={el => {
                buttons.current[i] = el;
              }}
              type="button"
              data-testid="timeline-cell"
              aria-label={cellLabel(c)}
              aria-pressed={free ? on : undefined}
              aria-disabled={!free || undefined}
              tabIndex={free && i === current ? 0 : -1}
              onPointerDown={e => {
                if (!free || e.button > 0) return;
                (e.target as Element).releasePointerCapture?.(e.pointerId);
                setFocus(i);
                setDrag({ anchor: i, target: i });
              }}
              onPointerEnter={() => {
                if (dragRef.current) setDrag({ anchor: dragRef.current.anchor, target: i });
              }}
              onClick={() => {
                if (Date.now() - dragEndedAt.current < 400) return;
                if (free) {
                  setFocus(i);
                  pickStart(i);
                }
              }}
              onKeyDown={e => onKeyDown(e, i)}
              className={cx(
                'h-10 rounded-lg px-0.5 text-[11px] font-semibold tabular-nums',
                free ? 'cursor-pointer' : 'cursor-not-allowed',
                on ? 'bg-navy text-[#FDF8EE]' : CELL_TONE[c.state],
              )}
            >
              {c.start % 60 === 0 || i === 0 ? toHHMM(c.start) : ''}
            </button>
          );
        })}
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-muted" aria-hidden="true">
        {LEGEND.map(([s, l]) => (
          <span key={s} className="inline-flex items-center gap-1">
            <span className={cx('inline-block h-3 w-3 rounded', CELL_TONE[s])} />
            {l}
          </span>
        ))}
      </div>
      <p aria-live="polite" className="text-[13.5px] font-semibold">
        {preview
          ? `${preview.start}–${toHHMM(toMin(preview.start) + preview.minutes)} · ${lengthText(preview.minutes)}`
          : ''}
      </p>
    </div>
  );
}
