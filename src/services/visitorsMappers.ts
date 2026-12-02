/**
 * Response mapping for the module 17 admin visitor calls (spec 8.2, 8.7.4, 8.10, 8.11). Every assumption about a
 * response shape the spec does not print lives here:
 * - lists come as `data: []` with `pagination`, or as `data: { items, pagination }`;
 * - an entry's gate may be `entryGate: { id, name }` or a flat `entryGateName`; the visitor may be nested or flat;
 * - `timeline` items take `at` (or `createdAt`), `label` (or `event`/`action`), `byName`, `note`;
 * - a pass may carry `daysOfWeek` as names (`MON`) or as the stored bitmask (Mon = 1 … Sun = 64);
 * - a delivery may lack `ageHours`, which is then worked out from `receivedAt`;
 * - the photo URL comes as `{ url, expiresAt }` (or a plain string); only `url` is used, the drawer loads it on open;
 * - a mobile reveal comes as `{ mobile }`, `null` when the visitor was anonymised.
 */
import type {
  BlacklistEntry,
  Delivery,
  EntryStatus,
  GuardOnDuty,
  LatestInside,
  NamedRef,
  OpenSos,
  Paged,
  TimelineEvent,
  VisitorEntry,
  VisitorEntryDetail,
  VisitorPass,
  VisitorSummary,
  VisitorType,
  Weekday,
} from '@/types/visitors';

type Obj = Record<string, unknown>;
export const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {});
export const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
export const num = (v: unknown, d = 0): number => {
  const n = typeof v === 'string' && v.trim() !== '' ? Number(v) : v;
  return typeof n === 'number' && Number.isFinite(n) ? n : d;
};
export const numOrNull = (v: unknown): number | null => (v == null || v === '' ? null : num(v));
export const str = (v: unknown, d = ''): string => (typeof v === 'string' ? v : v == null ? d : String(v));
export const strOrNull = (v: unknown): string | null => (v == null || v === '' ? null : String(v));
export const bool = (v: unknown): boolean => v === true || v === 1 || v === '1' || v === 'true';

/** `{ id, name }`, or null; also accepts a flat name (`fallbackName`). */
export function named(v: unknown, fallbackName?: unknown, fallbackId?: unknown): NamedRef | null {
  const o = obj(v);
  if (o.id != null || o.name != null) return { id: num(o.id), name: str(o.name) };
  if (fallbackName != null && fallbackName !== '') return { id: num(fallbackId), name: str(fallbackName) };
  return null;
}

/** Rows and paging from either list shape. */
export function paged<T>(
  data: unknown,
  pagination: { total?: number; totalPages?: number } | undefined,
  map: (raw: unknown) => T,
): Paged<T> {
  const rows = Array.isArray(data) ? data : arr(obj(data).items);
  const p = Array.isArray(data)
    ? pagination
    : ((obj(data).pagination as { total?: number; totalPages?: number } | undefined) ?? pagination);
  return {
    items: rows.map(map),
    total: num(p?.total, rows.length),
    totalPages: Math.max(1, num(p?.totalPages, 1)),
  };
}

export function mapTimeline(v: unknown): TimelineEvent[] {
  return arr(v).map(raw => {
    const t = obj(raw);
    return {
      at: str(t.at ?? t.createdAt ?? t.time),
      label: str(t.label ?? t.event ?? t.action ?? t.type),
      byName: strOrNull(t.byName ?? t.actorName),
      note: strOrNull(t.note ?? t.reason),
    };
  });
}

const APPROVED_VIA: Record<string, string> = {
  APP: 'Web push',
  WHATSAPP: 'WhatsApp',
  PHONE_CALL: 'Phone call',
  PASS: 'Pre-approved',
  GUARD_DISCRETION: 'Guard',
  ADMIN: 'Admin',
};

