'use client';
/**
 * "Slide to confirm" (BR-27-57), used for SOS acknowledge. Three ways, none drag-only: slide the thumb to the end;
 * press and hold it for 1.5 seconds; keyboard (arrows, Enter, Space, End) or a TalkBack double-tap (a click without
 * a pointer). The fill shows the slide or hold progress.
 */
import { useEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type PointerEvent } from 'react';
import { dragProgress, holdProgress, isConfirmed, keyProgress } from './slide';

const MOVE_PX = 8;

export function SlideToConfirm({
  label,
  hint,
  onConfirm,
  disabled,
  testId = 'gate-slide',
}: {
  label: string;
  hint: string;
  onConfirm: () => void;
  disabled?: boolean;
  testId?: string;
}) {
  const track = useRef<HTMLDivElement>(null);
  const thumb = useRef<HTMLButtonElement>(null);
  const drag = useRef<{ startX: number; moved: boolean; at: number } | null>(null);
  const hold = useRef<ReturnType<typeof setInterval> | null>(null);
  const done = useRef(false);
  const [progress, setProgress] = useState(0);

  const stopHold = () => {
    if (hold.current) clearInterval(hold.current);
    hold.current = null;
  };
  useEffect(() => stopHold, []);
  useEffect(() => {
    if (!disabled) done.current = false;
  }, [disabled]);

  const confirm = () => {
    stopHold();
    drag.current = null;
    if (done.current || disabled) return;
    done.current = true;
    setProgress(1);
    onConfirm();
  };
  const reset = () => {
    stopHold();
    drag.current = null;
    if (!done.current) setProgress(0);
  };
  const travel = () => {
    const tw = track.current?.getBoundingClientRect().width ?? 0;
    const hw = thumb.current?.getBoundingClientRect().width ?? 0;
    return Math.max(0, tw - hw);
  };

  const onPointerDown = (e: PointerEvent<HTMLButtonElement>) => {
    if (disabled) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    const at = Date.now();
    drag.current = { startX: e.clientX ?? 0, moved: false, at };
    stopHold();
    hold.current = setInterval(() => {
      const d = drag.current;
      if (!d || d.moved) return;
      const p = holdProgress(Date.now() - d.at);
      if (p >= 1) confirm();
      else setProgress(p);
    }, 50);
  };
  const onPointerMove = (e: PointerEvent<HTMLButtonElement>) => {
    const d = drag.current;
    if (!d) return;
    const dx = (e.clientX ?? 0) - d.startX;
    if (!d.moved && Math.abs(dx) < MOVE_PX) return;
    d.moved = true;
    stopHold();
    setProgress(dragProgress(d.startX, e.clientX ?? 0, travel()));
  };
  const onPointerUp = (e: PointerEvent<HTMLButtonElement>) => {
    const d = drag.current;
    if (d?.moved && isConfirmed(dragProgress(d.startX, e.clientX ?? 0, travel()))) return confirm();
    reset();
  };
  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (disabled) return;
    const next = keyProgress(e.key, progress);
    if (next === null) return;
    e.preventDefault();
    if (next === 'confirm') confirm();
    else setProgress(next);
  };
  // TalkBack double-tap and switch access send a click with no pointer (detail 0)
  const onClick = (e: MouseEvent<HTMLButtonElement>) => {
    if (e.detail === 0) confirm();
  };

  const pct = Math.round(progress * 100);
  return (
    <div className="flex w-full min-w-0 flex-col gap-2" data-testid={testId}>
      <div
        ref={track}
        className="relative flex h-[4.5rem] w-full min-w-0 items-center overflow-hidden rounded-full border-[3px] border-white bg-black/30 select-none"
        style={{ touchAction: 'none' }}
      >
        <div
          aria-hidden="true"
          className="absolute inset-y-0 left-0 bg-white/40"
          style={{ width: `${pct}%` }}
          data-testid={`${testId}-fill`}
        />
        <span
          aria-hidden="true"
          className="pointer-events-none relative z-0 w-full text-center text-[1.25rem] font-bold"
        >
          {label}
        </span>
        <button
          ref={thumb}
          type="button"
          role="slider"
          aria-label={label}
          aria-description={hint}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={pct}
          aria-valuetext={`${pct}%`}
          disabled={disabled}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={reset}
          onKeyDown={onKeyDown}
          onClick={onClick}
          className="absolute top-1 bottom-1 z-10 flex aspect-square min-h-[3.5rem] items-center justify-center rounded-full bg-white text-[1.75rem] font-black text-[var(--g-bad)] focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-white"
          style={{ left: `calc(0.25rem + (100% - 4.5rem) * ${progress})`, touchAction: 'none' }}
        >
          <span aria-hidden="true">»</span>
        </button>
      </div>
      <p className="text-center text-[0.95rem]">{hint}</p>
    </div>
  );
}
