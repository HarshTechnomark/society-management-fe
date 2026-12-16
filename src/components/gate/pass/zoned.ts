/** Society-time helpers for the offline pass rules (BR-27-47 runs module 17 BR-17-31 in the society timezone). */

const formatters = new Map<string, Intl.DateTimeFormat>();
function fmt(tz: string): Intl.DateTimeFormat {
  let f = formatters.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      weekday: 'short',
      numberingSystem: 'latn',
    });
    formatters.set(tz, f);
  }
  return f;
}

interface Parts {
  y: number;
  mo: number;
  d: number;
  h: number;
  mi: number;
  s: number;
  wd: number;
}
const WD: Record<string, number> = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 };

export function zonedParts(ms: number, tz: string): Parts {
  const out: Record<string, string> = {};
  for (const p of fmt(tz).formatToParts(new Date(ms))) out[p.type] = p.value;
  return {
    y: Number(out.year),
    mo: Number(out.month),
    d: Number(out.day),
    h: Number(out.hour) % 24,
    mi: Number(out.minute),
    s: Number(out.second),
    wd: WD[out.weekday] ?? 1,
  };
}

const pad = (n: number) => String(n).padStart(2, '0');

/** `YYYY-MM-DD` in the zone. */
export function zonedDate(ms: number, tz: string): string {
  const p = zonedParts(ms, tz);
  return `${p.y}-${pad(p.mo)}-${pad(p.d)}`;
}
/** Minutes since local midnight, with seconds as a fraction. */
export function zonedMinutes(ms: number, tz: string): number {
  const p = zonedParts(ms, tz);
  return p.h * 60 + p.mi + p.s / 60;
}
/** ISO weekday, 1 = Monday. */
export const zonedWeekday = (ms: number, tz: string): number => zonedParts(ms, tz).wd;

function offsetMs(ms: number, tz: string): number {
  const p = zonedParts(ms, tz);
  return Date.UTC(p.y, p.mo - 1, p.d, p.h, p.mi, p.s) - Math.floor(ms / 1000) * 1000;
}

/** The instant of a local date and `HH:MM[:SS]` in the zone. */
export function zonedToUtc(date: string, time: string, tz: string): number {
  const [y, mo, d] = date.split('-').map(Number);
  const [h, mi, s = 0] = time.split(':').map(Number);
  const guess = Date.UTC(y, mo - 1, d, h, mi, s);
  const first = guess - offsetMs(guess, tz);
  return guess - offsetMs(first, tz);
}

export const hhmmToMinutes = (t: string): number => {
  const [h, m] = t.split(':').map(Number);
  return h * 60 + m;
};