export function mapEntry(raw: unknown): VisitorEntry {
  const r = obj(raw);
  const v = obj(r.visitor);
  const decisionSource = strOrNull(r.decisionSource) as VisitorEntry['decisionSource'];
  const wl = obj(r.watchlist);
  return {
    id: num(r.id),
    status: str(r.status, 'WAITING') as EntryStatus,
    visitorType: str(r.visitorType, 'GUEST') as VisitorType,
    destination: r.destination === 'SOCIETY_OFFICE' ? 'SOCIETY_OFFICE' : 'UNIT',
    unitId: numOrNull(r.unitId),
    unitLabel: strOrNull(r.unitLabel),
    visitor: {
      id: num(v.id ?? r.visitorId),
      name: str(v.name ?? r.visitorName),
      mobileMasked: strOrNull(v.mobileMasked ?? r.mobileMasked),
      visitCount: num(v.visitCount),
      lastVisitAt: strOrNull(v.lastVisitAt),
    },
    purpose: strOrNull(r.purpose),
    guestCount: num(r.guestCount, 1),
    vehicleNumber: strOrNull(r.vehicleNumber),
    source: r.source === 'PASS' ? 'PASS' : 'WALK_IN',
    passId: numOrNull(r.passId),
    decisionSource,
    decidedByName: strOrNull(r.decidedByName),
    decidedAt: strOrNull(r.decidedAt),
    decisionNote: strOrNull(r.decisionNote),
    approvedVia: strOrNull(r.approvedVia) ?? (decisionSource ? (APPROVED_VIA[decisionSource] ?? null) : null),
    entryGate: named(r.entryGate, r.entryGateName, r.entryGateNodeId),
    exitGate: named(r.exitGate, r.exitGateName, r.exitGateNodeId),
    checkedInAt: strOrNull(r.checkedInAt),
    checkedOutAt: strOrNull(r.checkedOutAt),
    expectedMinutes: numOrNull(r.expectedMinutes),
    isOvernight: bool(r.isOvernight),
    hasPhoto: bool(r.hasPhoto),
    watchlist: r.watchlist ? { entryId: num(wl.entryId), reason: str(wl.reason) } : null,
    syncConflict: strOrNull(r.syncConflict) as VisitorEntry['syncConflict'],
    version: num(r.version, 1),
    createdAt: str(r.createdAt),
  };
}

export function mapEntryDetail(raw: unknown): VisitorEntryDetail {
  const r = obj(raw);
  const entry = obj(r.entry);
  // `{ entry, timeline }` or the entry itself with `timeline`.
  const base = r.entry ? entry : r;
  return { ...mapEntry(base), timeline: mapTimeline(r.timeline ?? entry.timeline) };
}

export const mapMobile = (raw: unknown): string | null =>
  typeof raw === 'string' ? raw : strOrNull(obj(raw).mobile);

export const mapUrl = (raw: unknown): string | null =>
  typeof raw === 'string' ? raw : strOrNull(obj(raw).url ?? obj(raw).downloadUrl);

function mapGuard(raw: unknown): GuardOnDuty {
  const g = obj(raw);
  return {
    userId: num(g.userId),
    name: str(g.name),
    gate: strOrNull(typeof g.gate === 'object' ? obj(g.gate).name : g.gate),
    since: strOrNull(g.since),
    patrolPct: numOrNull(g.patrolPct),
  };
}

function mapOpenSos(raw: unknown): OpenSos {
  const s = obj(raw);
  return {
    id: num(s.id),
    category: str(s.category, 'OTHER'),
    status: str(s.status, 'RAISED'),
    unitLabel: strOrNull(s.unitLabel),
    locationName: strOrNull(s.locationName),
    createdAt: str(s.createdAt),
  };
}

function mapLatest(raw: unknown): LatestInside {
  const l = obj(raw);
  return {
    entryId: num(l.entryId ?? l.id),
    visitorName: str(l.visitorName),
    unitLabel: strOrNull(l.unitLabel),
    visitorType: str(l.visitorType, 'GUEST') as VisitorType,
    purpose: strOrNull(l.purpose),
    checkedInAt: strOrNull(l.checkedInAt),
  };
}

export function mapSummary(raw: unknown): VisitorSummary {
  const s = obj(raw);
  return {
    insideNow: num(s.insideNow),
    entriesToday: num(s.entriesToday),
    deliveriesToday: num(s.deliveriesToday),
    waitingNow: num(s.waitingNow),
    parcelsAtGate: num(s.parcelsAtGate),
    patrolCompliancePct: numOrNull(s.patrolCompliancePct),
    guardsOnDuty: arr(s.guardsOnDuty).map(mapGuard),
    openSos: arr(s.openSos).map(mapOpenSos),
    latestInside: arr(s.latestInside).map(mapLatest),
  };
}

