/**
 * Module 25 part b: the resident visitor routes of module 17 (8.10, 8.7.4). Every list is limited to the caller's flats on
 * the server; screens pass the active `unitId` (BR-25-7).
 */
import { api, apiList, ApiError } from '@/lib/apiClient';
import type {
  MyDelivery,
  MyDeliveryQuery,
  MyPass,
  MyPassDetail,
  MyPassInput,
  MyPassQuery,
  MyVisit,
  MyVisitQuery,
  PassSecrets,
} from '@/types/residentVisitors';
import type { Paged } from '@/types/visitors';
import {
  mapDelivery,
  mapEntry,
  mapPass,
  mapUrl,
  num,
  numOrNull,
  obj,
  paged,
  str,
  strOrNull,
} from './visitorsMappers';

export function mapMyVisit(raw: unknown): MyVisit {
  const r = obj(raw);
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { watchlist, syncConflict, approvedVia, ...e } = mapEntry(raw);
  return { ...e, approvalExpiresAt: strOrNull(r.approvalExpiresAt), approverCount: num(r.approverCount) };
}

export function mapMyPass(raw: unknown): MyPass {
  return { ...mapPass(raw), visitorMobile: strOrNull(obj(raw).visitorMobile) };
}

export function mapSecrets(raw: unknown): PassSecrets {
  const r = obj(raw);
  return {
    id: num(r.id),
    passType: r.passType === 'RECURRING' ? 'RECURRING' : 'ONE_TIME',
    status: str(r.status, 'ACTIVE') as PassSecrets['status'],
    unitLabel: strOrNull(r.unitLabel),
    visitorName: str(r.visitorName),
    code: str(r.code),
    qrToken: str(r.qrToken),
    shareUrl: str(r.shareUrl),
    validFrom: strOrNull(r.validFrom),
    validUntil: strOrNull(r.validUntil),
    startDate: strOrNull(r.startDate),
    endDate: strOrNull(r.endDate),
    maxEntries: numOrNull(r.maxEntries),
    guestCount: num(r.guestCount, 1),
    version: num(r.version, 1),
  };
}

export function mapPassDetail(raw: unknown): MyPassDetail {
  const s = mapSecrets(raw);
  return { ...mapMyPass(raw), code: s.code, qrToken: s.qrToken, shareUrl: s.shareUrl };
}

export function mapMyDelivery(raw: unknown): MyDelivery {
  const r = obj(raw);
  return { ...mapDelivery(raw), collectCode: strOrNull(r.collectCode), photoUrl: strOrNull(r.photoUrl) };
}

type Q = Record<string, string | number | boolean | undefined>;
const clean = (q: object): Q => {
  const out: Q = {};
  for (const [k, v] of Object.entries(q)) {
    if (v === undefined || v === null || v === '') continue;
    out[k] = Array.isArray(v) ? v.join(',') : (v as string | number | boolean);
  }
  return out;
};
/** Reads answer a 402 inside the screen (no global upgrade prompt). */
const read = { plan: false } as const;

export const residentVisitorsService = {
  /** GET /me/visitors (8.10.1): last 365 days, newest first. */
  visits: async (q: MyVisitQuery = {}, opts: { background?: boolean } = {}): Promise<Paged<MyVisit>> => {
    const r = await apiList<unknown>('/me/visitors', {
      ...read,
      query: clean(q),
      activity: opts.background ? false : undefined,
    });
    return paged(r.data, r.pagination, mapMyVisit);
  },
  /** GET /me/visitors/:id */
  visit: (id: number, opts: { background?: boolean } = {}): Promise<MyVisit> =>
    api<unknown>(`/me/visitors/${id}`, { ...read, activity: opts.background ? false : undefined }).then(
      mapMyVisit,
    ),
  /** GET /me/visitors/:id/photo-url (on demand, never cached); null when there is no photo any more. */
  photoUrl: (id: number): Promise<string | null> =>
    api<unknown>(`/me/visitors/${id}/photo-url`, read).then(mapUrl, (e: unknown) => {
      if (e instanceof ApiError && e.status === 404) return null;
      throw e;
    }),
  /** POST /me/visitors/:id/approve (409 VISITOR_ALREADY_DECIDED, 409 APPROVAL_TIMED_OUT). */
  approve: (id: number): Promise<MyVisit> =>
    api<unknown>(`/me/visitors/${id}/approve`, { method: 'POST', body: {} }).then(mapMyVisit),
  /** POST /me/visitors/:id/deny */
  deny: (id: number, reason?: string): Promise<MyVisit> =>
    api<unknown>(`/me/visitors/${id}/deny`, {
      method: 'POST',
      body: reason ? { reason } : {},
    }).then(mapMyVisit),

  /** GET /me/visitor-passes (one status per call, ACTIVE by default). */
  passes: async (q: MyPassQuery = {}): Promise<Paged<MyPass>> => {
    const r = await apiList<unknown>('/me/visitor-passes', { ...read, query: clean(q) });
    return paged(r.data, r.pagination, mapMyPass);
  },
  /** GET /me/visitor-passes/:id: code, QR token and share link. */
  pass: (id: number): Promise<MyPassDetail> =>
    api<unknown>(`/me/visitor-passes/${id}`, read).then(mapPassDetail),
  /** POST /me/visitor-passes; `idempotencyKey` is made once per user intent and reused on retry (BR-25-21). */
  createPass: (body: MyPassInput, idempotencyKey: string): Promise<PassSecrets> =>
    api<unknown>('/me/visitor-passes', { method: 'POST', body, idempotencyKey }).then(mapSecrets),
  /** POST /me/visitor-passes/:id/cancel */
  cancelPass: (id: number, body: { reason?: string; version: number }): Promise<MyPass> =>
    api<unknown>(`/me/visitor-passes/${id}/cancel`, { method: 'POST', body }).then(mapMyPass),
  /** POST /me/visitor-passes/:id/regenerate-code: the old code stops working. */
  regenerateCode: (id: number, version: number): Promise<PassSecrets> =>
    api<unknown>(`/me/visitor-passes/${id}/regenerate-code`, { method: 'POST', body: { version } }).then(
      mapSecrets,
    ),

  /** GET /me/deliveries (AT_GATE by default). */
  deliveries: async (q: MyDeliveryQuery = {}): Promise<Paged<MyDelivery>> => {
    const r = await apiList<unknown>('/me/deliveries', { ...read, query: clean(q) });
    return paged(r.data, r.pagination, mapMyDelivery);
  },
  /** POST /me/deliveries/:id/allow-handover (2 hours, to the named person). */
  allowHandover: (id: number, collectorName: string): Promise<MyDelivery> =>
    api<unknown>(`/me/deliveries/${id}/allow-handover`, { method: 'POST', body: { collectorName } }).then(
      mapMyDelivery,
    ),
};
