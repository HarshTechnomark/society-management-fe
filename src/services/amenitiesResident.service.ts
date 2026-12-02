/** Module 18 resident calls: amenities, availability, quote, book, my bookings, pay, accept offer, cancel, ICS (8.5, 8.8 to 8.14, 8.19, 8.20). */
import { api, apiBlob, apiEnvelope, apiList } from '@/lib/apiClient';
import type { BookingInput, QuoteInput } from '@/types/amenities';
import {
  mapAvailability,
  mapBookingPage,
  mapCancelResult,
  mapMyAmenities,
  mapMyBookingDetail,
  mapQuote,
  mapWriteResult,
} from './amenitiesResidentMappers';

type Query = Record<string, string | number | boolean | undefined>;
const pick = (q: object): Query =>
  Object.fromEntries(Object.entries(q).filter(([, v]) => v !== undefined && v !== '')) as Query;

/** Writes that answer `{ booking, checkout, paymentError }`: the envelope message is kept for the toast. */
async function write(path: string, body: unknown) {
  const env = await apiEnvelope(path, { method: 'POST', body, idempotent: true });
  return mapWriteResult(env.data, typeof env.message === 'string' ? env.message : undefined);
}

export interface MyBookingsQuery {
  scope?: 'UPCOMING' | 'PAST';
  unitId?: number;
  page?: number;
  limit?: number;
}

export const amenitiesResidentService = {
  /** GET /me/amenities (8.19). */
  amenities: (unitId?: number) =>
    api<unknown>('/me/amenities', { query: pick({ unitId }) }).then(mapMyAmenities),
  /** GET /me/amenities/:id/availability (8.5). `quiet` for the background refresh (no idle-timer bump). */
  availability: (id: number, q: { from?: string; days?: number; unitId?: number } = {}, quiet = false) =>
    api<unknown>(`/me/amenities/${id}/availability`, { query: pick(q), activity: !quiet }).then(
      mapAvailability,
    ),
  /** POST /me/bookings/quote (8.8): never writes; rule failures come back as `problems`. */
  quote: (body: QuoteInput) => api<unknown>('/me/bookings/quote', { method: 'POST', body }).then(mapQuote),
  /** POST /me/bookings (8.9, Idempotency-Key). */
  create: (body: BookingInput) => write('/me/bookings', body),
  /** GET /me/bookings (8.11). */
  bookings: async (q: MyBookingsQuery = {}) => {
    const r = await apiList<unknown>('/me/bookings', { query: pick(q) });
    return mapBookingPage(r.data, r.pagination);
  },
  /** GET /me/bookings/:id (8.11): adds `checkInToken`, `payable`, `refundPreview`, `damage`. */
  booking: (id: number) => api<unknown>(`/me/bookings/${id}`).then(mapMyBookingDetail),
  /** POST /me/bookings/:id/pay (8.12): get or resume the checkout. */
  pay: (id: number) => write(`/me/bookings/${id}/pay`, {}),
  /** POST /me/bookings/:id/accept-offer (8.13). */
  acceptOffer: (id: number, body: { version: number; purpose?: string }) =>
    write(`/me/bookings/${id}/accept-offer`, body),
  /** POST /me/bookings/:id/cancel (8.14). */
  cancel: (id: number, body: { version: number; reason?: string }) =>
    api<unknown>(`/me/bookings/${id}/cancel`, { method: 'POST', body, idempotent: true }).then(
      mapCancelResult,
    ),
  /** GET /me/bookings/:id/calendar.ics (8.20, Premium). */
  ics: (id: number) => apiBlob(`/me/bookings/${id}/calendar.ics`),
};
