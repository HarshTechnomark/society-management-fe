import type { Tone } from '@/components/ui/Chip';
import { ApiError } from '@/lib/apiClient';
import { inr } from '@/lib/money';
import type {
  AmenityType,
  BlackoutKind,
  BookingAction,
  BookingDepositStatus,
  BookingMode,
  BookingStatus,
  DamageStatus,
  PaymentMode,
  PricingModel,
  SlotModel,
} from '@/types/amenities';
export {
  isPlanError,
  timeText,
  shortDateTime,
  fieldErrorsOf,
  localToIso,
  isoToLocal,
} from '@/components/visitors/format';

export const TYPE_LABEL: Record<AmenityType, string> = {
  CLUBHOUSE: 'Clubhouse',
  PARTY_HALL: 'Party hall',
  GYM: 'Gym',
  POOL: 'Pool',
  COURT: 'Court',
  GUEST_ROOM: 'Guest room',
  TERRACE: 'Terrace',
  GARDEN: 'Garden',
  OTHER: 'Other',
};
export const MODE_LABEL: Record<BookingMode, string> = { EXCLUSIVE: 'Exclusive', SHARED: 'Shared' };
export const MODEL_LABEL: Record<SlotModel, string> = {
  FIXED_SLOTS: 'Fixed slots',
  FREE_DURATION: 'Free duration',
  NIGHTLY: 'Nightly',
};
export const PRICING_LABEL: Record<PricingModel, string> = {
  FREE: 'Free',
  PER_SLOT: 'Per slot',
  PER_HOUR: 'Per hour',
};
export const PAYMENT_LABEL: Record<PaymentMode, string> = {
  NONE: 'No payment',
  PAY_NOW: 'Pay online now',
  CHARGE_TO_UNIT: 'Add to the flat bill',
};
export const KIND_LABEL: Record<BlackoutKind, string> = {
  MAINTENANCE: 'Maintenance',
  SOCIETY_EVENT: 'Society event',
  HOLIDAY: 'Holiday',
  OTHER: 'Other',
};
export const KIND_TONE: Record<BlackoutKind, Tone> = {
  MAINTENANCE: 'warn',
  SOCIETY_EVENT: 'gold',
  HOLIDAY: 'info',
  OTHER: 'neutral',
};

export const STATUS_LABEL: Record<BookingStatus, string> = {
  WAITLISTED: 'Waitlisted',
  PENDING_APPROVAL: 'Pending approval',
  HELD: 'Held',
  CONFIRMED: 'Confirmed',
  CHECKED_IN: 'Checked in',
  COMPLETED: 'Completed',
  CANCELLED: 'Cancelled',
  NO_SHOW: 'No-show',
  REJECTED: 'Rejected',
  EXPIRED: 'Expired',
};
export const STATUS_TONE: Record<BookingStatus, Tone> = {
  WAITLISTED: 'neutral',
  PENDING_APPROVAL: 'info',
  HELD: 'warn',
  CONFIRMED: 'info',
  CHECKED_IN: 'ok',
  COMPLETED: 'neutral',
  CANCELLED: 'bad',
  NO_SHOW: 'bad',
  REJECTED: 'bad',
  EXPIRED: 'neutral',
};
/**
 * Calendar colours of spec 11.3: held amber, pending approval violet, confirmed navy, checked in green, society event
 * gold, blackout striped grey (the stripes are drawn by the calendar).
 */
export const CAL_COLOUR: Partial<Record<BookingStatus, string>> = {
  HELD: 'bg-[#f3d9a4] text-[#6f4200] border-[#c98a1b]',
  PENDING_APPROVAL: 'bg-[#e4dcf5] text-[#4b2f8a] border-[#7a5cc4]',
  CONFIRMED: 'bg-navy text-[#FDF8EE] border-navy',
  CHECKED_IN: 'bg-[#dcefe5] text-[#14583a] border-[#1f8a5b]',
  COMPLETED: 'bg-[#e6e3dc] text-ink-2 border-[#b9b3a6]',
  WAITLISTED: 'bg-white text-muted border-[#b9b3a6]',
};
export const SOCIETY_EVENT_COLOUR = 'bg-[#f6e7b8] text-[#6b4f00] border-[#c9a227]';