export const WEEKDAYS: Weekday[] = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'];

/** Names from either names or the stored bitmask (Mon = 1 … Sun = 64). */
export function weekdays(v: unknown): Weekday[] {
  if (Array.isArray(v))
    return v.map(d => str(d).toUpperCase()).filter(d => WEEKDAYS.includes(d as Weekday)) as Weekday[];
  const mask = numOrNull(v);
  if (mask == null) return [];
  return WEEKDAYS.filter((_, i) => (mask & (1 << i)) !== 0);
}

export function mapPass(raw: unknown): VisitorPass {
  const r = obj(raw);
  const hostType = r.hostType === 'SOCIETY' ? 'SOCIETY' : 'UNIT';
  return {
    id: num(r.id),
    passType: r.passType === 'RECURRING' ? 'RECURRING' : 'ONE_TIME',
    hostType,
    status: str(r.status, 'ACTIVE') as VisitorPass['status'],
    unitId: numOrNull(r.unitId),
    unitLabel: strOrNull(r.unitLabel),
    visitorName: str(r.visitorName),
    // only the masked form is kept: a full `visitorMobile` is never mapped for the admin screens
    visitorMobileMasked: strOrNull(r.visitorMobileMasked),
    visitorType: str(r.visitorType, 'GUEST') as VisitorType,
    purpose: strOrNull(r.purpose),
    guestCount: num(r.guestCount, 1),
    validFrom: strOrNull(r.validFrom),
    validUntil: strOrNull(r.validUntil),
    maxEntries: numOrNull(r.maxEntries),
    entriesUsed: num(r.entriesUsed),
    startDate: strOrNull(r.startDate),
    endDate: strOrNull(r.endDate),
    daysOfWeek: weekdays(r.daysOfWeek),
    windowStart: strOrNull(r.windowStart)?.slice(0, 5) ?? null,
    windowEnd: strOrNull(r.windowEnd)?.slice(0, 5) ?? null,
    hostName: strOrNull(r.hostName ?? obj(r.host).name),
    version: num(r.version, 1),
    createdAt: str(r.createdAt),
  };
}

export function mapDelivery(raw: unknown, now = Date.now()): Delivery {
  const r = obj(raw);
  const receivedAt = str(r.receivedAt);
  const t = Date.parse(receivedAt);
  return {
    id: num(r.id),
    unitId: numOrNull(r.unitId),
    unitLabel: str(r.unitLabel),
    courierName: str(r.courierName),
    recipientName: strOrNull(r.recipientName),
    packageCount: num(r.packageCount, 1),
    shelfLabel: strOrNull(r.shelfLabel),
    isPerishable: bool(r.isPerishable),
    status: str(r.status, 'AT_GATE') as Delivery['status'],
    receivedAt,
    ageHours:
      r.ageHours != null
        ? num(r.ageHours)
        : Number.isFinite(t)
          ? Math.max(0, Math.floor((now - t) / 3600000))
          : 0,
    collectedAt: strOrNull(r.collectedAt),
    collectMethod: strOrNull(r.collectMethod),
    collectedByName: strOrNull(r.collectedByName),
    returnedAt: strOrNull(r.returnedAt),
    returnReason: strOrNull(r.returnReason),
    version: num(r.version, 1),
  };
}

export function mapBlacklist(raw: unknown): BlacklistEntry {
  const r = obj(raw);
  return {
    id: num(r.id),
    personName: strOrNull(r.personName),
    mobileLast4: strOrNull(r.mobileLast4),
    vehicleNumber: strOrNull(r.vehicleNumber),
    action: r.action === 'BLOCK' ? 'BLOCK' : 'WATCH',
    reason: str(r.reason),
    status: r.status === 'REMOVED' ? 'REMOVED' : 'ACTIVE',
    expiresAt: strOrNull(r.expiresAt),
    hitCount: num(r.hitCount),
    lastHitAt: strOrNull(r.lastHitAt),
    subjectType: str(r.subjectType, 'VISITOR'),
    version: num(r.version, 1),
    createdAt: str(r.createdAt),
  };
}
