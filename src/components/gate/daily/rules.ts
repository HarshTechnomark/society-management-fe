/**
 * Pure rules of the 27.5 daily work screens (no React, no I/O), unit-tested in `rules.test.ts`.
 */
import type { VehicleCacheItem } from '@/lib/gate/engine/net';
import type { OutboxView } from '@/lib/gate/engine.types';
import type { DeliveryRow, GateNotice, KeyEntry, StaffPerson } from './types';

const DAY_MS = 24 * 60 * 60 * 1000;

// ------------------------------------------------------------------ couriers (BR-27-60)

/** The default courier tiles (spec BR-27-60), shown after the society's own most used couriers. */
export const DEFAULT_COURIERS = [
  'Amazon',
  'Flipkart',
  'Swiggy',
  'Zomato',
  'Blinkit',
  'Zepto',
  'BigBasket',
  'Other',
] as const;

export interface CourierUse {
  name: string;
  at: number;
}
export const COURIER_HISTORY_MAX = 300;
const COURIER_TILES = 8;

const courierKey = (n: string) => n.trim().toLowerCase();

/**
 * Courier tiles: couriers of the local deliveries of the last 30 days, most used first (ties: most recent), then the
 * default list, without duplicates (case-insensitive), at most 8 named tiles plus "Other" last.
 */
export function courierTiles(history: readonly CourierUse[], now: number): string[] {
  const since = now - 30 * DAY_MS;
  const stats = new Map<string, { name: string; count: number; last: number }>();
  for (const h of history) {
    if (h.at < since || h.at > now + DAY_MS) continue;
    const name = h.name.trim();
    if (!name || courierKey(name) === 'other') continue;
    const s = stats.get(courierKey(name));
    if (s) {
      s.count += 1;
      if (h.at >= s.last) {
        s.last = h.at;
        s.name = name;
      }
    } else stats.set(courierKey(name), { name, count: 1, last: h.at });
  }
  const used = [...stats.values()].sort((a, b) => b.count - a.count || b.last - a.last).map(s => s.name);
  const out: string[] = [];
  const seen = new Set<string>();
  for (const n of [...used, ...DEFAULT_COURIERS.filter(d => d !== 'Other')]) {
    if (seen.has(courierKey(n))) continue;
    seen.add(courierKey(n));
    out.push(n);
    if (out.length === COURIER_TILES) break;
  }
  return [...out, 'Other'];
}

/** Adds one use and keeps the newest `COURIER_HISTORY_MAX` uses of the last 30 days. */
export function addCourierUse(history: readonly CourierUse[], name: string, now: number): CourierUse[] {
  const since = now - 30 * DAY_MS;
  return [{ name: name.trim(), at: now }, ...history.filter(h => h.at >= since)].slice(
    0,
    COURIER_HISTORY_MAX,
  );
}

// ------------------------------------------------------------------ parcels at the gate

const OPEN = ['PENDING', 'SENDING', 'HELD'];
const LIVE = [...OPEN, 'APPLIED', 'CONFLICT'];

/** A parcel row: a server row (`id`) or a receive recorded on this tablet and not sent yet (`clientEventId`). */
export interface ParcelRow {
  key: string;
  id: number | null;
  clientEventId: string | null;
  unitLabel: string;
  courierName: string;
  recipientName: string | null;
  packageCount: number;
  shelfLabel: string | null;
  isPerishable: boolean;
  receivedAt: string;
  codeLocked: boolean;
  /** Recorded on this tablet, not on the server yet. */
  local: boolean;
}

/**
 * Parcels at the gate: the server list (or its stored copy) plus receives still in the outbox, minus parcels with a
 * collect or return recorded here (sent or not). `since`: when the server list was read; receives applied after it
 * are not in it yet.
 */
