'use client';
/**
 * The console's own number keypads (spec 27 BR-27-4): 3 by 4 buttons of 80 px, never the system keyboard.
 * - `DigitPad`: plain keys (mobile number, OTP code); the caller keeps the value.
 * - `PinPad`: 4 dots, auto-submit on the 4th digit, 20 ms vibration per key. The digits live in a `PinBuffer` that is
 *   overwritten when the PIN is handed over; `onComplete` gets the PIN once and must drop it after the request.
 * Hardware number keys and Backspace work too (USB keypads, desktop tests).
 */
import { useEffect, useRef, useState } from 'react';
import { createPinBuffer, PIN_LENGTH, vibrateKey } from '@/lib/gate/session/pinBuffer';
import { useT } from '@/lib/i18n';

const KEY =
  'g-btn g-key text-[2rem] font-bold tabular-nums active:bg-[var(--g-surface-2)] disabled:opacity-50';

export function DigitPad({
  onDigit,
  onDelete,
  onClear,
  disabled,
}: {
  onDigit: (d: string) => void;
  onDelete: () => void;
  onClear: () => void;
  disabled?: boolean;
}) {
  const { t } = useT();
  const press = (fn: () => void) => () => {
    if (disabled) return;
    vibrateKey();
    fn();
  };
  return (
    <div
      role="group"
      aria-label={t('gate.auth.keypad.label')}
      className="mx-auto grid w-fit grid-cols-3 gap-3"
    >
      {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map(d => (
        <button key={d} type="button" className={KEY} disabled={disabled} onClick={press(() => onDigit(d))}>
          {d}
        </button>
      ))}
      <button
        type="button"
        className={`${KEY} !text-[1.125rem]`}
        disabled={disabled}
        onClick={press(onClear)}
      >
        {t('gate.auth.keypad.clear')}
      </button>
      <button type="button" className={KEY} disabled={disabled} onClick={press(() => onDigit('0'))}>
        0
      </button>
      <button
        type="button"
        className={KEY}
        disabled={disabled}
        aria-label={t('gate.auth.keypad.delete')}
        onClick={press(onDelete)}
      >
        ⌫
      </button>
    </div>
  );
}

/** Listens to hardware digits while mounted and enabled. */
function useHardwareKeys(enabled: boolean, onDigit: (d: string) => void, onDelete: () => void) {
  const fns = useRef({ onDigit, onDelete });
  useEffect(() => {
    fns.current = { onDigit, onDelete };
  });
  useEffect(() => {
    if (!enabled) return;
    const onKey = (e: KeyboardEvent) => {
      const el = e.target;
      if (el instanceof Element && el.closest('input, textarea')) return;
      if (/^\d$/.test(e.key)) fns.current.onDigit(e.key);
      else if (e.key === 'Backspace') fns.current.onDelete();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [enabled]);
}

export function PinDots({ count, total = PIN_LENGTH }: { count: number; total?: number }) {
  const { t } = useT();
  return (
    <div
      role="img"
      aria-label={t('gate.auth.keypad.dots', { count, total })}
      data-testid="gate-pin-dots"
      data-count={count}
      className="flex justify-center gap-4 py-3"
    >
      {Array.from({ length: total }, (_, i) => (
        <span
          key={i}
          className={`h-5 w-5 rounded-full border-2 border-[var(--g-fg)] ${i < count ? 'bg-[var(--g-fg)]' : ''}`}
        />
      ))}
    </div>
  );
}

export function PinPad({
  onComplete,
  disabled,
  resetKey,
}: {
  /** Called once with the 4 digits; the buffer is already wiped. */
  onComplete: (pin: string) => void;
  disabled?: boolean;
  /** Change it to empty the dots (after an error). */
  resetKey?: unknown;
}) {
  const [buffer] = useState(() => createPinBuffer());
  const [count, setCount] = useState(0);
  const done = useRef(onComplete);
  useEffect(() => {
    done.current = onComplete;
  });
  // a new resetKey empties the dots (state adjusted during render, React's pattern for a prop change)
  const [seenReset, setSeenReset] = useState(resetKey);
  if (seenReset !== resetKey) {
    setSeenReset(resetKey);
    setCount(0);
  }
  useEffect(() => buffer.clear(), [resetKey, buffer]);
  useEffect(() => () => buffer.clear(), [buffer]);

  const digit = (d: string) => {
    if (disabled) return;
    const full = buffer.push(d);
    setCount(buffer.length);
    if (full) {
      const pin = buffer.take();
      setCount(0);
      done.current(pin);
    }
  };
  const del = () => {
    buffer.pop();
    setCount(buffer.length);
  };
  const clear = () => {
    buffer.clear();
    setCount(0);
  };
  useHardwareKeys(!disabled, digit, del);

  return (
    <div>
      <PinDots count={count} />
      <DigitPad onDigit={digit} onDelete={del} onClear={clear} disabled={disabled} />
    </div>
  );
}

/** A DigitPad bound to a visible value of at most `max` digits (mobile, OTP). */
export function NumberEntry({
  value,
  onChange,
  max,
  label,
  disabled,
  testId,
}: {
  value: string;
  /** A state setter: taps are applied as updates, so quick taps never use a stale value. */
  onChange: (update: (v: string) => string) => void;
  max: number;
  label: string;
  disabled?: boolean;
  testId?: string;
}) {
  const add = (d: string) => onChange(v => (v.length >= max ? v : v + d));
  const del = () => onChange(v => v.slice(0, -1));
  useHardwareKeys(!disabled, add, del);
  return (
    <div>
      <p
        aria-label={label}
        aria-live="polite"
        data-testid={testId}
        className="mx-auto mb-3 min-h-[3.5rem] max-w-sm rounded-2xl border-[length:var(--g-border-w)] border-[var(--g-line)] bg-[var(--g-surface-2)] px-4 py-2 text-center text-[2rem] font-bold tracking-[0.2em] tabular-nums"
      >
        {value || ' '}
      </p>
      <DigitPad onDigit={add} onDelete={del} onClear={() => onChange(() => '')} disabled={disabled} />
    </div>
  );
}
