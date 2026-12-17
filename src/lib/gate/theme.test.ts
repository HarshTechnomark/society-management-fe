import { afterEach, describe, expect, it } from 'vitest';
import { gatePrefs, localMinutes, parsePrefs, resolveTheme, rootFontPercent, TILE_COLUMNS } from './theme';

describe('console theme and text size (BR-27-56)', () => {
  afterEach(() => {
    localStorage.clear();
    gatePrefs.reset();
  });

  it('Auto is day from 06:30 to 18:30 society time', () => {
    expect(resolveTheme('AUTO', 6 * 60 + 29)).toBe('night');
    expect(resolveTheme('AUTO', 6 * 60 + 30)).toBe('day');
    expect(resolveTheme('AUTO', 18 * 60 + 29)).toBe('day');
    expect(resolveTheme('AUTO', 18 * 60 + 30)).toBe('night');
    expect(resolveTheme('HIGH_CONTRAST', 600)).toBe('hc');
    expect(resolveTheme('NIGHT', 600)).toBe('night');
    expect(resolveTheme('DAY', 0)).toBe('day');
  });

  it('reads the local time in the society time zone', () => {
    expect(localMinutes(Date.parse('2026-11-05T01:00:00Z'), 'Asia/Kolkata')).toBe(6 * 60 + 30);
  });

  it('text size in rem steps and column reflow', () => {
    expect(rootFontPercent('NORMAL')).toBe('100%');
    expect(rootFontPercent('LARGE')).toBe('125%');
    expect(rootFontPercent('XL')).toBe('150%');
    expect(TILE_COLUMNS).toEqual({ NORMAL: 4, LARGE: 2, XL: 1 });
  });

  it('defaults to high contrast and keeps valid preferences only', () => {
    expect(parsePrefs(null)).toEqual({ theme: 'HIGH_CONTRAST', textSize: 'NORMAL', voice: false });
    expect(parsePrefs('{"theme":"PINK","textSize":"XL","voice":true}')).toEqual({
      theme: 'HIGH_CONTRAST',
      textSize: 'XL',
      voice: true,
    });
    expect(parsePrefs('not json').theme).toBe('HIGH_CONTRAST');
    gatePrefs.set({ theme: 'NIGHT' });
    gatePrefs.reset();
    expect(gatePrefs.get().theme).toBe('NIGHT');
  });
});