export function mergeParcels(input: {
  server: readonly DeliveryRow[];
  outbox: readonly OutboxView[];
  unitLabels: ReadonlyMap<number, string>;
  since: number | null;
}): ParcelRow[] {
  const { server, outbox, unitLabels, since } = input;
  const gone = new Set<string>();
  for (const o of outbox) {
    if (o.type !== 'DELIVERY_COLLECT' && o.type !== 'DELIVERY_RETURN') continue;
    if (!LIVE.includes(o.status)) continue;
    if (o.targetId) gone.add(`d:${o.targetId}`);
    if (o.targetClientEventId) gone.add(`c:${o.targetClientEventId}`);
  }
  const rows: ParcelRow[] = server
    .filter(d => d.status === 'AT_GATE' && !gone.has(`d:${d.id}`))
    .map(d => ({
      key: `d:${d.id}`,
      id: d.id,
      clientEventId: null,
      unitLabel: d.unitLabel,
      courierName: d.courierName,
      recipientName: d.recipientName,
      packageCount: d.packageCount,
      shelfLabel: d.shelfLabel,
      isPerishable: d.isPerishable,
      receivedAt: d.receivedAt,
      codeLocked: d.codeLocked,
      local: false,
    }));
  const known = new Set(server.map(d => d.id));
  for (const o of outbox) {
    if (o.type !== 'DELIVERY_RECEIVE') continue;
    const applied = o.status === 'APPLIED' || o.status === 'CONFLICT';
    if (!OPEN.includes(o.status) && !applied) continue;
    if (gone.has(`c:${o.clientEventId}`)) continue;
    if (applied) {
      // applied after the list was read: show it until the next read has it
      if (!o.resultEntityId || known.has(o.resultEntityId) || gone.has(`d:${o.resultEntityId}`)) continue;
      if (since !== null && Date.parse(o.deviceRecordedAt) < since) continue;
    }
    const p = o.payload;
    const unitId = typeof p.unitId === 'number' ? p.unitId : null;
    rows.push({
      key: applied ? `d:${o.resultEntityId}` : `c:${o.clientEventId}`,
      id: applied ? o.resultEntityId : null,
      clientEventId: applied ? null : o.clientEventId,
      unitLabel: (unitId !== null && unitLabels.get(unitId)) || '–',
      courierName: String(p.courierName ?? ''),
      recipientName: typeof p.recipientName === 'string' ? p.recipientName : null,
      packageCount: typeof p.packageCount === 'number' ? p.packageCount : 1,
      shelfLabel: typeof p.shelfLabel === 'string' ? p.shelfLabel : null,
      isPerishable: p.isPerishable === true,
      receivedAt: o.deviceRecordedAt,
      codeLocked: false,
      local: !applied,
    });
  }
  return rows.sort((a, b) => b.receivedAt.localeCompare(a.receivedAt));
}

/** The 4-digit collect code (module 17). */
export const isCollectCode = (s: string): boolean => /^\d{4}$/.test(s);

/** `collectedByName` 2-120 characters after trimming. */
export const validName = (s: string, min = 2, max = 120): boolean => {
  const n = s.trim().length;
  return n >= min && n <= max;
};

// ------------------------------------------------------------------ keys out

export interface KeyRow {
  key: string;
  id: number | null;
  clientEventId: string | null;
  keyLabel: string;
  keyTag: string;
  issuedToName: string;
  issuedToMobile: string | null;
  unitLabel: string | null;
  dueBackAt: string;
  overdue: boolean;
  local: boolean;
}

/** Keys out: server rows plus issues still in the outbox, minus keys with a return recorded here. */
export function mergeKeys(input: {
  server: readonly KeyEntry[];
  outbox: readonly OutboxView[];
  now: number;
}): KeyRow[] {
  const { server, outbox, now } = input;
  const back = new Set<string>();
  for (const o of outbox)
    if (o.type === 'KEY_RETURN' && LIVE.includes(o.status)) {
      if (o.targetId) back.add(`k:${o.targetId}`);
      if (o.targetClientEventId) back.add(`c:${o.targetClientEventId}`);
    }
  const rows: KeyRow[] = server
    .filter(k => k.status === 'OUT' && !back.has(`k:${k.id}`))
    .map(k => ({
      key: `k:${k.id}`,
      id: k.id,
      clientEventId: null,
      keyLabel: k.keyLabel,
      keyTag: k.keyTag,
      issuedToName: k.issuedToName,
      issuedToMobile: k.issuedToMobile,
      unitLabel: k.unitLabel,
      dueBackAt: k.dueBackAt,
      overdue: k.overdue,
      local: false,
    }));
  const known = new Set(server.map(k => k.id));
  for (const o of outbox) {
    if (o.type !== 'KEY_ISSUE' || !OPEN.includes(o.status) || back.has(`c:${o.clientEventId}`)) continue;
    if (o.resultEntityId && known.has(o.resultEntityId)) continue;
    const p = o.payload;
    const due = String(p.dueBackAt ?? '');
    rows.push({
      key: `c:${o.clientEventId}`,
      id: null,
      clientEventId: o.clientEventId,
      keyLabel: String(p.keyLabel ?? ''),
      keyTag: String(p.keyTag ?? ''),
      issuedToName: String(p.issuedToName ?? ''),
      issuedToMobile: null,
      unitLabel: null,
      dueBackAt: due,
      overdue: !!due && Date.parse(due) < now,
      local: true,
    });
  }
  return rows;
}

/** `KEY-12` style tag: 1-20 letters, digits and dashes, upper-cased (module 17). */
export function normaliseKeyTag(s: string): string | null {
  const v = s.trim().toUpperCase().replace(/\s+/g, '-');
  return /^[A-Z0-9-]{1,20}$/.test(v) ? v : null;
}

/** Due back after `hours` from `now`, within module 17's 15 minutes … 30 days. */
export const dueBackAt = (now: number, hours: number): string =>
  new Date(now + Math.min(Math.max(hours, 0.25), 24 * 30) * 3_600_000).toISOString();

// ------------------------------------------------------------------ staff and help (BR-27-17, BR-27-52)

