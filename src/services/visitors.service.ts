/** Module 17 admin visitor calls (spec 8.11 log, summary, export; 8.10 passes; 8.7.4 deliveries; 8.11.5 blacklist). */
import { api, apiBlob, apiList, ApiError } from '@/lib/apiClient';
import {
  mapBlacklist,
  mapDelivery,
  mapEntry,
  mapEntryDetail,
  mapMobile,
  mapPass,
  mapSummary,
  mapUrl,
  paged,
} from './visitorsMappers';
import type {
  BlacklistEntry,
  BlacklistInput,
  BlacklistPatch,
  BlacklistQuery,
  Delivery,
  DeliveryListQuery,
  EntryListQuery,
  Paged,
  PassInput,
  PassListQuery,
  VisitorEntry,
  VisitorEntryDetail,
  VisitorPass,
  VisitorSummary,
} from '@/types/visitors';

export type Query = Record<string, string | number | boolean | undefined>;

/** Keeps only the names a strict backend query schema knows, drops empty values and one-letter searches. */
export const pick = (q: object, keys: readonly string[]): Query => {
  const out: Query = {};
  for (const [k, v] of Object.entries(q)) {
    if (!keys.includes(k) || v === undefined || v === null || v === '') continue;
    out[k] = v as string | number | boolean;
  }
  if (typeof out.q === 'string' && out.q.trim().length < 2) delete out.q;
  else if (typeof out.q === 'string') out.q = out.q.trim();
  return out;
};

const PAGING = ['page', 'limit'] as const;
/** 8.11.1 */
export const ENTRY_LIST_KEYS = [
  'status',
  'visitorType',
  'unitId',
  'buildingId',
  'gateNodeId',
  'decisionSource',
  'from',
  'to',
  'q',
  'conflictsOnly',
  'sortBy',
  'sortOrder',
  ...PAGING,
];
/** 8.11.2: the same filters, no paging. */
export const ENTRY_EXPORT_KEYS = ENTRY_LIST_KEYS.filter(k => k !== 'page' && k !== 'limit');
/** 8.10.4 */
export const PASS_LIST_KEYS = ['unitId', 'status', 'passType', 'hostType', 'from', 'to', 'q', ...PAGING];
/** 8.7.4 */
export const DELIVERY_LIST_KEYS = ['from', 'to', 'status', 'unitId', 'courierName', ...PAGING];
/** 8.11.5 */
export const BLACKLIST_LIST_KEYS = ['status', 'action', 'q', ...PAGING];

/** Reads take `plan: false`: a 402 shows the upgrade card in the tab instead of the global prompt. */
const read = { plan: false } as const;

export const visitorsService = {
  /** GET /visitors/summary (8.11.4) */
  summary: (opts: { background?: boolean } = {}): Promise<VisitorSummary> =>
    api<unknown>('/visitors/summary', { ...read, activity: opts.background ? false : undefined }).then(
      mapSummary,
    ),

  /** GET /visitors/entries (8.11.1) */
  entries: async (
    q: EntryListQuery = {},
    opts: { background?: boolean } = {},
  ): Promise<Paged<VisitorEntry>> => {
    const r = await apiList<unknown>('/visitors/entries', {
      ...read,
      query: pick(q, ENTRY_LIST_KEYS),
      activity: opts.background ? false : undefined,
    });
    return paged(r.data, r.pagination, mapEntry);
  },
  /** GET /visitors/entries/:id */
  entry: (id: number): Promise<VisitorEntryDetail> =>
    api<unknown>(`/visitors/entries/${id}`, read).then(mapEntryDetail),
  /** GET /visitors/entries/:id/photo-url: null when retention removed it (404 PHOTO_NOT_AVAILABLE). */
  photoUrl: (id: number): Promise<string | null> =>
    api<unknown>(`/visitors/entries/${id}/photo-url`, read).then(mapUrl, e => {
      if (e instanceof ApiError && e.status === 404) return null;
      throw e;
    }),
  /**
   * GET /visitors/entries/:id/mobile (spec 11.1, BR-17-59): the full number, audited server-side on every call, so never
   * cached. Needs `residents.contacts.view`; null when the visitor was anonymised.
   */
  revealMobile: (id: number): Promise<string | null> =>
    api<unknown>(`/visitors/entries/${id}/mobile`, read).then(mapMobile),
  /** GET /visitors/entries/export (8.11.2): CSV. */
  exportCsv: (q: EntryListQuery = {}) =>
    apiBlob('/visitors/entries/export', { query: pick(q, ENTRY_EXPORT_KEYS) }),
  /** POST /visitors/entries/:id/exit (8.11.3) */
  exit: (id: number, body: { reason: string; version: number }): Promise<VisitorEntry> =>
    api<unknown>(`/visitors/entries/${id}/exit`, { method: 'POST', body }).then(mapEntry),

  /** GET /visitors/passes */
  passes: async (q: PassListQuery = {}): Promise<Paged<VisitorPass>> => {
    const r = await apiList<unknown>('/visitors/passes', { ...read, query: pick(q, PASS_LIST_KEYS) });
    return paged(r.data, r.pagination, mapPass);
  },
  /** POST /visitors/passes (8.10.3): admin routes never return the code or QR token. */
  createPass: (body: PassInput): Promise<VisitorPass> =>
    api<unknown>('/visitors/passes', { method: 'POST', body, idempotent: true }).then(mapPass),
  /** POST /visitors/passes/:id/cancel */
  cancelPass: (id: number, body: { reason?: string; version: number }): Promise<VisitorPass> =>
    api<unknown>(`/visitors/passes/${id}/cancel`, { method: 'POST', body }).then(mapPass),

  /** GET /visitors/deliveries */
  deliveries: async (q: DeliveryListQuery = {}): Promise<Paged<Delivery>> => {
    const r = await apiList<unknown>('/visitors/deliveries', { ...read, query: pick(q, DELIVERY_LIST_KEYS) });
    return paged(r.data, r.pagination, raw => mapDelivery(raw));
  },
  /** POST /visitors/deliveries/:id/return */
  returnDelivery: (id: number, body: { reason: string; version: number }): Promise<Delivery> =>
    api<unknown>(`/visitors/deliveries/${id}/return`, { method: 'POST', body }).then(r => mapDelivery(r)),

  /** GET /visitors/blacklist */
  blacklist: async (q: BlacklistQuery = {}): Promise<Paged<BlacklistEntry>> => {
    const r = await apiList<unknown>('/visitors/blacklist', { ...read, query: pick(q, BLACKLIST_LIST_KEYS) });
    return paged(r.data, r.pagination, mapBlacklist);
  },
  /** POST /visitors/blacklist */
  addBlacklist: (body: BlacklistInput): Promise<BlacklistEntry> =>
    api<unknown>('/visitors/blacklist', { method: 'POST', body, idempotent: true }).then(mapBlacklist),
  /** PATCH /visitors/blacklist/:id */
  updateBlacklist: (id: number, body: BlacklistPatch): Promise<BlacklistEntry> =>
    api<unknown>(`/visitors/blacklist/${id}`, { method: 'PATCH', body }).then(mapBlacklist),
  /** POST /visitors/blacklist/:id/remove */
  removeBlacklist: (id: number, body: { reason: string; version: number }): Promise<BlacklistEntry> =>
    api<unknown>(`/visitors/blacklist/${id}/remove`, { method: 'POST', body }).then(mapBlacklist),
};