export const DEPOSIT_LABEL: Record<BookingDepositStatus, string> = {
  NONE: 'No deposit',
  AWAITING_PAYMENT: 'Awaiting payment',
  HELD: 'Held',
  SETTLING: 'Settling',
  REFUNDED: 'Refunded',
  FORFEITED: 'Forfeited',
  CANCELLED: 'Cancelled',
};
export const DEPOSIT_TONE: Record<BookingDepositStatus, Tone> = {
  NONE: 'neutral',
  AWAITING_PAYMENT: 'warn',
  HELD: 'info',
  SETTLING: 'warn',
  REFUNDED: 'ok',
  FORFEITED: 'bad',
  CANCELLED: 'neutral',
};
export const DAMAGE_LABEL: Record<DamageStatus, string> = {
  NONE: 'None',
  PROPOSED: 'Proposed',
  CHARGED: 'Charged',
  WAIVED: 'Waived',
};
export const ACTION_LABEL: Record<BookingAction, string> = {
  CANCEL: 'Cancel booking',
  CHECK_IN: 'Check in',
  CHECK_OUT: 'Check out',
  NO_SHOW: 'Mark no-show',
  RECORD_DAMAGE: 'Record damage',
  DECIDE_DAMAGE: 'Decide damage',
  RELEASE_DEPOSIT: 'Release deposit',
};

export const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
/** Monday first, as the editor lists the days. */
export const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];

/** "₹1,500/hour", "₹100/slot", "₹1,500/booking" (free duration, one price), "Free" (spec 11.1 card; a ₹0 member rate is free). */
export function rateText(model: PricingModel, ratePaise: number, slotModel?: SlotModel): string {
  if (model === 'FREE' || ratePaise <= 0) return 'Free';
  if (model === 'PER_HOUR') return `${inr(ratePaise)}/hour`;
  const per = slotModel === 'NIGHTLY' ? 'night' : slotModel === 'FREE_DURATION' ? 'booking' : 'slot';
  return `${inr(ratePaise)}/${per}`;
}

/** `'50.0000'` → `50 %`. */
export const pctText = (v: string | null | undefined) =>
  v == null ? '-' : `${Number(v).toLocaleString('en-IN', { maximumFractionDigits: 2 })} %`;

/** "14 Nov 2026" from `YYYY-MM-DD`. */
export function dayText(ymd: string): string {
  const d = new Date(`${ymd}T00:00:00+05:30`);
  return Number.isNaN(d.getTime())
    ? ymd
    : d.toLocaleDateString('en-IN', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        timeZone: 'Asia/Kolkata',
      });
}

/** "14 Nov, 17:00 – 16 Nov, 11:00" in India time. */
export function rangeText(startIso: string, endIso: string): string {
  const f = (iso: string) =>
    new Date(iso).toLocaleString('en-IN', {
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
      timeZone: 'Asia/Kolkata',
    });
  return `${f(startIso)} – ${f(endIso)}`;
}

