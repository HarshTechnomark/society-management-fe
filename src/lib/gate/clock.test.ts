import { describe, expect, it } from 'vitest';
import {
  addSample,
  bestSample,
  clockBanner,
  clockTrust,
  ClockService,
  correctedMs,
  dateHeaderMs,
  isJump,
  sampleOf,
  serverTimeMs,
} from './clock';

const H = 3_600_000;

describe('clock offset (BR-27-43)', () => {
  it('takes the server time against the middle of the round trip', () => {
    expect(sampleOf(1_000, 1_400, 11_200)).toEqual({ offsetMs: 10_000, rttMs: 400, measuredAt: 1_400 });
  });

  it('reads the Date header at second precision (middle of the second) and a body serverTime exactly', () => {
    expect(dateHeaderMs('Thu, 05 Nov 2026 09:42:10 GMT')).toBe(Date.parse('2026-11-05T09:42:10.500Z'));
    expect(dateHeaderMs(null)).toBeNull();
    expect(dateHeaderMs('nonsense')).toBeNull();
    expect(serverTimeMs('2026-11-05T09:42:10.480Z')).toBe(Date.parse('2026-11-05T09:42:10.480Z'));
    expect(serverTimeMs(42)).toBeNull();
  });

  it('keeps the 5 newest samples and uses the smallest round trip', () => {
    let list = [] as ReturnType<typeof sampleOf>[];
    for (let i = 0; i < 7; i++) list = addSample(list, { offsetMs: i, rttMs: 100 + i, measuredAt: i });
    expect(list.map(s => s.offsetMs)).toEqual([2, 3, 4, 5, 6]);
    expect(bestSample(list)?.offsetMs).toBe(2);
    expect(bestSample([])).toBeNull();
    expect(correctedMs(-4200, 10_000)).toBe(5_800);
  });
});

describe('clock trust (BR-27-44)', () => {
  const now = 100 * H;
  it('GOOD, DRIFT at 120 s, STALE after 6 hours, JUMP first', () => {
    expect(clockTrust({ offsetMs: 119_999, measuredAt: now, now, jump: false })).toBe('GOOD');
    expect(clockTrust({ offsetMs: -120_000, measuredAt: now, now, jump: false })).toBe('DRIFT');
    expect(clockTrust({ offsetMs: 500_000, measuredAt: now - 6 * H - 1, now, jump: false })).toBe('STALE');
    expect(clockTrust({ offsetMs: 0, measuredAt: null, now, jump: false })).toBe('STALE');
    expect(clockTrust({ offsetMs: 0, measuredAt: now, now, jump: true })).toBe('JUMP');
  });

  it('detects a wall clock change of more than 60 s against the monotonic clock', () => {
    expect(isJump({ wall: 0, mono: 0 }, { wall: 30_000 + 60_000, mono: 30_000 })).toBe(false);
    expect(isJump({ wall: 0, mono: 0 }, { wall: 30_000 + 60_001, mono: 30_000 })).toBe(true);
    expect(isJump({ wall: 0, mono: 0 }, { wall: -40_000, mono: 30_000 })).toBe(true);
  });

  it('shows the banner for DRIFT and JUMP with whole minutes', () => {
    expect(clockBanner('DRIFT', 7 * 60_000 + 10_000)).toEqual({ show: true, minutes: 7 });
    expect(clockBanner('JUMP', 0)).toEqual({ show: true, minutes: 1 });
    expect(clockBanner('GOOD', 0).show).toBe(false);
    expect(clockBanner('STALE', 900_000).show).toBe(false);
  });
});

describe('ClockService', () => {
  it('corrects time, flags a jump until the next sample and notifies', () => {
    let wall = 1_000_000;
    let mono = 0;
    const c = new ClockService({ wallNow: () => wall, monoNow: () => mono });
    let calls = 0;
    c.subscribe(() => calls++);
    c.record(sampleOf(wall - 100, wall, wall + 5_000 - 50));
    expect(c.offsetMs).toBe(5_000);
    expect(c.now()).toBe(wall + 5_000);
    expect(c.snapshot().trust).toBe('GOOD');
    wall += 30_000 + 3_600_000;
    mono += 30_000;
    expect(c.checkJump()).toBe(true);
    expect(c.snapshot().trust).toBe('JUMP');
    c.record(sampleOf(wall, wall, wall));
    expect(c.snapshot().trust).toBe('GOOD');
    expect(calls).toBe(3);
    c.restore(-300_000, wall);
    expect(c.snapshot().trust).toBe('DRIFT');
  });
});
