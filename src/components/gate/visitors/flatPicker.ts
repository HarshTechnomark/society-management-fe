/**
 * Flat picker data (BR-27-60): tower tiles, then floor rows, then flat buttons. Bootstrap units carry `buildingId`,
 * `floor` and `label` but no building name, so the tower name is the label part before the flat number (`A-1203`
 * → `A`), or "Tower N" when the labels have no prefix.
 */
import type { BootstrapUnit } from '@/types/gate';

export interface FloorRow {
  key: string;
  floor: number | null;
  units: BootstrapUnit[];
}
export interface Tower {
  key: string;
  /** Prefix taken from the labels, or null (the screen then shows "Tower N"). */
  name: string | null;
  index: number;
  count: number;
  floors: FloorRow[];
}

const collator = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });
export const compareLabels = (a: string, b: string): number => collator.compare(a, b);

/** `A-1203` → `A`; `Tower B 402` → `Tower B`; `1203` → null. */
export function labelPrefix(label: string): string | null {
  const m = /^(.*\S)[\s/-]+[^\s/-]+$/.exec(label.trim());
  return m ? m[1] : null;
}

function commonName(units: BootstrapUnit[]): string | null {
  const counts = new Map<string, number>();
  for (const u of units) {
    const p = labelPrefix(u.label);
    if (p) counts.set(p, (counts.get(p) ?? 0) + 1);
  }
  let best: string | null = null;
  let n = 0;
  for (const [k, c] of counts)
    if (c > n) {
      best = k;
      n = c;
    }
  return best && n * 2 >= units.length ? best : null;
}

/** Groups units by building, then floor (lowest first; unknown floor last), flats in natural label order. */
export function groupUnits(units: readonly BootstrapUnit[]): Tower[] {
  const byBuilding = new Map<string, BootstrapUnit[]>();
  for (const u of units) {
    const key = u.buildingId === null ? 'none' : String(u.buildingId);
    const list = byBuilding.get(key);
    if (list) list.push(u);
    else byBuilding.set(key, [u]);
  }
  const towers = [...byBuilding.entries()].map(([key, list]) => {
    const floors = new Map<string, FloorRow>();
    for (const u of list) {
      const fk = u.floor === null ? 'none' : String(u.floor);
      const row = floors.get(fk) ?? { key: fk, floor: u.floor, units: [] };
      row.units.push(u);
      floors.set(fk, row);
    }
    const rows = [...floors.values()].sort((a, b) =>
      a.floor === null ? 1 : b.floor === null ? -1 : a.floor - b.floor,
    );
    rows.forEach(r => r.units.sort((a, b) => compareLabels(a.label, b.label)));
    return { key, name: commonName(list), index: 0, count: list.length, floors: rows };
  });
  towers.sort((a, b) =>
    a.key === 'none'
      ? 1
      : b.key === 'none'
        ? -1
        : compareLabels(a.name ?? a.key, b.name ?? b.key) || Number(a.key) - Number(b.key),
  );
  towers.forEach((t, i) => (t.index = i + 1));
  return towers;
}

/** Flats whose label contains the typed text (spaces and `-` ignored), natural order, at most `limit`. */
export function searchUnits(units: readonly BootstrapUnit[], q: string, limit = 24): BootstrapUnit[] {
  const norm = (s: string) => s.toUpperCase().replace(/[\s/-]/g, '');
  const want = norm(q);
  if (!want) return [];
  return units
    .filter(u => norm(u.label).includes(want))
    .sort((a, b) => {
      const ea = norm(a.label) === want ? 0 : norm(a.label).endsWith(want) ? 1 : 2;
      const eb = norm(b.label) === want ? 0 : norm(b.label).endsWith(want) ? 1 : 2;
      return ea - eb || compareLabels(a.label, b.label);
    })
    .slice(0, limit);
}

/** First and last row to render for a scroll position (windowing for 2,000 flats). */
export function visibleRows(input: {
  scrollTop: number;
  viewport: number;
  rowHeight: number;
  total: number;
  overscan?: number;
}): { start: number; end: number } {
  const over = input.overscan ?? 4;
  const viewport = input.viewport > 0 ? input.viewport : input.rowHeight * 12;
  const start = Math.max(0, Math.floor(input.scrollTop / input.rowHeight) - over);
  const end = Math.min(input.total, Math.ceil((input.scrollTop + viewport) / input.rowHeight) + over);
  return { start, end };
}
