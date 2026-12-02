/** Module 18 admin calls: catalogue (8.1 to 8.5), calendar (8.6), blackouts (8.7), bookings (8.8 to 8.10, 8.14 to 8.18). */
import { api, apiBlob, apiEnvelope, apiList } from '@/lib/apiClient';
import {
  mapAmenity,
  mapAmenityListItem,
  mapAvailability,
  mapBlackout,
  mapBlackoutCreated,
  mapBookingDetail,
  mapBookingShort,
  mapCalendar,
  mapCancelResult,
  mapQuote,
  mapRules,
  mapSummary,
  mapWriteResult,
  paged,
} from './amenitiesAdminMappers';
import { pick, type Query } from './visitors.service';
import type {
  Amenity,
  AmenityCreateInput,
  AmenityListItem,
  AmenityListQuery,
  AmenityPatch,
  AmenityRules,
  AmenityRulesInput,
  Availability,
  Blackout,
  BlackoutInput,
  BlackoutListQuery,
  BookingDetail,
  BookingInput,
  BookingListQuery,
  BookingShort,
  BookingStatus,
  BookingWriteResult,
  CalendarData,
  CancelResult,
  Paged,
  Quote,
  QuoteInput,
  SummaryReport,
} from '@/types/amenities';

const PAGING = ['page', 'limit'] as const;
/** 8.1 */
export const AMENITY_LIST_KEYS = ['status', 'amenityType', 'q', 'sortBy', 'sortOrder', ...PAGING];
/** 8.7 */
export const BLACKOUT_LIST_KEYS = ['amenityId', 'all', 'from', 'to', 'sortBy', 'sortOrder', ...PAGING];
/** 8.10 */
export const BOOKING_LIST_KEYS = [
  'status',
  'amenityId',
  'unitId',
  'bookedFor',
  'from',
  'to',
  'depositStatus',
  'damageStatus',
  'q',
  'sortBy',
  'sortOrder',
  ...PAGING,
];
export const BOOKING_EXPORT_KEYS = BOOKING_LIST_KEYS.filter(k => k !== 'page' && k !== 'limit');

/** Repeatable filters go as one comma list (the backend `csv()` query helper). */
const listQuery = (q: BookingListQuery, keys: readonly string[]): Query =>
  pick({ ...q, status: q.status?.length ? q.status.join(',') : undefined }, keys);

/** Reads take `plan: false`: a 402 shows the upgrade card in the screen instead of the global prompt. */
const read = { plan: false } as const;

