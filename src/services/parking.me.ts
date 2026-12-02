/**
 * Module 19 calls of the FE-D screens: admin waitlist and lottery draws (8.16, 8.17), resident My parking, vehicles and
 * waitlist (8.18 to 8.20, `/me/parking/draws/:drawKey`). Writes marked "Idem" in 8.1 send an `Idempotency-Key`.
 */
import { api, apiList, type Pagination } from '@/lib/apiClient';
import type {
  AdminWaitlistJoinInput,
  DrawStatus,
  OfferInput,
  RunDrawInput,
  VehicleClass,
  VehicleInput,
  WaitlistJoinInput,
  WaitlistStatus,
} from '@/types/parking.me';
import {
  mapAcceptResult,
  mapDraw,
  mapDrawSummary,
  mapMeParking,
  mapSlotOption,
  mapVehicleWrite,
  mapWaitlistItem,
} from './parking.meMappers';

type Query = Record<string, string | number | boolean | undefined>;
const pick = (q: object): Query =>
  Object.fromEntries(Object.entries(q).filter(([, v]) => v !== undefined && v !== '')) as Query;
const enc = encodeURIComponent;

export interface WaitlistQuery {
  vehicleClass?: VehicleClass;
  status?: WaitlistStatus[];
  unitId?: number;
  drawRef?: string;
  sortBy?: 'queue' | 'queuedAt' | 'createdAt';
  page?: number;
  limit?: number;
}

export interface DrawsQuery {
  vehicleClass?: VehicleClass;
  status?: DrawStatus[];
  page?: number;
  limit?: number;
}

export const parkingWaitlistService = {
  /** GET /parking/waitlist (8.16): default WAITING and OFFERED in queue order. */
  list: async (q: WaitlistQuery = {}) => {
    const r = await apiList<unknown>('/parking/waitlist', {
      query: pick({ ...q, status: q.status?.join(',') }),
    });
    return { items: r.data.map(mapWaitlistItem), pagination: r.pagination as Pagination | undefined };
  },
  /** POST /parking/waitlist (8.16, Idem): add a flat on its behalf. */
  join: (body: AdminWaitlistJoinInput) =>
    api<unknown>('/parking/waitlist', { method: 'POST', body, idempotent: true }).then(mapWaitlistItem),
  /** POST /parking/waitlist/:id/offer (BR-19-54). */
  offer: (id: number, body: OfferInput) =>
    api<unknown>(`/parking/waitlist/${id}/offer`, { method: 'POST', body }).then(mapWaitlistItem),
  /** POST /parking/waitlist/:id/accept (8.16, Idem): accept on behalf; answers the item and the allotment. */
  accept: (id: number, body: { version: number; fromDate?: string }) =>
    api<unknown>(`/parking/waitlist/${id}/accept`, { method: 'POST', body, idempotent: true }).then(
      mapAcceptResult,
    ),
  decline: (id: number, body: { version: number; reason?: string }) =>
    api<unknown>(`/parking/waitlist/${id}/decline`, { method: 'POST', body }).then(mapWaitlistItem),
  withdraw: (id: number, body: { version: number; reason?: string }) =>
    api<unknown>(`/parking/waitlist/${id}/withdraw`, { method: 'POST', body }).then(mapWaitlistItem),
  /** POST /parking/waitlist/draws (8.17, Idem): `201` with the PENDING draw. */
  runDraw: (body: RunDrawInput) =>
    api<unknown>('/parking/waitlist/draws', { method: 'POST', body, idempotent: true }).then(mapDraw),
  /** GET /parking/waitlist/draws (fix 1, 11.1 "draws list with status"): newest first, `limit` up to 100. */
  draws: async (q: DrawsQuery = {}) => {
    const r = await apiList<unknown>('/parking/waitlist/draws', {
      query: pick({ ...q, status: q.status?.length ? q.status.join(',') : undefined }),
    });
    return {
      items: r.data.map(mapDrawSummary),
      pagination: (r.pagination as Pagination | undefined) ?? null,
    };
  },
  draw: (drawKey: string) => api<unknown>(`/parking/waitlist/draws/${enc(drawKey)}`).then(mapDraw),
  /** Confirm: step-up (`401 REAUTH_REQUIRED` opens the step-up dialog and retries) and a second person (BR-19-58). */
  confirmDraw: (drawKey: string) =>
    api<unknown>(`/parking/waitlist/draws/${enc(drawKey)}/confirm`, {
      method: 'POST',
      body: { confirm: true },
    }).then(mapDraw),
  rejectDraw: (drawKey: string, reason: string) =>
    api<unknown>(`/parking/waitlist/draws/${enc(drawKey)}/reject`, { method: 'POST', body: { reason } }).then(
      mapDraw,
    ),
  /**
   * Offerable RESIDENT slots of a class for the Offer and Run lottery pickers (8.2 list, first 100 by code): `offerable=true` leaves out
   * slots with a holder today or later and slots already on an open offer (BE README, BR-19-12 / BR-19-18).
   */
  freeSlots: async (vehicleClass: VehicleClass) => {
    const r = await apiList<unknown>('/parking/slots', {
      query: { vehicleClass, status: 'ACTIVE', slotUsage: 'RESIDENT', offerable: true, limit: 100 },
    });
    return r.data.map(mapSlotOption);
  },
};

export const parkingMeService = {
  /** GET /me/parking (8.18). */
  myParking: (unitId?: number) => api<unknown>('/me/parking', { query: pick({ unitId }) }).then(mapMeParking),
  /** POST /me/vehicles (8.19, Idem): answers the vehicle with `warnings`. */
  addVehicle: (body: VehicleInput) =>
    api<unknown>('/me/vehicles', { method: 'POST', body, idempotent: true }).then(mapVehicleWrite),
  /** DELETE /me/vehicles/:id?version=n: INACTIVE with REMOVED_BY_RESIDENT. */
  removeVehicle: (id: number, version: number) =>
    api<unknown>(`/me/vehicles/${id}`, { method: 'DELETE', query: { version } }).then(mapVehicleWrite),
  /** POST /me/parking/waitlist (8.20, Idem). */
  joinWaitlist: (body: WaitlistJoinInput) =>
    api<unknown>('/me/parking/waitlist', { method: 'POST', body, idempotent: true }).then(mapWaitlistItem),
  accept: (id: number, body: { version: number; fromDate?: string }) =>
    api<unknown>(`/me/parking/waitlist/${id}/accept`, { method: 'POST', body, idempotent: true }).then(
      mapAcceptResult,
    ),
  decline: (id: number, version: number) =>
    api<unknown>(`/me/parking/waitlist/${id}/decline`, { method: 'POST', body: { version } }).then(
      mapWaitlistItem,
    ),
  withdraw: (id: number, version: number) =>
    api<unknown>(`/me/parking/waitlist/${id}/withdraw`, { method: 'POST', body: { version } }).then(
      mapWaitlistItem,
    ),
  /** GET /me/parking/draws/:drawKey: only for flats that took part; other flats read `X-XXXX`. */
  draw: (drawKey: string) => api<unknown>(`/me/parking/draws/${enc(drawKey)}`).then(mapDraw),
};
