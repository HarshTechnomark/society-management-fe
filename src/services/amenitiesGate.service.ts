/** Module 18 guard calls (8.21): today's amenity bookings and check-in by QR token or booking number; plus staff no-show (8.15). */
import { api } from '@/lib/apiClient';
import type { BookingStatus, GateBooking } from '@/types/amenities';
import { arr, num, numOrNull, obj, str, strOrNull } from './visitorsMappers';

/** 8.21 check-in answer. */
export interface GateCheckInResult {
  id: number;
  bookingNo: string;
  amenityName: string;
  unitLabel: string | null;
  slotLabel: string;
  status: BookingStatus;
  checkedInAt: string | null;
  /** Booked headcount. */
  headcount: number;
  /** Headcount counted at the gate (null when the guard left it blank). */
  actualHeadcount: number | null;
}
/** 8.21 body: a QR token, or the booking number with the flat label. */
export type GateCheckInInput =
  | { qrToken: string; actualHeadcount?: number }
  | { bookingNo: string; unitLabel: string; actualHeadcount?: number };

export function mapGateBooking(raw: unknown): GateBooking {
  const r = obj(raw);
  return {
    id: num(r.id),
    bookingNo: str(r.bookingNo),
    amenityName: str(r.amenityName),
    unitLabel: strOrNull(r.unitLabel),
    bookerFirstName: strOrNull(r.bookerFirstName),
    slotLabel: str(r.slotLabel),
    startAt: str(r.startAt),
    endAt: str(r.endAt),
    headcount: num(r.headcount, 1),
    status: str(r.status, 'CONFIRMED') as BookingStatus,
  };
}
export function mapGateCheckIn(raw: unknown): GateCheckInResult {
  const r = obj(raw);
  return {
    id: num(r.id),
    bookingNo: str(r.bookingNo),
    amenityName: str(r.amenityName),
    unitLabel: strOrNull(r.unitLabel),
    slotLabel: str(r.slotLabel),
    status: str(r.status, 'CHECKED_IN') as BookingStatus,
    checkedInAt: strOrNull(r.checkedInAt),
    headcount: num(r.headcount, 1),
    actualHeadcount: numOrNull(r.actualHeadcount),
  };
}

export const amenitiesGateService = {
  /** GET /gate/amenity-bookings/today (8.21): a plain array of gate rows. */
  today: () => api<unknown>('/gate/amenity-bookings/today').then(d => arr(d).map(mapGateBooking)),
  /** POST /gate/amenity-bookings/check-in (8.21, Idempotency-Key). */
  checkIn: (body: GateCheckInInput) =>
    api<unknown>('/gate/amenity-bookings/check-in', { method: 'POST', body, idempotent: true }).then(
      mapGateCheckIn,
    ),
  /** Staff no-show (8.15) for a facility manager on the gate page: reads the version first. */
  noShow: async (id: number) => {
    const b = obj(await api<unknown>(`/bookings/${id}`));
    return api<unknown>(`/bookings/${id}/no-show`, { method: 'POST', body: { version: num(b.version) } });
  },
};
