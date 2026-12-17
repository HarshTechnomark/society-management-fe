/**
 * Gate Logbook (spec 27 F21, 11.2, 7.3 `logbook` store): pure rules, no I/O.
 *
 * Two parts are merged into one list, newest first:
 *   - server rows: `GET /gate/visitors/entries` with all eight statuses, last 7 days, mobiles masked (module 17);
 *   - local rows: the console's own events (outbox items and their copies in the `logbook` store), so deliveries,
 *     staff, keys, patrol and the rest appear even though no server reader lists them (gate-console README 11.2).
 *
 * A local visitor event that the server already shows (applied create, or an applied action on a listed entry) is
 * dropped: the server row is the truth. Everything still waiting to send stays, with its sync state.
 */
import { maskMobile } from '@/lib/gate/engine/pure';
import type { OutboxStatus, OutboxView } from '@/lib/gate/engine.types';
import { ENTRY_STATUSES, type EntryDto, type EntryStatus, type OutboxItemType } from '@/types/gate';

/** Logbook window (spec 27 7.3: `logbook` kept 7 days; module 17 reader floor). */
export const LOGBOOK_DAYS = 7;
export const LOGBOOK_MS = LOGBOOK_DAYS * 24 * 60 * 60 * 1000;

/** Send all eight (gate-console README 11.2); the route's default is the open four. */
export const ALL_ENTRY_STATUSES: EntryStatus[] = [...ENTRY_STATUSES];

export const LOG_KINDS = [
  'VISITOR',
  'DELIVERY',
  'STAFF',
  'KEY',
  'PATROL',
  'INCIDENT',
  'SOS',
  'SHIFT',
  'PARKING',
  'OTHER',
] as const;
export type LogKind = (typeof LOG_KINDS)[number];

const KIND_OF: Record<OutboxItemType, LogKind> = {
  VISITOR_ENTRY_CREATE: 'VISITOR',
  VISITOR_ENTRY_DECISION: 'VISITOR',
  VISITOR_ENTRY_CHECK_IN: 'VISITOR',
  VISITOR_ENTRY_EXIT: 'VISITOR',
  VISITOR_ENTRY_CANCEL: 'VISITOR',
  PASS_ADMIT: 'VISITOR',
  DELIVERY_RECEIVE: 'DELIVERY',
  DELIVERY_COLLECT: 'DELIVERY',
  DELIVERY_RETURN: 'DELIVERY',
  PATROL_SCAN: 'PATROL',
  INCIDENT_CREATE: 'INCIDENT',
  SOS_RAISE: 'SOS',
  SOS_ACK: 'SOS',
  SOS_RESOLVE: 'SOS',
  KEY_ISSUE: 'KEY',
  KEY_RETURN: 'KEY',
  SHIFT_END: 'SHIFT',
  STAFF_ENTRY: 'STAFF',
  BUILDING_ISSUE: 'OTHER',
  GUEST_PARKING_CHECK_OUT: 'PARKING',
  PARKING_VIOLATION: 'PARKING',
  EMERGENCY_RESPONSE: 'SOS',
};
export const kindOf = (type: OutboxItemType): LogKind => KIND_OF[type] ?? 'OTHER';

/**
 * What a local event keeps for the logbook (sealed in the `logbook` store, id = `clientEventId`). Only display
 * fields: a masked mobile, never a code or PIN.
 */
export interface LocalLogEntry {
  clientEventId: string;
  type: OutboxItemType;
  status: OutboxStatus;
  at: string;
  name: string | null;
  unitIds: number[];
  mobileMasked: string | null;
  /** Last 4 digits of the mobile, for search by the number the visitor reads out (never the full number). */
  mobileLast4?: string | null;
  detail: string | null;
  resultCode: string | null;
  targetId: number | null;
  resultEntityId: number | null;
  recordedByUserId: number | null;
}

/** One row of the merged list. */
export interface LogbookItem {
  /** `entry:<id>` for server rows, the `clientEventId` for local ones (spec 7.3). */
  id: string;
  source: 'server' | 'local';
  kind: LogKind;
  /** Server rows: `ENTRY`; local rows: the outbox type. */
  type: OutboxItemType | 'ENTRY';
  /** Server rows: the entry status; local rows: the outbox status. */
  status: string;
  at: string;
  name: string | null;
  unitLabel: string | null;
  mobileMasked: string | null;
  /** Local rows: last 4 digits of the mobile (search); server rows: null (the server searches). */
  mobileLast4: string | null;
  detail: string | null;
  entryId: number | null;
  resultCode: string | null;
}

