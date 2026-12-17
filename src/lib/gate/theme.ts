/**
 * Console themes and text size (spec 27 BR-27-56): Auto (day 06:30-18:30 society time, night otherwise), Day, Night
 * and High contrast (default on the gate). Text size Normal / Large (+25 %) / Extra large (+50 %), applied as the
 * root font size so every `rem` scales; layouts reflow 4 → 2 → 1 columns. Preferences are not personal data and are
 * kept in `localStorage` so the first paint already has them (part b may mirror them into `meta`).
 */
import { useSyncExternalStore } from 'react';

export const GATE_THEMES = ['HIGH_CONTRAST', 'AUTO', 'DAY', 'NIGHT'] as const;
export type GateTheme = (typeof GATE_THEMES)[number];
export const TEXT_SIZES = ['NORMAL', 'LARGE', 'XL'] as const;
export type TextSize = (typeof TEXT_SIZES)[number];
/** What `data-gate-theme` gets. */
export type ResolvedTheme = 'day' | 'night' | 'hc';

export const DAY_START_MIN = 6 * 60 + 30;
export const DAY_END_MIN = 18 * 60 + 30;

/** Minutes after local midnight in `timeZone` (society time). */
export function localMinutes(now: number, timeZone = 'Asia/Kolkata'): number {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date(now));
  const h = Number(parts.find(p => p.type === 'hour')?.value ?? 0);
  const m = Number(parts.find(p => p.type === 'minute')?.value ?? 0);
  return h * 60 + m;
}

export const isDayTime = (minutes: number): boolean => minutes >= DAY_START_MIN && minutes < DAY_END_MIN;

export function resolveTheme(theme: GateTheme, minutes: number): ResolvedTheme {
  if (theme === 'HIGH_CONTRAST') return 'hc';
  if (theme === 'DAY') return 'day';
  if (theme === 'NIGHT') return 'night';
  return isDayTime(minutes) ? 'day' : 'night';
}

export const TEXT_SCALE: Record<TextSize, number> = { NORMAL: 1, LARGE: 1.25, XL: 1.5 };
export const TILE_COLUMNS: Record<TextSize, number> = { NORMAL: 4, LARGE: 2, XL: 1 };

/** Root font size in percent (100 % = 16 px). */
export const rootFontPercent = (size: TextSize): string => `${Math.round(TEXT_SCALE[size] * 100)}%`;

// ------------------------------------------------------------------ preferences

export interface GatePrefs {
  theme: GateTheme;
  textSize: TextSize;
  /** Voice prompts (BR-27-58, Settings toggle, default off). */
  voice: boolean;
}
export const DEFAULT_PREFS: GatePrefs = { theme: 'HIGH_CONTRAST', textSize: 'NORMAL', voice: false };
export const PREFS_KEY = 'sa_gate_prefs';

export function parsePrefs(raw: string | null): GatePrefs {
  try {
    const v = JSON.parse(raw ?? '{}') as Partial<GatePrefs>;
    return {
      theme: (GATE_THEMES as readonly string[]).includes(v.theme as string)
        ? (v.theme as GateTheme)
        : DEFAULT_PREFS.theme,
      textSize: (TEXT_SIZES as readonly string[]).includes(v.textSize as string)
        ? (v.textSize as TextSize)
        : DEFAULT_PREFS.textSize,
      voice: v.voice === true,
    };
  } catch {
    return DEFAULT_PREFS;
  }
}

let prefs: GatePrefs | null = null;
const listeners = new Set<() => void>();
function read(): GatePrefs {
  if (prefs) return prefs;
  try {
    prefs = parsePrefs(typeof localStorage !== 'undefined' ? localStorage.getItem(PREFS_KEY) : null);
  } catch {
    prefs = DEFAULT_PREFS;
  }
  return prefs;
}

export const gatePrefs = {
  get: read,
  set(patch: Partial<GatePrefs>) {
    prefs = { ...read(), ...patch };
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
    } catch {
      /* storage blocked: memory only */
    }
    listeners.forEach(l => l());
  },
  subscribe(fn: () => void) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },
  /** Tests. */
  reset() {
    prefs = null;
  },
};

export function useGatePrefs(): GatePrefs {
  return useSyncExternalStore(gatePrefs.subscribe, gatePrefs.get, () => DEFAULT_PREFS);
}
