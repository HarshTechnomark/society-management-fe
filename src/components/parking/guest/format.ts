/** Words, chips and error texts of the module 19 guest parking screens (admin tab, gate, resident booking). */
import type { Tone } from '@/components/ui/Chip';
import { ApiError } from '@/lib/apiClient';
import type { GuestStatus } from '@/types/parking.violations';

export const GUEST_FEATURE = {
  visitorParking: 'parking.visitor_parking',
  preBooking: 'parking.guest_parking_pre_booking',
} as const;

export const GUEST_STATUS_CHIP: Record<GuestStatus, [string, Tone]> = {
  SCHEDULED: ['Booked', 'info'],
  ACTIVE: ['Parked', 'ok'],
  ENDED: ['Left', 'neutral'],
  CANCELLED: ['Cancelled', 'neutral'],
};

export const GUEST_LIMITS = { nameMin: 2, nameMax: 80, regNoMin: 4, regNoMax: 16 } as const;

/** "2 h 15 min left" or "40 min over" until `endsAt`. */
export function timeLeft(endsAt: string, now = Date.now()): { text: string; over: boolean } {
  const t = Date.parse(endsAt);
  if (Number.isNaN(t)) return { text: '', over: false };
  const diff = Math.round((t - now) / 60_000);
  const m = Math.abs(diff);
  const text = m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`;
  return diff >= 0 ? { text: `${text} left`, over: false } : { text: `${text} over`, over: true };
}

/** "16:30" in India time. */
export function clock(iso: string | null | undefined): string {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleTimeString('en-GB', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}
/** "Tue 17 Nov, 18:00" in India time. */
export function dayClock(iso: string | null | undefined): string {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

/** The ISO instant of a society-local (India) date and `HH:MM`. */
export function istInstant(date: string, time: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) return null;
  const d = new Date(`${date}T${time}:00+05:30`);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

export const GUEST_TEXT: Record<string, string> = {
  VALIDATION_FAILED: 'Check the highlighted fields.',
  VISITOR_ENTRY_NOT_FOUND: 'This visitor is not inside any more. Check the visitor list.',
  ALLOTMENT_NOT_FOUND: 'This guest booking was not found.',
  SLOT_NOT_FOUND: 'That slot was not found.',
  UNIT_NOT_FOUND: 'Choose one of your flats.',
  GUEST_SLOT_UNAVAILABLE: 'That guest slot is taken for this time. Pick another.',
  NO_FREE_GUEST_SLOT: 'No guest slot is free for this time.',
  GUEST_ALREADY_PARKED: 'This visitor already has a guest slot.',
  INVALID_STATE: 'This booking has already moved on. Refresh and try again.',
  STALE_VERSION: 'Someone else changed this booking. Refresh and try again.',
  SLOT_NOT_GUEST: 'That slot is not a guest slot.',
  SLOT_OUT_OF_SERVICE: 'That slot is out of service.',
  GUEST_WINDOW_INVALID: 'Choose a time window the society allows.',
  GUEST_BOOKING_LIMIT: 'Your flat has reached the guest bookings allowed for that day.',
  VEHICLE_NUMBER_INVALID: 'That vehicle number does not look right. Use a number such as MH 12 AB 1234.',
  FEATURE_NOT_IN_PLAN: 'Guest parking is not part of the society’s plan.',
  PERMISSION_DENIED: 'You are not allowed to do this.',
  RATE_LIMITED: 'Too many bookings today. Try again tomorrow.',
  SOCIETY_SUSPENDED:
    'The society’s account is suspended. New guest parking is paused; check-out still works.',
  DEVICE_NOT_PAIRED: 'This browser is not a paired gate device. Ask the office to pair it.',
  DEVICE_REVOKED: 'This gate device was switched off by the office.',
  CHARGE_HEAD_NOT_FOUND:
    'The overstay fee could not be billed (parking charge head missing). Tell the office.',
  NO_BILL_TO: 'The overstay fee could not be billed to the flat. Tell the office.',
};

export function guestError(e: unknown): string {
  if (!(e instanceof ApiError)) return e instanceof Error ? e.message : 'Something went wrong. Try again.';
  if (e.code === 'VALIDATION_FAILED' && e.errors?.length)
    return (
      e.errors
        .map(x => x.message)
        .filter(Boolean)
        .join(' ') || GUEST_TEXT.VALIDATION_FAILED
    );
  if (e.code === 'GUEST_WINDOW_INVALID' || e.code === 'GUEST_BOOKING_LIMIT')
    return e.message || GUEST_TEXT[e.code];
  return GUEST_TEXT[e.code] ?? e.message;
}

/** Gate check-in (8.25, BR-19-32) codes, with or without a booking (`allotmentId`), in plain words for the guard. */
export const GATE_CHECK_IN_TEXT: Record<string, string> = {
  ALLOTMENT_NOT_FOUND:
    'This booking is for another flat or another vehicle. Check the plate, or park the guest without the booking.',
  GUEST_WINDOW_INVALID:
    'This booking can be used only from 1 hour before to 1 hour after its start time. Park the guest without the booking.',
  SLOT_OUT_OF_SERVICE: 'The booked slot is out of service. Park the guest in another free slot.',
  GUEST_SLOT_UNAVAILABLE: 'That guest slot is taken for this time. Pick another free slot.',
  UNIT_NOT_ELIGIBLE:
    'The visitor’s host is a parking-only unit. Guest parking is only for visitors of a flat, shop or office.',
};

/** The guard's check-in error: booking and host codes in plain words, else the shared guest wording. */
export function gateCheckInError(e: unknown): string {
  if (e instanceof ApiError) {
    const field = e.errors?.[0]?.field;
    if (e.code === 'GUEST_WINDOW_INVALID' && field && field !== 'allotmentId') return guestError(e);
    if (e.code === 'UNIT_NOT_ELIGIBLE' && field && field !== 'hostUnitId') return guestError(e);
    const text = GATE_CHECK_IN_TEXT[e.code];
    if (text) return text;
  }
  return guestError(e);
}
