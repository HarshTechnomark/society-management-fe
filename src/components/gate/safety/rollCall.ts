/**
 * Roll-call helpers without I/O (spec 27 F12, BR-27-68; module 16 8.29 / 8.30): flats grouped by tower and floor,
 * the answer rules of the gate (Need help needs a note of 5 or more characters) and local answers shown until the
 * next poll confirms them.
 */
import type { GateBroadcast, GateRollUnit, RollStatus } from '@/services/gate/safety.service';

export const ROLL_POLL_MS = 10_000;
export const BANNER_POLL_MS = 15_000;
export const HELP_NOTE_MIN = 5;
export const HELP_NOTE_MAX = 300;

export const helpNoteValid = (note: string) => {
  const n = note.trim().length;
  return n >= HELP_NOTE_MIN && n <= HELP_NOTE_MAX;
};

export interface FloorGroup {
  key: string;
  buildingCode: string | null;
  floor: number | null;
  units: GateRollUnit[];
  safe: number;
  needHelp: number;
}

const collator = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });

/** Tower, then floor (lowest first; no floor last), then flat label. */
export function groupByFloor(units: readonly GateRollUnit[]): FloorGroup[] {
  const map = new Map<string, FloorGroup>();
  for (const u of units) {
    const key = `${u.buildingCode ?? ''}|${u.floor ?? ''}`;
    let g = map.get(key);
    if (!g) {
      g = { key, buildingCode: u.buildingCode, floor: u.floor, units: [], safe: 0, needHelp: 0 };
      map.set(key, g);
    }
    g.units.push(u);
    if (u.status === 'SAFE') g.safe++;
    if (u.status === 'NEED_HELP') g.needHelp++;
  }
  const groups = [...map.values()];
  for (const g of groups) g.units.sort((a, b) => collator.compare(a.unitLabel, b.unitLabel));
  return groups.sort(
    (a, b) =>
      collator.compare(a.buildingCode ?? '', b.buildingCode ?? '') ||
      (a.floor ?? Number.MAX_SAFE_INTEGER) - (b.floor ?? Number.MAX_SAFE_INTEGER),
  );
}

/** Server list with this tablet's answers on top (latest wins, until the server shows them). */
export function withLocal(
  units: readonly GateRollUnit[],
  local: ReadonlyMap<number, RollStatus>,
): GateRollUnit[] {
  if (local.size === 0) return [...units];
  return units.map(u => {
    const s = local.get(u.unitId);
    return s && s !== u.status ? { ...u, status: s } : u;
  });
}

export function countsOf(units: readonly GateRollUnit[]) {
  let safe = 0;
  let needHelp = 0;
  for (const u of units) {
    if (u.status === 'SAFE') safe++;
    else if (u.status === 'NEED_HELP') needHelp++;
  }
  return { safe, needHelp, noResponse: units.length - safe - needHelp, total: units.length };
}

/** Newest first. */
export const sortBroadcasts = (list: readonly GateBroadcast[]) =>
  [...list].sort((a, b) => Date.parse(b.startedAt) - Date.parse(a.startedAt));
