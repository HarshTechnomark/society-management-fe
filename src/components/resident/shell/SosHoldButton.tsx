'use client';
import { useEffect, useRef, useState } from 'react';
import { cx } from '@/components/ui/cx';

export const SOS_HOLD_MS = 2000;

/**
 * The red SOS button (spec 25 section 11.8): press and hold for 2 seconds (`onHeld`), with a progress ring while held.
 * A tap, Enter or Space (assistive technology) calls `onActivate` instead, which opens the SOS screen where the
 * resident confirms ("tap then confirm"). Used in the header and, larger, on the Help tab (part c).
 */
export function SosHoldButton({
  onHeld,
  onActivate,
  label,
  holdingLabel,
  size = 40,
  className,
}: {
  onHeld: () => void;
  onActivate: () => void;
  /** Accessible name, for example "SOS. Press and hold for 2 seconds". */
  label: string;
  /** Announced while the button is held. */
  holdingLabel: string;
  size?: number;
  className?: string;
}) {
  const [holding, setHolding] = useState(false);
  const timer = useRef<number | null>(null);
  const held = useRef(false);
  const stop = () => {
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = null;
    setHolding(false);
  };
  useEffect(() => stop, []);

  return (
    <button
      type="button"
      aria-label={label}
      className={cx(
        'relative inline-flex shrink-0 select-none items-center justify-center rounded-full bg-bad font-bold text-white shadow-[0_4px_14px_rgba(179,38,30,0.35)] touch-none',
        className,
      )}
      style={{ width: size, height: size, fontSize: Math.round(size * 0.3) }}
      onPointerDown={e => {
        if (e.button > 0) return; // main button, touch or pen only
        held.current = false;
        setHolding(true);
        timer.current = window.setTimeout(() => {
          timer.current = null;
          held.current = true;
          setHolding(false);
          onHeld();
        }, SOS_HOLD_MS);
      }}
      onPointerUp={stop}
      onPointerLeave={stop}
      onPointerCancel={stop}
      onContextMenu={e => e.preventDefault()}
      onClick={() => {
        // the click that ends a completed hold is not a second action
        if (held.current) {
          held.current = false;
          return;
        }
        stop();
        onActivate();
      }}
    >
      SOS
      {holding && (
        <>
          <svg
            className="sos-ring pointer-events-none absolute inset-[-4px]"
            viewBox="0 0 44 44"
            aria-hidden="true"
            style={{ animationDuration: `${SOS_HOLD_MS}ms` }}
          >
            <circle
              cx="22"
              cy="22"
              r="20"
              fill="none"
              stroke="currentColor"
              strokeWidth="3"
              pathLength={100}
            />
          </svg>
          <span className="sr-only" role="status">
            {holdingLabel}
          </span>
        </>
      )}
    </button>
  );
}
