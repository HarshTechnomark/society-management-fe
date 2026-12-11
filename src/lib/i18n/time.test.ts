import { describe, expect, it } from 'vitest';
import { timeFormat } from './time';

describe('times in every app language', () => {
  it('writes am / pm the same way with Latin digits in en, hi, mr and gu', () => {
    const d = new Date('2026-12-11T07:05:00Z');
    const out = ['en-IN', 'hi-IN', 'mr-IN', 'gu-IN'].map(l =>
      timeFormat(l, { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Asia/Kolkata' }).format(d),
    );
    for (const s of out) expect(s).toMatch(/^12:35\s?pm$/);
  });
});