const str = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null);

/** The display copy of an outbox item (no full mobile, no codes, no tokens). */
export function localEntryOf(v: OutboxView): LocalLogEntry {
  const p = v.payload ?? {};
  const unitIds = Array.isArray(p.unitIds)
    ? (p.unitIds as unknown[]).filter((x): x is number => typeof x === 'number')
    : typeof p.unitId === 'number'
      ? [p.unitId]
      : [];
  const mobile = str(p.mobile) ?? str(p.issuedToMobile);
  return {
    clientEventId: v.clientEventId,
    type: v.type,
    status: v.status,
    at: v.deviceRecordedAt,
    name:
      str(p.name) ??
      str(p.recipientName) ??
      str(p.collectedByName) ??
      str(p.issuedToName) ??
      str(p.personName) ??
      str(p.title),
    unitIds,
    mobileMasked: mobile ? (mobile.includes('X') ? mobile : maskMobile(mobile)) : null,
    mobileLast4: mobile && !mobile.includes('X') ? mobile.replace(/\D/g, '').slice(-4) || null : null,
    detail:
      str(p.courierName) ??
      str(p.keyLabel) ??
      str(p.purpose) ??
      str(p.vehicleNumber) ??
      str(p.category) ??
      str(p.direction) ??
      null,
    resultCode: v.resultCode,
    targetId: v.targetId ?? null,
    resultEntityId: v.resultEntityId,
    recordedByUserId: v.recordedByUserId,
  };
}

export function serverItemOf(e: EntryDto): LogbookItem {
  return {
    id: `entry:${e.id}`,
    source: 'server',
    kind: 'VISITOR',
    type: 'ENTRY',
    status: e.status,
    at: e.checkedOutAt ?? e.checkedInAt ?? e.createdAt,
    name: e.visitor?.name ?? null,
    unitLabel: e.unitLabel,
    mobileMasked: e.visitor?.mobileMasked ?? null,
    mobileLast4: null,
    detail: e.purpose ?? e.vehicleNumber ?? null,
    entryId: e.id,
    resultCode: e.syncConflict ?? null,
  };
}

export function localItemOf(l: LocalLogEntry, unitLabel: (id: number) => string | null): LogbookItem {
  return {
    id: l.clientEventId,
    source: 'local',
    kind: kindOf(l.type),
    type: l.type,
    status: l.status,
    at: l.at,
    name: l.name,
    unitLabel: l.unitIds.map(unitLabel).filter(Boolean).join(', ') || null,
    mobileMasked: l.mobileMasked,
    mobileLast4: l.mobileLast4 ?? null,
    detail: l.detail,
    entryId: l.type.startsWith('VISITOR_ENTRY_') ? (l.targetId ?? l.resultEntityId) : null,
    resultCode: l.resultCode,
  };
}

/** Outbox states the server has seen (the event reached it). */
const REACHED = new Set<OutboxStatus>(['APPLIED', 'CONFLICT', 'SUPERSEDED']);
/** Not shown at all: the guard threw it away. */
const HIDDEN = new Set<OutboxStatus>(['DISCARDED']);

/**
 * Merge, newest first. A local visitor event is dropped when the server list already has its entry and the event
 * reached the server; the same `clientEventId` twice keeps the newer copy (outbox over stored copy).
 */
export function mergeLogbook(
  server: readonly EntryDto[],
  local: readonly LocalLogEntry[],
  unitLabel: (id: number) => string | null = () => null,
): LogbookItem[] {
  const entryIds = new Set(server.map(e => e.id));
  const seen = new Set<string>();
  const out: LogbookItem[] = [];
  for (const e of server) {
    const id = `entry:${e.id}`;
    if (seen.has(id)) continue;
    seen.add(id);
    out.push(serverItemOf(e));
  }
  for (const l of local) {
    if (seen.has(l.clientEventId) || HIDDEN.has(l.status)) continue;
    const entity =
      l.type === 'VISITOR_ENTRY_CREATE' || l.type === 'PASS_ADMIT'
        ? l.resultEntityId
        : l.type.startsWith('VISITOR_ENTRY_')
          ? l.targetId
          : null;
    if (entity !== null && entryIds.has(entity) && REACHED.has(l.status)) continue;
    seen.add(l.clientEventId);
    out.push(localItemOf(l, unitLabel));
  }
  return out.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}

/** Newest copy per id (the outbox is newer than the stored copy). */
export function newestLocal(...lists: (readonly LocalLogEntry[])[]): LocalLogEntry[] {
  const m = new Map<string, LocalLogEntry>();
  for (const list of lists) for (const l of list) m.set(l.clientEventId, l);
  return [...m.values()];
}

