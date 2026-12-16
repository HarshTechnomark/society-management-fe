import { describe, expect, it } from 'vitest';
import { bannersFor, type BannerInput } from './banners';
import { HOUR_MS } from './state';

const ok: BannerInput = {
  phase: 'UNLOCKED',
  engine: {
    cache: { state: 'FRESH', lastBootstrapAt: 1, vehiclesAt: null },
    ageLevel: 'OK',
    oldestAgeMs: null,
    clock: { trust: 'GOOD', offsetMs: 0, measuredAt: 1 },
  },
  updateAvailable: false,
  battery: { level: 0.8, charging: false },
};

describe('banners in the spec 11.1 order', () => {
  it('shows nothing when all is well', () => {
    expect(bannersFor(ok)).toEqual([]);
  });

  it('orders device, cache, age, clock, update, battery', () => {
    const list = bannersFor({
      phase: 'UNPAIRED',
      engine: {
        cache: { state: 'EXPIRED', lastBootstrapAt: 1, vehiclesAt: null },
        ageLevel: 'RED',
        oldestAgeMs: 67 * HOUR_MS,
        clock: { trust: 'DRIFT', offsetMs: 5 * 60_000, measuredAt: 1 },
      },
      updateAvailable: true,
      battery: { level: 0.05, charging: false },
    });
    expect(list.map(b => [b.id, b.tone, b.key])).toEqual([
      ['device', 'red', 'gate.banner.notPaired'],
      ['cache', 'red', 'gate.banner.cacheExpired'],
      ['age', 'red', 'gate.banner.ageRed'],
      ['clock', 'amber', 'gate.banner.clock'],
      ['update', 'blue', 'gate.banner.update'],
      ['battery', 'red', 'gate.banner.batteryCritical'],
    ]);
    expect(list[2].values).toEqual({ hours: 5 });
    expect(list[3].values).toEqual({ minutes: 5 });
  });

  it('wiped cache banner when not revoked', () => {
    const list = bannersFor({
      ...ok,
      engine: { ...ok.engine, cache: { ...ok.engine.cache, state: 'WIPED' } },
    });
    expect(list.map(b => b.key)).toEqual(['gate.banner.cacheWiped']);
  });

  it('revoked, wiped cache, amber age, a clock jump and a low (not charging) battery', () => {
    const list = bannersFor({
      ...ok,
      phase: 'REVOKED',
      engine: {
        ...ok.engine,
        cache: { ...ok.engine.cache, state: 'WIPED' },
        ageLevel: 'AMBER',
        clock: { trust: 'JUMP', offsetMs: 0, measuredAt: null },
      },
      battery: { level: 0.15, charging: false },
    });
    // the revoke wiped the data: no "deleted after 7 days offline" banner
    expect(list.map(b => b.key)).toEqual([
      'gate.banner.revoked',
      'gate.banner.ageAmber',
      'gate.banner.clock',
      'gate.banner.batteryLow',
    ]);
    expect(bannersFor({ ...ok, battery: { level: 0.05, charging: true } })).toEqual([]);
  });
});
