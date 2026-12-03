/**
 * Module 19 FE-C calls: violations (admin 8.14 / 8.15, resident 8.22, gate 8.14 record and 8.26 resolve) and guest
 * parking (admin 8.25 list and check-out, resident 8.21 bookings, gate 8.24 board and 8.25 check-in / check-out).
 * Writes marked "Idem" in 8.1 send an `Idempotency-Key`; the fine is step-up (the client retries after the prompt).
 */
import { api, apiList, type Pagination } from '@/lib/apiClient';
import type {
  GateViolationInput,
  GateViolationQuery,
  GuestBookingInput,
  GuestCheckInInput,
  GuestListQuery,
  MeViolationInput,
  VehicleClass,
  ViolationInput,
  ViolationListQuery,
} from '@/types/parking.violations';
import {
  mapFineResult,
  mapGuestBoard,
  mapGuestSession,
  mapGuestSummary,
  mapInsideEntry,
  mapMyViolations,
  mapOffender,
  mapViolation,
  mapViolationCreated,
  mapViolationDetail,
  mapViolationGate,
} from './parking.violationsMappers';
import { arr, num, obj } from './visitorsMappers';

type Query = Record<string, string | number | boolean | undefined>;
const pick = (q: object): Query =>
  Object.fromEntries(
    Object.entries(q)
      .map(([k, v]) => [k, Array.isArray(v) ? (v.length ? v.join(',') : undefined) : v])
      .filter(([, v]) => v !== undefined && v !== ''),
  ) as Query;
const post = <T>(path: string, body: unknown, idempotent = false) =>
  api<T>(path, { method: 'POST', body, ...(idempotent ? { idempotent: true } : {}) });

/** Spec 7.7 default of `parking.defaultFinePaise` (₹500), used when the setting cannot be read. */
export const DEFAULT_FINE_PAISE = 50_000;

export const parkingViolationsService = {
  /** GET /parking/violations (8.14): default non-final statuses. */
  list: async (q: ViolationListQuery = {}) => {
    const r = await apiList<unknown>('/parking/violations', { query: pick(q) });
    return { items: r.data.map(mapViolation), pagination: r.pagination as Pagination | undefined };
  },
  /** GET /parking/violations/:id (8.14): photos (5-minute URLs), timeline and the 19.3 extra fields. */
  detail: (id: number) => api<unknown>(`/parking/violations/${id}`).then(mapViolationDetail),
  /** POST /parking/violations (8.14, Idem): `201`, or `200` with `merged: true`. */
  create: (body: ViolationInput) =>
    post<unknown>('/parking/violations', body, true).then(mapViolationCreated),
  identify: (id: number, body: { version: number; regNo: string }) =>
    post<unknown>(`/parking/violations/${id}/identify`, body).then(mapViolation),
  resolve: (id: number, body: { version: number; isConfirmed?: boolean; resolutionNote?: string | null }) =>
    post<unknown>(`/parking/violations/${id}/resolve`, body).then(mapViolation),
  dismiss: (id: number, body: { version: number; reason: string }) =>
    post<unknown>(`/parking/violations/${id}/dismiss`, body).then(mapViolation),
  /** POST /parking/violations/:id/fine (8.15, Idem, step-up). */
  fine: (id: number, body: { version: number; finePaise?: number; description: string }) =>
    post<unknown>(`/parking/violations/${id}/fine`, body, true).then(mapFineResult),
  /** GET /parking/violations/offenders (8.15, Premium `parking.repeat_offender_handling`). */
  offenders: async (q: { windowDays?: number; minCount?: number; page?: number; limit?: number } = {}) => {
    const r = await apiList<unknown>('/parking/violations/offenders', { query: pick(q) });
    return { items: r.data.map(mapOffender), pagination: r.pagination as Pagination | undefined };
  },
  /** Slot picker of the record form: GET /parking/slots (8.2) by code, ACTIVE or OUT_OF_SERVICE (BR-19-40). */
  slotOptions: async (q: string) => {
    const r = await apiList<unknown>('/parking/slots', {
      query: pick({ q: q.trim() || undefined, status: 'ACTIVE,OUT_OF_SERVICE', limit: 10 }),
    });
    return r.data.map(x => {
      const o = obj(x);
      return { id: num(o.id), slotCode: String(o.slotCode ?? '') };
    });
  },
  /** `parking.defaultFinePaise` from module 08 (`/society/settings?namespace=parking`); the spec default when unreadable. */
  defaultFinePaise: async (): Promise<number> => {
    try {
      const d = await api<unknown>('/society/settings', { query: { namespace: 'parking' } });
      const list = Array.isArray(d) ? d : arr(obj(d).items);
      const hit = list
        .map(obj)
        .find(s => s.key === 'parking.defaultFinePaise' || s.key === 'defaultFinePaise');
      const v = hit ? num(hit.value, DEFAULT_FINE_PAISE) : DEFAULT_FINE_PAISE;
      return v > 0 ? v : DEFAULT_FINE_PAISE;
    } catch {
      return DEFAULT_FINE_PAISE;
    }
  },
};

