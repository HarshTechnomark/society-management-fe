/**
 * Idle lock timer (spec 27 BR-27-8): after `console.idleLockSeconds` (default 120, range 30-900) without a touch, a
 * key or a camera scan the console locks. Screens that scan with the camera call `markGateActivity()` on every
 * decoded frame so a long scan does not lock the screen.
 */
import { CONSOLE_DEFAULTS } from '@/types/gate';

export const GATE_ACTIVITY_EVENT = 'gate:activity';
export const ACTIVITY_EVENTS = [
  'pointerdown',
  'keydown',
  'touchstart',
  'wheel',
  GATE_ACTIVITY_EVENT,
] as const;

/** Tells the idle timer the guard is busy (camera scans, long forms). */
export function markGateActivity(): void {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(GATE_ACTIVITY_EVENT));
}

/** Pure: the setting clamped to 30-900 seconds, in ms. */
export function idleLockMs(seconds: number | null | undefined): number {
  const s =
    typeof seconds === 'number' && Number.isFinite(seconds) ? seconds : CONSOLE_DEFAULTS.idleLockSeconds;
  return Math.min(900, Math.max(30, Math.round(s))) * 1000;
}

export interface IdleTimer {
  /** Restarts the countdown. */
  touch(): void;
  setTimeoutMs(ms: number): void;
  stop(): void;
}

/** Calls `onIdle` once after `timeoutMs` without `touch()`; listens to the activity events of `target`. */
export function createIdleTimer(opts: {
  timeoutMs: number;
  onIdle: () => void;
  target?: Pick<EventTarget, 'addEventListener' | 'removeEventListener'>;
}): IdleTimer {
  let ms = opts.timeoutMs;
  let id: ReturnType<typeof setTimeout> | null = null;
  let stopped = false;
  const target = opts.target ?? (typeof window !== 'undefined' ? window : undefined);
  const arm = () => {
    if (id) clearTimeout(id);
    if (stopped) return;
    id = setTimeout(() => {
      id = null;
      if (!stopped) opts.onIdle();
    }, ms);
  };
  const onActivity = () => arm();
  ACTIVITY_EVENTS.forEach(e => target?.addEventListener(e, onActivity, { passive: true } as never));
  arm();
  return {
    touch: arm,
    setTimeoutMs(next) {
      ms = next;
      arm();
    },
    stop() {
      stopped = true;
      if (id) clearTimeout(id);
      ACTIVITY_EVENTS.forEach(e => target?.removeEventListener(e, onActivity));
    },
  };
}