export const amenitiesAdminService = {
  // ---------------------------------------------------------------- catalogue
  /** GET /amenities (8.1) */
  list: async (q: AmenityListQuery = {}): Promise<Paged<AmenityListItem>> => {
    const r = await apiList<unknown>('/amenities', { ...read, query: pick(q, AMENITY_LIST_KEYS) });
    return paged(r.data, r.pagination, mapAmenityListItem);
  },
  /** GET /amenities/:id */
  get: (id: number): Promise<Amenity> => api<unknown>(`/amenities/${id}`, read).then(mapAmenity),
  /** POST /amenities (Idempotency-Key) */
  create: (body: AmenityCreateInput): Promise<Amenity> =>
    api<unknown>('/amenities', { method: 'POST', body, idempotent: true }).then(mapAmenity),
  /** PATCH /amenities/:id: catalogue fields + `version`; the answer carries `affectedFutureBookings`. */
  update: (id: number, body: AmenityPatch): Promise<Amenity> =>
    api<unknown>(`/amenities/${id}`, { method: 'PATCH', body }).then(mapAmenity),
  /** PUT /amenities/:id/rules (8.3): the rules version. */
  putRules: (id: number, body: AmenityRulesInput & { version: number }): Promise<AmenityRules> =>
    api<unknown>(`/amenities/${id}/rules`, { method: 'PUT', body }).then(r => mapRules(r)!),
  /** POST /amenities/:id/status (8.4) */
  setStatus: (
    id: number,
    body: { status: 'ACTIVE' | 'INACTIVE'; reason?: string; version: number },
  ): Promise<Amenity> => api<unknown>(`/amenities/${id}/status`, { method: 'POST', body }).then(mapAmenity),
  /** DELETE /amenities/:id (8.4): body `{ version }`, 204. */
  remove: (id: number, version: number): Promise<void> =>
    api<unknown>(`/amenities/${id}`, { method: 'DELETE', body: { version } }).then(() => undefined),
  /** GET /amenities/:id/availability (8.5, admin view) */
  availability: (id: number, q: { from?: string; days?: number } = {}): Promise<Availability> =>
    api<unknown>(`/amenities/${id}/availability`, { ...read, query: q }).then(mapAvailability),

  // ---------------------------------------------------------------- calendar and report
  /**
   * GET /amenities/calendar (8.6): `to - from` at most 62 days. `amenityId` and `status` are repeated keys
   * (`status=HELD&status=CONFIRMED`): the backend schema takes one value or an array, not a comma list.
   */
  calendar: (q: { from: string; to: string; amenityId?: number[]; status?: BookingStatus[] }) => {
    const qs = new URLSearchParams({ from: q.from, to: q.to });
    for (const id of q.amenityId ?? []) qs.append('amenityId', String(id));
    for (const st of q.status ?? []) qs.append('status', st);
    return api<unknown>(`/amenities/calendar?${qs.toString()}`, read).then(
      mapCalendar,
    ) as Promise<CalendarData>;
  },
  /** GET /amenities/reports/summary (8.18): `data` is `{ from, to, rows[], totals }`, `bookedHours` a '10.0' string. */
  summary: (q: { from: string; to: string; amenityId?: number }): Promise<SummaryReport> =>
    api<unknown>('/amenities/reports/summary', { ...read, query: q }).then(mapSummary),

  // ---------------------------------------------------------------- blackouts
  /** GET /amenities/blackouts (8.7) */
  blackouts: async (q: BlackoutListQuery = {}): Promise<Paged<Blackout>> => {
    const r = await apiList<unknown>('/amenities/blackouts', { ...read, query: pick(q, BLACKOUT_LIST_KEYS) });
    return paged(r.data, r.pagination, mapBlackout);
  },
  /** POST /amenities/blackouts (Idempotency-Key): `{ blackout, overlappingBookings }`. */
  createBlackout: (body: BlackoutInput) =>
    api<unknown>('/amenities/blackouts', { method: 'POST', body, idempotent: true }).then(mapBlackoutCreated),
  /** PATCH /amenities/blackouts/:id: title, or an earlier end. */
  updateBlackout: (
    id: number,
    body: { title?: string; endAt?: string; version: number },
  ): Promise<Blackout> =>
    api<unknown>(`/amenities/blackouts/${id}`, { method: 'PATCH', body }).then(mapBlackout),
  /** DELETE /amenities/blackouts/:id: only before it starts. */
  deleteBlackout: (id: number, version: number): Promise<void> =>
    api<unknown>(`/amenities/blackouts/${id}`, { method: 'DELETE', body: { version } }).then(() => undefined),

  // ---------------------------------------------------------------- bookings
  /** GET /bookings (8.10) */
  bookings: async (q: BookingListQuery = {}): Promise<Paged<BookingShort>> => {
    const r = await apiList<unknown>('/bookings', { ...read, query: listQuery(q, BOOKING_LIST_KEYS) });
    return paged(r.data, r.pagination, mapBookingShort);
  },
  /** GET /bookings/:id */
  booking: (id: number): Promise<BookingDetail> =>
    api<unknown>(`/bookings/${id}`, read).then(mapBookingDetail),
  /** GET /bookings/export: CSV. */
  exportCsv: (q: BookingListQuery = {}) =>
    apiBlob('/bookings/export', { query: listQuery(q, BOOKING_EXPORT_KEYS) }),
  /** POST /bookings/quote (8.8): rule failures come back in `problems`, not as errors. */
  quote: (body: QuoteInput): Promise<Quote> =>
    api<unknown>('/bookings/quote', { method: 'POST', body }).then(mapQuote),
  /** POST /bookings (8.9, Idempotency-Key) */
  createBooking: async (body: BookingInput): Promise<BookingWriteResult> => {
    const env = await apiEnvelope('/bookings', { method: 'POST', body, idempotent: true });
    return mapWriteResult(env.data, typeof env.message === 'string' ? env.message : undefined);
  },
  /** POST /bookings/:id/cancel (8.14, Idempotency-Key) */
  cancel: (
    id: number,
    body: { reason: string; refundMode: 'FULL' | 'POLICY'; version: number },
  ): Promise<CancelResult> =>
    api<unknown>(`/bookings/${id}/cancel`, { method: 'POST', body, idempotent: true }).then(mapCancelResult),
  /** POST /bookings/:id/check-in (8.15) */
  checkIn: (id: number, body: { actualHeadcount?: number; version: number }): Promise<BookingShort> =>
    api<unknown>(`/bookings/${id}/check-in`, { method: 'POST', body }).then(mapBookingShort),
  /** POST /bookings/:id/check-out */
  checkOut: (id: number, version: number): Promise<BookingShort> =>
    api<unknown>(`/bookings/${id}/check-out`, { method: 'POST', body: { version } }).then(mapBookingShort),
  /** POST /bookings/:id/no-show */
  noShow: (id: number, version: number): Promise<BookingShort> =>
    api<unknown>(`/bookings/${id}/no-show`, { method: 'POST', body: { version } }).then(mapBookingShort),
  /** POST /bookings/:id/damage (8.16) */
  recordDamage: (
    id: number,
    body: { amountPaise: number; note: string; fileIds?: number[]; version: number },
  ): Promise<BookingShort> =>
    api<unknown>(`/bookings/${id}/damage`, { method: 'POST', body }).then(mapBookingShort),
  /**
   * POST /bookings/:id/damage/decide (Idempotency-Key). At or above `approvals.stepUpAbovePaise` the API answers
   * 401 REAUTH_REQUIRED; the client's step-up hook confirms and retries with the same key.
   */
  decideDamage: (
    id: number,
    body: { decision: 'CHARGE' | 'WAIVE'; amountPaise?: number; reason: string; version: number },
  ): Promise<BookingShort> =>
    api<unknown>(`/bookings/${id}/damage/decide`, { method: 'POST', body, idempotent: true }).then(
      mapBookingShort,
    ),
  /** POST /bookings/:id/release-deposit (8.17) */
  releaseDeposit: (id: number, body: { reason: string; version: number }): Promise<BookingShort> =>
    api<unknown>(`/bookings/${id}/release-deposit`, { method: 'POST', body }).then(mapBookingShort),
};