export const meParkingViolationsService = {
  /** GET /me/parking/violations (8.22): the last 50 of each list. */
  mine: () => api<unknown>('/me/parking/violations').then(mapMyViolations),
  /** POST /me/parking/violations (8.22, Idem; open while SUSPENDED for BLOCKING only). */
  report: (body: MeViolationInput) =>
    post<unknown>('/me/parking/violations', body, true).then(mapViolationCreated),
  /**
   * The caller's flats with their slot codes from GET /me/parking (8.18, FE-D owns the full screen): the report form's
   * "own slots first" chips and the flat picker. `/me/parking` slots carry no slot id, so the place goes as text.
   */
  /** The caller's flats with their slots; `slotId` (fix 2) lets a "my slot" report merge on the slot (BR-19-42). */
  myFlats: async (): Promise<
    { unitId: number; unitLabel: string; slots: { slotId: number | null; slotCode: string }[] }[]
  > => {
    const d = obj(await api<unknown>('/me/parking'));
    return arr(d.units).map(u => {
      const o = obj(u);
      return {
        unitId: num(o.unitId),
        unitLabel: String(o.unitLabel ?? ''),
        slots: arr(o.slots)
          .map(s => {
            const x = obj(s);
            const id = num(x.slotId);
            return { slotId: id > 0 ? id : null, slotCode: String(x.slotCode ?? '') };
          })
          .filter(s => s.slotCode),
      };
    });
  },
  /** "Moving now" (offender flat, BR-19-45). */
  acknowledge: (id: number, version: number) =>
    post<unknown>(`/me/parking/violations/${id}/acknowledge`, { version }),
  /** The reporter confirms it is sorted (always confirmed). */
  resolve: (id: number, body: { version: number; resolutionNote?: string | null }) =>
    post<unknown>(`/me/parking/violations/${id}/resolve`, body).then(mapViolation),
};

export const gateParkingViolationsService = {
  /** GET /gate/parking/violations (README deviation): the society's open violations, newest first by default. */
  list: async (q: GateViolationQuery = {}) => {
    const r = await apiList<unknown>('/gate/parking/violations', { query: pick(q) });
    return {
      items: r.data.map(mapViolationGate),
      pagination: (r.pagination as Pagination | undefined) ?? null,
    };
  },
  /** POST /gate/parking/violations (8.14, Idem). */
  report: (body: GateViolationInput) =>
    post<unknown>('/gate/parking/violations', body, true).then(mapViolationCreated),
  /** POST /gate/parking/violations/:id/resolve (8.26): always confirmed. */
  resolve: (id: number, body: { version: number; resolutionNote?: string | null }) =>
    post<unknown>(`/gate/parking/violations/${id}/resolve`, body).then(mapViolation),
};

export const parkingGuestService = {
  /** GET /parking/guest-sessions (8.25 admin list). */
  list: async (q: GuestListQuery = {}) => {
    const r = await apiList<unknown>('/parking/guest-sessions', { query: pick(q) });
    return { items: r.data.map(mapGuestSession), pagination: r.pagination as Pagination | undefined };
  },
  /** POST /parking/guest-sessions/:id/check-out (open while SUSPENDED). */
  checkOut: (id: number, version?: number) =>
    post<unknown>(`/parking/guest-sessions/${id}/check-out`, version ? { version } : {}).then(
      mapGuestSession,
    ),
  /** `guest` of GET /parking/summary (8.2): how many guest slots exist and are in use. */
  summary: () => api<unknown>('/parking/summary', { activity: false }).then(mapGuestSummary),
};

export const meGuestParkingService = {
  /** GET /me/parking/guest-bookings (8.21): default SCHEDULED and ACTIVE. */
  list: async (q: Omit<GuestListQuery, 'hostUnitId' | 'overstay' | 'sortBy'> = {}) => {
    const r = await apiList<unknown>('/me/parking/guest-bookings', { query: pick(q) });
    return { items: r.data.map(mapGuestSession), pagination: r.pagination as Pagination | undefined };
  },
  /** POST /me/parking/guest-bookings (8.21, Idem): answers a `GuestSession` (field `guestRegNo`). */
  book: (body: GuestBookingInput) =>
    post<unknown>('/me/parking/guest-bookings', body, true).then(mapGuestSession),
  cancel: (id: number, version: number) =>
    post<unknown>(`/me/parking/guest-bookings/${id}/cancel`, { version }).then(mapGuestSession),
};

export const gateGuestParkingService = {
  /** GET /gate/parking/guest-slots (8.24). `quiet` for the background refresh. */
  board: (vehicleClass?: VehicleClass, quiet = false) =>
    api<unknown>('/gate/parking/guest-slots', { query: pick({ vehicleClass }), activity: !quiet }).then(
      mapGuestBoard,
    ),
  /** POST /gate/parking/guest-sessions (8.25, Idem). */
  checkIn: (body: GuestCheckInInput) =>
    post<unknown>('/gate/parking/guest-sessions', body, true).then(mapGuestSession),
  /** POST /gate/parking/guest-sessions/:id/check-out (open while SUSPENDED). */
  checkOut: (id: number, version?: number) =>
    post<unknown>(`/gate/parking/guest-sessions/${id}/check-out`, version ? { version } : {}).then(
      mapGuestSession,
    ),
  /** Module 17 `GET /gate/visitors/entries?status=INSIDE`: visitors inside the gate to park. */
  inside: async (q?: string) => {
    const r = await apiList<unknown>('/gate/visitors/entries', {
      query: pick({ status: 'INSIDE', q: q && q.trim().length >= 2 ? q.trim() : undefined, limit: 50 }),
    });
    return r.data.map(mapInsideEntry);
  },
};