/** Offline search over cached cards: name prefix (any word) or the last 4 digits seen online. */
export function searchStaffCards<T extends StaffPerson>(cards: readonly T[], q: string): T[] {
  const s = q.trim().toLowerCase();
  if (s.length < 2) return [];
  if (/^\d{4}$/.test(s)) return cards.filter(c => c.last4 === s || (c.mobile ?? '').endsWith(s));
  return cards.filter(c => {
    const n = c.name.toLowerCase();
    return n.startsWith(s) || n.split(/\s+/).some(w => w.startsWith(s));
  });
}

export type InsideState = 'INSIDE' | 'OUTSIDE' | 'UNKNOWN';

/**
 * BR-27-52 IN before OUT, for people the console knows about: the last STAFF_ENTRY recorded on this tablet for the
 * person (not rejected or discarded) wins over the card; a card read from the server gives the starting point; a
 * stale or cached card with no local event is UNKNOWN (the server decides).
 */
export function insideState(
  card: Pick<StaffPerson, 'personType' | 'personId' | 'insideNow' | 'seenAt' | 'stale'>,
  outbox: readonly OutboxView[],
  cardFromServer: boolean,
): InsideState {
  const mine = outbox
    .filter(
      o =>
        o.type === 'STAFF_ENTRY' &&
        o.payload.personType === card.personType &&
        o.payload.personId === card.personId &&
        LIVE.includes(o.status) &&
        // a fresh server card already shows events applied before it was read; queued ones always count
        (!cardFromServer ||
          OPEN.includes(o.status) ||
          card.seenAt === undefined ||
          Date.parse(o.deviceRecordedAt) >= card.seenAt),
    )
    .sort((a, b) => a.seq - b.seq);
  const last = mine[mine.length - 1];
  if (last) return last.payload.direction === 'IN' ? 'INSIDE' : 'OUTSIDE';
  if (cardFromServer && !card.stale) return card.insideNow ? 'INSIDE' : 'OUTSIDE';
  return 'UNKNOWN';
}

/** Which directions the guard may record now. */
export const allowedDirections = (s: InsideState): { in: boolean; out: boolean } => ({
  in: s !== 'INSIDE',
  out: s !== 'OUTSIDE',
});

// ------------------------------------------------------------------ vehicles (BR-27-16)

/** Upper case letters and digits only (`mh 12-ab 1234` → `MH12AB1234`). */
export const normalisePlate = (s: string): string => s.toUpperCase().replace(/[^A-Z0-9]/g, '');

/**
 * Cached vehicles matching the typed text: exact number first, then numbers ending with it, then numbers containing
 * it. Needs at least 3 characters. At most `limit` rows.
 */
export function searchVehicles(
  items: readonly VehicleCacheItem[],
  q: string,
  limit = 20,
): VehicleCacheItem[] {
  const s = normalisePlate(q);
  if (s.length < 3) return [];
  const exact: VehicleCacheItem[] = [];
  const ends: VehicleCacheItem[] = [];
  const has: VehicleCacheItem[] = [];
  for (const v of items) {
    const r = normalisePlate(v.regNo ?? '');
    if (!r) continue;
    if (r === s) exact.push(v);
    else if (r.endsWith(s)) ends.push(v);
    else if (r.includes(s)) has.push(v);
  }
  return [...exact, ...ends, ...has].slice(0, limit);
}

/** BR-27-16: "Data may be outdated" after 24 hours without a successful vehicle refresh. */
export const vehiclesOutdated = (vehiclesAt: number | null, now: number): boolean =>
  vehiclesAt === null || now - vehiclesAt >= DAY_MS;

// ------------------------------------------------------------------ notices, amenity

/** Pinned first, then newest; at most 20 (F20). */
export const sortNotices = (list: readonly GateNotice[]): GateNotice[] =>
  [...list]
    .sort(
      (a, b) =>
        Number(b.isPinned) - Number(a.isPinned) || b.publishedAt.localeCompare(a.publishedAt) || b.id - a.id,
    )
    .slice(0, 20);

/** A scanned booking QR: the 32-character token alone or at the end of a link (module 18). */
export function amenityToken(text: string): string | null {
  const m = /([A-Z2-7]{32})\s*$/.exec(text.trim().toUpperCase());
  return m ? m[1] : null;
}

/** `BKG/2026-27/000123` (module 18 booking number, BE rule `^BKG/\d{4}-\d{2}/\d{4,8}$`), upper-cased. */
export function normaliseBookingNo(s: string): string | null {
  const v = s.trim().toUpperCase().replace(/\s+/g, '');
  return /^BKG\/\d{4}-\d{2}\/\d{4,8}$/.test(v) ? v : null;
}

/** Gate pass code of a move: 8 characters, case-insensitive (module 09). */
export function normaliseMoveCode(s: string): string | null {
  const v = s.trim().toUpperCase().replace(/\s+/g, '');
  return /^[A-Z0-9]{8}$/.test(v) ? v : null;
}
