/**
 * Module 19 admin calls of part FE-A: slots (8.2 to 8.5), map and summary (8.2), allotments (8.6 to 8.9), charges
 * check (8.10) and the `parking.*` settings (7.7, through module 08 `GET/PATCH /society/settings`).
 */
import { api, apiList } from '@/lib/apiClient';
import {
  mapAllotment,
  mapAllotmentCreated,
  mapAllotmentDetail,
  mapParkingMap,
  mapReconcileRow,
  mapSlot,
  mapSlotDetail,
  mapSummary,
  mapSwap,
  mapTransfer,
  paged,
} from './parking.slots.mappers';
import { arr, obj } from './visitorsMappers';
import type { SettingChange, SettingItem } from '@/types/societySetup';
import type {
  Allotment,
  AllotmentCreated,
  AllotmentDetail,
  AllotmentInput,
  AllotmentListQuery,
  AllotmentPatch,
  Paged,
  ParkingMap,
  ParkingSummary,
  ReconcileRow,
  Slot,
  SlotBulkInput,
  SlotDetail,
  SlotInput,
  SlotListQuery,
  SlotPatch,
  SwapResult,
  TransferResult,
} from '@/types/parking.slots';

type Query = Record<string, string | number | boolean | undefined>;

/** 8.2 */
export const SLOT_LIST_KEYS = [
  'page',
  'limit',
  'sortBy',
  'sortOrder',
  'status',
  'vehicleClass',
  'slotUsage',
  'structureType',
  'locationNodeId',
  'isEvCharging',
  'allotted',
  'offerable',
  'unitId',
  'q',
] as const;
/** 8.6 */
export const ALLOTMENT_LIST_KEYS = [
  'page',
  'limit',
  'sortBy',
  'sortOrder',
  'status',
  'tenure',
  'slotId',
  'unitId',
  'vehicleClass',
  'chargeMode',
  'activeOn',
] as const;

/** Keeps the names the strict backend schema knows, drops empty values, sends lists as one comma list. */
export function toQuery(q: object, keys: readonly string[]): Query {
  const out: Query = {};
  for (const [k, v] of Object.entries(q)) {
    if (!keys.includes(k) || v === undefined || v === null || v === '') continue;
    if (Array.isArray(v)) {
      if (v.length) out[k] = v.join(',');
      continue;
    }
    out[k] = typeof v === 'string' ? v.trim() : (v as number | boolean);
    if (out[k] === '') delete out[k];
  }
  return out;
}

/** Reads take `plan: false`: a 402 shows the upgrade card in the tab instead of the global prompt. */
const read = { plan: false } as const;

/** The 28 `parking.*` rows of module 08 (`{ items }` or a bare list). */
const settingRows = (d: unknown): SettingItem[] =>
  (Array.isArray(d) ? d : arr(obj(d).items)) as SettingItem[];