// ------------------------------------------------------------------ filters

/** Status filter: entry statuses for server rows, plus the sync states of local rows. */
export type LogStatusFilter = EntryStatus | 'WAITING_TO_SEND' | 'FAILED' | 'ALL';
export interface LogFilter {
  kind: LogKind | 'ALL';
  status: LogStatusFilter;
  /** `YYYY-MM-DD` in the society timezone, or `ALL`. */
  day: string;
  q: string;
}
export const EMPTY_FILTER: LogFilter = { kind: 'ALL', status: 'ALL', day: 'ALL', q: '' };

const QUEUED = new Set(['PENDING', 'SENDING', 'HELD']);
const FAILED = new Set(['REJECTED', 'EXPIRED']);

/** `YYYY-MM-DD` of an instant in `tz`. */
export function localDay(iso: string, tz: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    numberingSystem: 'latn',
  }).format(d);
}

/** The last `LOGBOOK_DAYS` days, today first. */
export function lastDays(now: number, tz: string, n = LOGBOOK_DAYS): string[] {
  const out: string[] = [];
  for (let i = 0; i < n + 1 && out.length < n; i++) {
    const d = localDay(new Date(now - i * 86_400_000).toISOString(), tz);
    if (!out.includes(d)) out.push(d);
  }
  return out;
}

/** `+05:30` style offset of `tz` at `iso`. */
export function tzOffset(iso: string, tz: string): string {
  const part = new Intl.DateTimeFormat('en-US', { timeZone: tz, timeZoneName: 'longOffset' })
    .formatToParts(new Date(iso))
    .find(p => p.type === 'timeZoneName')?.value;
  const m = part?.match(/GMT([+-]\d{2}):?(\d{2})?/);
  return m ? `${m[1]}:${m[2] ?? '00'}` : '+00:00';
}

/** `from` / `to` (ISO with offset) of a society day, for the server query. */
export function dayRange(day: string, tz: string): { from: string; to: string } {
  const off = tzOffset(`${day}T12:00:00Z`, tz);
  return { from: `${day}T00:00:00.000${off}`, to: `${day}T23:59:59.999${off}` };
}

/** Lowercase digits-and-letters text for search. */
const norm = (s: string | null | undefined) => (s ?? '').toLowerCase();

/**
 * `serverSearched`: the server rows were fetched with this filter's `q` (module 17 searches name, full mobile and
 * pass code), so they are not searched again here: their masked mobile shows only 3 digits and a search by the
 * last 4 would drop every row (browser test B2). Stored rows (offline) are searched here.
 */
export function matchesFilter(
  item: LogbookItem,
  f: LogFilter,
  tz: string,
  opts: { serverSearched?: boolean } = {},
): boolean {
  if (f.kind !== 'ALL' && item.kind !== f.kind) return false;
  if (f.day !== 'ALL' && localDay(item.at, tz) !== f.day) return false;
  if (f.status !== 'ALL') {
    if (f.status === 'WAITING_TO_SEND') {
      if (item.source !== 'local' || !QUEUED.has(item.status)) return false;
    } else if (f.status === 'FAILED') {
      if (item.source !== 'local' || !FAILED.has(item.status)) return false;
    } else if (item.source !== 'server' || item.status !== f.status) return false;
  }
  const q = f.q.trim().toLowerCase();
  if (q.length >= 2 && !(item.source === 'server' && opts.serverSearched)) {
    const digits = q.replace(/\D/g, '');
    const hay = [item.name, item.unitLabel, item.detail].map(norm).join(' ');
    const mobileHit =
      digits.length >= 2 &&
      digits === q.replace(/[\s-]/g, '') &&
      ((item.mobileLast4 ?? '').endsWith(digits) ||
        (item.mobileMasked ?? '').replace(/\D/g, '').endsWith(digits));
    if (!hay.includes(q) && !mobileHit) return false;
  }
  return true;
}

export const applyFilter = (
  items: readonly LogbookItem[],
  f: LogFilter,
  tz: string,
  opts: { serverSearched?: boolean } = {},
) => items.filter(i => matchesFilter(i, f, tz, opts));

/** True when the server part can answer this filter (it holds only visitor entries). */
export const wantsServer = (f: LogFilter) =>
  (f.kind === 'ALL' || f.kind === 'VISITOR') && f.status !== 'WAITING_TO_SEND' && f.status !== 'FAILED';
