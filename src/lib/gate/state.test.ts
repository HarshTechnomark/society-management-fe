import { describe, expect, it } from 'vitest';
import { ageLevel, cacheStateOf, countsOf, HOUR_MS, hoursLeft, initialEngineState } from './state';

describe('engine state helpers', () => {
  it('counts outbox statuses', () => {
    const c = countsOf([
      'PENDING',
      'PENDING',
      'SENDING',
      'HELD',
      'REJECTED',
      'EXPIRED',
      'CONFLICT',
      'APPLIED',
    ]);
    expect(c).toMatchObject({
      pending: 2,
      sending: 1,
      held: 1,
      queued: 4,
      rejected: 1,
      expired: 1,
      failed: 2,
      conflict: 1,
    });
  });

  it('age banner levels at 48 and 66 hours (BR-27-30)', () => {
    expect(ageLevel(null)).toBe('OK');
    expect(ageLevel(48 * HOUR_MS - 1)).toBe('OK');
    expect(ageLevel(48 * HOUR_MS)).toBe('AMBER');
    expect(ageLevel(66 * HOUR_MS)).toBe('RED');
    expect(hoursLeft(66 * HOUR_MS)).toBe(6);
    expect(hoursLeft(80 * HOUR_MS)).toBe(0);
  });

  it('cache state from the last bootstrap (BR-27-14) and not-paired grace (BR-27-20)', () => {
    const now = 1000 * HOUR_MS;
    const at = (h: number) => cacheStateOf({ lastBootstrapAt: now - h * HOUR_MS, now, offlineMaxHours: 72 });
    expect(cacheStateOf({ lastBootstrapAt: null, now, offlineMaxHours: 72 })).toBe('EMPTY');
    expect(at(71)).toBe('FRESH');
    expect(at(72)).toBe('EXPIRED');
    expect(at(24 * 7)).toBe('WIPED');
    expect(cacheStateOf({ lastBootstrapAt: now - 13 * HOUR_MS, now, offlineMaxHours: 12 })).toBe('EXPIRED');
    expect(cacheStateOf({ lastBootstrapAt: now - 80 * HOUR_MS, now, offlineMaxHours: 200 })).toBe('EXPIRED');
    expect(cacheStateOf({ lastBootstrapAt: now, now, offlineMaxHours: 72, notPairedAt: now - HOUR_MS })).toBe(
      'LOCKED',
    );
    expect(
      cacheStateOf({ lastBootstrapAt: now, now, offlineMaxHours: 72, notPairedAt: now - 24 * HOUR_MS }),
    ).toBe('WIPED');
  });

  it('starts not ready and offline', () => {
    expect(initialEngineState()).toMatchObject({ ready: false, connectivity: 'OFFLINE', ageLevel: 'OK' });
  });
});
