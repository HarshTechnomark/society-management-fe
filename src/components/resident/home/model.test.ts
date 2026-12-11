import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { QUICK_ACTION_KEYS, SEARCH_TYPES, TIP_KEYS } from '@/types/resident';
import {
  allowedQuickActions,
  countdown,
  dayMonth,
  DEFAULT_QUICK_ACTIONS,
  desktopColumn,
  greetingKey,
  greetingPart,
  orderedCards,
  QUICK_ACTIONS,
  timeOf,
} from './model';

const read = (f: string): Record<string, string> =>
  JSON.parse(readFileSync(join(process.cwd(), 'messages', f), 'utf8'));

describe('greeting by time of day (11.5)', () => {
  it.each([
    [4, 'evening'],
    [5, 'morning'],
    [11, 'morning'],
    [12, 'afternoon'],
    [16, 'afternoon'],
    [17, 'evening'],
    [23, 'evening'],
  ])('%i h is %s', (h, part) => expect(greetingPart(h)).toBe(part));

  it('uses the plain greeting without a name', () => {
    expect(greetingKey('morning', true)).toBe('home.greeting.morning');
    expect(greetingKey('evening', false)).toBe('home.greeting.eveningPlain');
  });
});

describe('layout helpers', () => {
  it('orders cards by the layout, without header, layout and hidden cards', () => {
    expect(orderedCards(['header', 'notices', 'dues', 'tips'], ['tips'])).toEqual(['notices', 'dues']);
    expect(orderedCards(undefined)[0]).toBe('dues');
  });

  it('splits the desktop columns as 11.5 says', () => {
    expect(['dues', 'visitors', 'snapshot', 'dailyHelp'].map(k => desktopColumn(k as 'dues'))).toEqual([
      'left',
      'left',
      'left',
      'left',
    ]);
    expect(['notices', 'issues', 'upcoming', 'actions'].map(k => desktopColumn(k as 'dues'))).toEqual([
      'right',
      'right',
      'right',
      'right',
    ]);
  });

  it('keeps only the quick actions whose feature is on (402 fallback)', () => {
    expect(allowedQuickActions(DEFAULT_QUICK_ACTIONS, { dues: true, passes: true })).toEqual([
      'PAY',
      'INVITE_GUEST',
      'GATE_PASS',
    ]);
    expect(allowedQuickActions(DEFAULT_QUICK_ACTIONS, {})).toEqual([]);
  });

  it('has a target for every quick action key', () => {
    expect(Object.keys(QUICK_ACTIONS).sort()).toEqual([...QUICK_ACTION_KEYS].sort());
  });
});

describe('dates and countdown (BR-25-14)', () => {
  it('formats plain dates without a time zone shift and times in the society zone', () => {
    expect(dayMonth('2026-11-10', 'en-IN', 'Asia/Kolkata')).toBe('10 Nov');
    expect(timeOf('2026-10-30T03:44:00.000Z', 'en-IN', 'Asia/Kolkata')).toMatch(/^9:14\sam$/i);
    expect(dayMonth(null, 'en-IN')).toBe('');
  });

  it('counts down to the expiry and stops at zero', () => {
    const now = Date.parse('2026-10-30T04:12:00.000Z');
    expect(countdown('2026-10-30T04:15:00.000Z', now)).toBe('3:00');
    expect(countdown('2026-10-30T04:12:09.000Z', now)).toBe('0:09');
    expect(countdown('2026-10-30T04:11:00.000Z', now)).toBeNull();
  });
});

describe('message keys of part a (11.15)', () => {
  const en = read('en-IN.json');
  const dynamic = [
    ...QUICK_ACTION_KEYS.map(k => `home.quick.${k}`),
    ...TIP_KEYS.flatMap(k => [`tips.${k}.title`, `tips.${k}.text`]),
    ...SEARCH_TYPES.map(k => `search.type.${k}`),
    ...['morning', 'afternoon', 'evening'].flatMap(p => [`home.greeting.${p}`, `home.greeting.${p}Plain`]),
  ];

  it('has every key built at run time in en-IN', () => {
    expect(dynamic.filter(k => !(k in en))).toEqual([]);
  });

  it.each(['hi-IN', 'mr-IN', 'gu-IN'])('%s translates every home, tips and search key', locale => {
    const m = read(`${locale}.json`);
    const mine = Object.keys(en).filter(k => /^(home|tips|search)\./.test(k));
    expect(mine.length).toBeGreaterThan(150);
    expect(mine.filter(k => !m[k])).toEqual([]);
    // machine-written, but never left in English (except brand words)
    expect(mine.filter(k => m[k] === en[k] && !/SOS/.test(en[k]))).toEqual([]);
  });
});