/** Plain words for the module 18 error codes (spec 12) used on the admin screens. */
export const AMENITY_ERROR_TEXT: Record<string, string> = {
  AMENITY_NOT_FOUND: 'This amenity no longer exists.',
  BOOKING_NOT_FOUND: 'This booking no longer exists.',
  BLACKOUT_NOT_FOUND: 'This blackout no longer exists.',
  UNIT_NOT_FOUND: 'That flat was not found.',
  AMENITY_NAME_TAKEN: 'Another amenity already has this name.',
  AMENITY_HAS_BOOKINGS:
    'This amenity has bookings. Booking mode and slot model cannot change, and it cannot be deleted. Deactivate it instead.',
  AMENITY_CONFIG_INVALID: 'Some settings do not fit together. Check the highlighted fields.',
  AMENITY_INACTIVE: 'This amenity is inactive. Activate it before booking.',
  LOCATION_NOT_FOUND: 'Choose an active location.',
  FILE_NOT_LINKABLE: 'The photo could not be attached. Upload it again.',
  BOOKING_SLOT_TAKEN: 'This time is already booked.',
  BOOKING_CAPACITY_FULL: 'This slot is full.',
  BOOKING_BLACKED_OUT: 'The amenity is closed at this time.',
  BOOKING_SLOT_INVALID: 'Pick one of the defined slots.',
  BOOKING_OUTSIDE_HOURS: 'This time is outside the opening hours.',
  BOOKING_DURATION_INVALID: 'The duration or number of nights is outside the limits.',
  BOOKING_NOTICE_TOO_SHORT: 'This is too soon to book.',
  BOOKING_TOO_FAR_AHEAD: 'This is too far ahead to book.',
  BOOKING_HEADCOUNT_INVALID: 'Too many people for this amenity.',
  BOOKING_NOT_ELIGIBLE: 'This flat cannot book this amenity.',
  BOOKING_GUEST_RATE_NOT_ALLOWED: 'Guest bookings are not allowed here.',
  BOOKING_LIMIT_REACHED: 'The flat has reached its booking limit.',
  BOOKING_DUES_PENDING: 'The flat has dues pending.',
  BOOKING_HOLD_EXPIRED: 'The hold has expired.',
  BOOKING_DEPOSIT_NOT_HELD: 'The deposit is not held (not yet paid, or already settled).',
  BLACKOUT_STARTED: 'This blackout has started. Shorten it instead of deleting it.',
  BLACKOUT_RANGE_INVALID:
    'Check the dates: the end must be after the start, at most 90 days, and not in the past.',
  CHECKIN_WINDOW_CLOSED: 'Check-in is not open for this booking now.',
  DAMAGE_WINDOW_CLOSED: 'Damage can no longer be recorded for this booking.',
  DAMAGE_AMOUNT_INVALID: 'The charge cannot be more than the proposed amount.',
  MAKER_CHECKER_VIOLATION: 'The person who recorded the damage cannot decide it. Ask another approver.',
  RANGE_TOO_LARGE: 'Too many bookings in this range. Choose a shorter period.',
  CHARGE_HEAD_ARCHIVED: 'The amenity charge head is archived in billing.',
  NO_BILL_TO: 'The flat has no one to bill.',
  GST_SETTINGS_INVALID: 'GST settings are incomplete.',
  INVALID_STATE: 'This was already changed. Refresh and try again.',
  STALE_VERSION: 'Someone else changed this a moment ago. Reload and try again.',
  FEATURE_NOT_IN_PLAN: 'This is not part of your plan.',
  PERMISSION_DENIED: 'You do not have permission to do this.',
  REAUTH_REQUIRED: 'Please confirm it is you, then try again.',
  RATE_LIMITED: 'Too many tries. Wait a moment and try again.',
  NETWORK_ERROR: 'Cannot reach the server. Check your connection and try again.',
};

/** The error in plain words, with the 409/422 details the spec puts in `errors[0]`. */
export function amenityError(e: unknown): string {
  if (!(e instanceof ApiError)) return e instanceof Error ? e.message : 'Something went wrong. Try again.';
  const d = e.errors?.[0];
  if (e.code === 'VALIDATION_FAILED' && e.errors?.length)
    return e.errors.map(x => (x.field ? `${x.field}: ${x.message}` : x.message)).join(' ');
  if (e.code === 'BOOKING_CAPACITY_FULL' && d && d.remaining != null)
    return `This slot is full (${String(d.remaining)} places left).`;
  if (e.code === 'BOOKING_LIMIT_REACHED' && d && d.limit != null) {
    const per = d.period === 'WEEK' ? 'this week' : d.period === 'MONTH' ? 'this month' : 'active';
    return `The flat has used ${String(d.used)} of ${String(d.limit)} bookings ${per}.`;
  }
  if (e.code === 'BOOKING_DUES_PENDING' && d) {
    const bal = Number(d.balancePaise ?? d.message);
    if (Number.isFinite(bal)) return `Booking unavailable: dues of ${inr(bal)} pending.`;
  }
  if (e.code === 'BOOKING_BLACKED_OUT' && d?.title) return `Closed: ${String(d.title)}.`;
  if (e.code === 'AMENITY_CONFIG_INVALID' && e.errors?.length) return e.errors.map(x => x.message).join(' ');
  return AMENITY_ERROR_TEXT[e.code] ?? e.message;
}

export const plainError = (e: unknown): unknown =>
  e instanceof ApiError
    ? new ApiError(e.status, e.code, amenityError(e), e.errors, e.requestId, e.retryAfterSeconds)
    : e;

export const isStale = (e: unknown) => e instanceof ApiError && e.code === 'STALE_VERSION';