export const parkingSlotsService = {
  // ---------------------------------------------------------------- slots
  /** GET /parking/slots (8.2) */
  slots: async (q: SlotListQuery = {}): Promise<Paged<Slot>> => {
    const r = await apiList<unknown>('/parking/slots', { ...read, query: toQuery(q, SLOT_LIST_KEYS) });
    return paged(r.data, r.pagination, mapSlot);
  },
  /** GET /parking/slots/:id: notes, last 50 allotments, open violations, offer. */
  slot: (id: number): Promise<SlotDetail> => api<unknown>(`/parking/slots/${id}`, read).then(mapSlotDetail),
  /** POST /parking/slots (Idempotency-Key) */
  createSlot: (body: SlotInput): Promise<Slot> =>
    api<unknown>('/parking/slots', { method: 'POST', body, idempotent: true }).then(mapSlot),
  /** POST /parking/slots/bulk (Idempotency-Key): `{ created, slotIds }`, all or nothing. */
  bulkCreate: (body: SlotBulkInput): Promise<{ created: number; slotIds: number[] }> =>
    api<unknown>('/parking/slots/bulk', { method: 'POST', body, idempotent: true }).then(r => {
      const o = obj(r);
      return { created: Number(o.created ?? 0), slotIds: arr(o.slotIds).map(Number) };
    }),
  /** PATCH /parking/slots/:id: changed fields + `version` (`status` only ACTIVE ↔ OUT_OF_SERVICE). */
  updateSlot: (id: number, body: SlotPatch): Promise<Slot> =>
    api<unknown>(`/parking/slots/${id}`, { method: 'PATCH', body }).then(mapSlot),
  /** POST /parking/slots/:id/archive `{ version, reason }` */
  archiveSlot: (id: number, version: number, reason: string): Promise<Slot> =>
    api<unknown>(`/parking/slots/${id}/archive`, { method: 'POST', body: { version, reason } }).then(mapSlot),
  /** POST /parking/slots/:id/restore `{ version }` */
  restoreSlot: (id: number, version: number): Promise<Slot> =>
    api<unknown>(`/parking/slots/${id}/restore`, { method: 'POST', body: { version } }).then(mapSlot),
  /** DELETE /parking/slots/:id?version=n: only a slot never used. */
  deleteSlot: (id: number, version: number): Promise<{ id: number; deleted: boolean }> =>
    api<{ id: number; deleted: boolean }>(`/parking/slots/${id}`, { method: 'DELETE', query: { version } }),
  /** GET /parking/summary (8.2) */
  summary: (): Promise<ParkingSummary> => api<unknown>('/parking/summary', read).then(mapSummary),
  /** GET /parking/map?locationNodeId= (Premium `parking.parking_map`) */
  map: (locationNodeId: number): Promise<ParkingMap> =>
    api<unknown>('/parking/map', { ...read, query: { locationNodeId } }).then(mapParkingMap),

  // ---------------------------------------------------------------- allotments
  /** GET /parking/allotments (8.6) */
  allotments: async (q: AllotmentListQuery = {}): Promise<Paged<Allotment>> => {
    const r = await apiList<unknown>('/parking/allotments', {
      ...read,
      query: toQuery(q, ALLOTMENT_LIST_KEYS),
    });
    return paged(r.data, r.pagination, mapAllotment);
  },
  /** GET /parking/allotments/:id: rentals, previous, last 12 invoices. */
  allotment: (id: number): Promise<AllotmentDetail> =>
    api<unknown>(`/parking/allotments/${id}`, read).then(mapAllotmentDetail),
  /** POST /parking/allotments (8.7, Idempotency-Key): the item plus the invoices raised in this call. */
  allot: (body: AllotmentInput): Promise<AllotmentCreated> =>
    api<unknown>('/parking/allotments', { method: 'POST', body, idempotent: true }).then(mapAllotmentCreated),
  /** PATCH /parking/allotments/:id (8.8): charge fields, document, reason, `toDate`. */
  updateAllotment: (id: number, body: AllotmentPatch): Promise<Allotment> =>
    api<unknown>(`/parking/allotments/${id}`, { method: 'PATCH', body }).then(mapAllotment),
  /** POST /parking/allotments/:id/end */
  endAllotment: (
    id: number,
    body: { version: number; toDate: string; endReason: 'RELEASED' | 'REVOKED'; endNote?: string | null },
  ): Promise<Allotment> =>
    api<unknown>(`/parking/allotments/${id}/end`, { method: 'POST', body }).then(mapAllotment),
  /** POST /parking/allotments/:id/cancel: SCHEDULED only. */
  cancelAllotment: (id: number, body: { version: number; endNote?: string | null }): Promise<Allotment> =>
    api<unknown>(`/parking/allotments/${id}/cancel`, { method: 'POST', body }).then(mapAllotment),
  /** POST /parking/allotments/:id/transfer (8.9, Idempotency-Key) */
  transfer: (
    id: number,
    body: { version: number; toUnitId: number; transferDate: string; endNote?: string | null },
  ): Promise<TransferResult> =>
    api<unknown>(`/parking/allotments/${id}/transfer`, { method: 'POST', body, idempotent: true }).then(
      mapTransfer,
    ),
  /** POST /parking/allotments/swap (8.9, Idempotency-Key, Premium) */
  swap: (body: {
    a: { allotmentId: number; version: number };
    b: { allotmentId: number; version: number };
    swapDate: string;
  }): Promise<SwapResult> =>
    api<unknown>('/parking/allotments/swap', { method: 'POST', body, idempotent: true }).then(mapSwap),

  // ---------------------------------------------------------------- charges check
  /** GET /parking/charges/reconcile?month=YYYY-MM (8.10) */
  reconcile: async (
    q: { month?: string; page?: number; limit?: number } = {},
  ): Promise<Paged<ReconcileRow>> => {
    const r = await apiList<unknown>('/parking/charges/reconcile', {
      ...read,
      query: toQuery(q, ['month', 'page', 'limit']),
    });
    return paged(r.data, r.pagination, mapReconcileRow);
  },

  // ---------------------------------------------------------------- settings (7.7)
  /** GET /society/settings?namespace=parking */
  settings: async (): Promise<SettingItem[]> =>
    settingRows(await api<unknown>('/society/settings', { query: { namespace: 'parking' } })),
  /** PATCH /society/settings `{ changes: [{ key, value, version }] }`: each row version-checked. */
  saveSettings: async (changes: SettingChange[]): Promise<SettingItem[]> =>
    settingRows(await api<unknown>('/society/settings', { method: 'PATCH', body: { changes } })),
};
