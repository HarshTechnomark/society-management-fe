/**
 * Reads and online-only calls of the 27.5 daily work screens (BE gate-console README section 9). Writes that the
 * spec lets the console queue (deliveries, keys, staff entry, building issue, guest check-out) go through the engine
 * (`recordEvent`); these are the lists, lookups and the online-only actions (move start / complete, amenity check-in,
 * guest parking check-in). All calls go through `lib/gate/api.ts` (device cookie, clock, connectivity).
 */
import { gateApi, gateApiList } from '@/lib/gate/api';
import { mapCategories } from '@/services/helpdeskResidentMappers';
import { mapGatePerson } from '@/services/staffMappers';
import type {
  AccessCard,
  AmenityBooking,
  AmenityCheckInResult,
  DeliveryRow,
  GateNotice,
  GuestSession,
  GuestSlots,
  KeyEntry,
  MoveItem,
  RenovationItem,
  StaffPerson,
} from '@/components/gate/daily/types';
import type { GatePerson } from '@/types/staff';

const post = <T>(path: string, body: unknown, idempotencyKey?: string) =>
  gateApi<T>(path, { method: 'POST', body, idempotencyKey });

/** Module 20 person card → the console card (mobile stays masked as the server sent it). */
export const staffPersonOf = (p: GatePerson): StaffPerson => ({
  personType: p.personType === 'STAFF' ? 'STAFF' : 'HELP',
  personId: p.personId,
  name: p.name,
  label: p.label,
  mobile: p.mobile,
  units: p.units,
  insideNow: p.insideNow,
  canEnter: p.canEnter,
  blockReason: p.blockReason,
  verificationStatus: p.verificationStatus,
});

const items = (raw: unknown): unknown[] =>
  Array.isArray(raw)
    ? raw
    : raw && typeof raw === 'object' && Array.isArray((raw as { items?: unknown[] }).items)
      ? (raw as { items: unknown[] }).items
      : [];

/**
 * Building id → id of its BUILDING location node (module 08 `GET /locations` tree). A building issue needs a
 * location node id (module 15); building ids and node ids are different numbers.
 */
export function buildingNodeMap(raw: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  const walk = (list: unknown[]) => {
    for (const n of list) {
      if (!n || typeof n !== 'object') continue;
      const node = n as { id?: unknown; nodeType?: unknown; buildingId?: unknown; children?: unknown };
      if (node.nodeType === 'BUILDING' && typeof node.id === 'number' && typeof node.buildingId === 'number')
        out[String(node.buildingId)] = node.id;
      if (Array.isArray(node.children)) walk(node.children);
    }
  };
  walk(items(raw));
  return out;
}

export const gateDailyService = {
  // F07 deliveries
  deliveries: (q: { status?: string; q?: string; limit?: number } = {}) =>
    gateApiList<DeliveryRow>('/gate/deliveries', {
      query: { status: q.status ?? 'AT_GATE', q: q.q, limit: q.limit ?? 100 },
      activity: false,
    }),

  // F09 staff and help
  staffSearch: (q: string) =>
    gateApi<unknown>('/gate/staff/search', { query: { q: q.trim() } }).then(d =>
      items(d).map(x => staffPersonOf(mapGatePerson(x))),
    ),
  staffLookup: (by: { qrPayload: string } | { passcode: string }) =>
    post<unknown>('/gate/staff/lookup', by).then(d => staffPersonOf(mapGatePerson(d))),

  // F15 building issue
  issueCategories: () => gateApi<unknown>('/gate/ticket-categories', { activity: false }).then(mapCategories),
  /** Building id → BUILDING location node id (the guard may read the tree with `gate.building_issues.create`). */
  buildingNodes: () =>
    gateApi<unknown>('/locations', { query: { status: 'ACTIVE' }, activity: false }).then(buildingNodeMap),

  // F16 moves and renovations
  moves: (date?: string) => gateApi<MoveItem[]>('/gate/move-requests', { query: { date }, activity: false }),
  moveStart: (id: number, body: { gatePassCode: string; version: number }, key: string) =>
    post<MoveItem>(`/gate/move-requests/${id}/start`, body, key),
  moveComplete: (id: number, body: { note?: string; version: number }, key: string) =>
    post<MoveItem>(`/gate/move-requests/${id}/complete`, body, key),
  renovations: (date?: string) =>
    gateApi<RenovationItem[]>('/gate/renovation-permits', { query: { date }, activity: false }),

  // F17 amenity check-in
  amenityToday: () => gateApi<AmenityBooking[]>('/gate/amenity-bookings/today', { activity: false }),
  amenityCheckIn: (
    body: { qrToken: string } | { bookingNo: string; unitLabel: string; actualHeadcount?: number },
    key: string,
  ) => post<AmenityCheckInResult>('/gate/amenity-bookings/check-in', body, key),

  // F18 guest parking
  guestSlots: () => gateApi<GuestSlots>('/gate/parking/guest-slots', { activity: false }),
  guestCheckIn: (
    body: {
      visitorEntryId: number;
      hostUnitId: number | null;
      regNo: string;
      guestName: string;
      slotId?: number;
      hours?: number;
    },
    key: string,
  ) => post<GuestSession>('/gate/parking/guest-sessions', body, key),

  // F19 keys and access cards
  keys: (q: { status?: 'OUT' | 'ALL'; q?: string } = {}) =>
    gateApiList<KeyEntry>('/gate/keys', {
      query: { status: q.status ?? 'OUT', q: q.q, limit: 100 },
      activity: false,
    }),
  accessCard: (by: { cardNumber: string }) => gateApi<AccessCard>('/gate/access-cards/lookup', { query: by }),

  // F20 notices
  notices: () => gateApi<GateNotice[]>('/gate/notices', { activity: false }),
};
