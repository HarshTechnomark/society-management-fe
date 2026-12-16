import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createIdleTimer, idleLockMs, markGateActivity } from './idle';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('idle lock timer (BR-27-8)', () => {
  it('clamps the setting to 30-900 seconds, default 120', () => {
    expect(idleLockMs(undefined)).toBe(120_000);
    expect(idleLockMs(5)).toBe(30_000);
    expect(idleLockMs(5000)).toBe(900_000);
    expect(idleLockMs(240)).toBe(240_000);
    expect(idleLockMs(Number.NaN)).toBe(120_000);
  });

  it('fires after the timeout; touches, keys and scans restart it', () => {
    const onIdle = vi.fn();
    const timer = createIdleTimer({ timeoutMs: 120_000, onIdle });
    vi.advanceTimersByTime(119_000);
    window.dispatchEvent(new Event('pointerdown'));
    vi.advanceTimersByTime(119_000);
    window.dispatchEvent(new KeyboardEvent('keydown'));
    vi.advanceTimersByTime(119_000);
    markGateActivity();
    vi.advanceTimersByTime(119_000);
    expect(onIdle).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1_000);
    expect(onIdle).toHaveBeenCalledTimes(1);
    timer.stop();
  });

  it('a new timeout restarts; stop cancels and detaches', () => {
    const onIdle = vi.fn();
    const timer = createIdleTimer({ timeoutMs: 120_000, onIdle });
    timer.setTimeoutMs(30_000);
    vi.advanceTimersByTime(30_000);
    expect(onIdle).toHaveBeenCalledTimes(1);
    timer.touch();
    timer.stop();
    window.dispatchEvent(new Event('pointerdown'));
    vi.advanceTimersByTime(60_000);
    expect(onIdle).toHaveBeenCalledTimes(1);
  });
});
