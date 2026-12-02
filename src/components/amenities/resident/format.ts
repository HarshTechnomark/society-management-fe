import type { Tone } from '@/components/ui/Chip';
import { ApiError } from '@/lib/apiClient';
import { inr } from '@/lib/money';
import { whenText } from '../settlement';
import type {
  AmenityType,
  BookingShort,
  BookingStatus,
  CancellationTier,
  MyAmenity,
  QuoteProblem,
  SlotState,
} from '@/types/amenities';

export const TYPE_LABEL: Record<AmenityType, string> = {
  CLUBHOUSE: 'Clubhouse',
  PARTY_HALL: 'Party hall',
  GYM: 'Gym',
  POOL: 'Swimming pool',
  COURT: 'Court',
  GUEST_ROOM: 'Guest room',
  TERRACE: 'Terrace',
  GARDEN: 'Garden',
  OTHER: 'Amenity',
};

export const STATUS_CHIP: Record<BookingStatus, [string, Tone]> = {
  WAITLISTED: ['Waitlisted', 'neutral'],
  PENDING_APPROVAL: ['Awaiting approval', 'info'],
  HELD: ['Payment pending', 'warn'],
  CONFIRMED: ['Confirmed', 'ok'],
  CHECKED_IN: ['Checked in', 'ok'],
  COMPLETED: ['Completed', 'neutral'],
  CANCELLED: ['Cancelled', 'bad'],
  NO_SHOW: ['No-show', 'bad'],
  REJECTED: ['Rejected', 'bad'],
  EXPIRED: ['Expired', 'neutral'],
};
/** A held offer reads differently from a payment hold. */
export function statusChip(b: Pick<BookingShort, 'status' | 'holdReason'>): [string, Tone] {
  if (b.status === 'HELD' && b.holdReason === 'OFFER') return ['Slot offered', 'gold'];
  return STATUS_CHIP[b.status] ?? [b.status, 'neutral'];
}

export const SLOT_TEXT: Record<SlotState, string> = {
  AVAILABLE: 'Available',
  FEW_LEFT: 'Few left',
  FULL: 'Full',
  BOOKED: 'Booked',
  SOCIETY_EVENT: 'Society event',
  BLACKOUT: 'Closed',
  CLOSED: 'Closed',
  PAST: 'Past',
  NOT_YET_OPEN: 'Not open yet',
};
export const bookable = (s: SlotState) => s === 'AVAILABLE' || s === 'FEW_LEFT';
export const taken = (s: SlotState) => s === 'FULL' || s === 'BOOKED';

const NOT_ELIGIBLE: Record<string, string> = {
  RELATION: 'Your role in the flat cannot book this amenity.',
  RENTED_OWNER: 'Owners of rented flats cannot book this amenity.',
  NO_LINK: 'You are not linked to this flat.',
};
export const notEligibleText = (r: string | null) =>
  (r && NOT_ELIGIBLE[r]) || r || 'You cannot book this amenity.';

/** "₹1,500/hour", "₹4,000/slot", "₹1,500/booking" (free duration, one price), "₹2,500/night" or "Free" (my rate). */
export function rateText(a: Pick<MyAmenity, 'myRatePaise' | 'slotModel' | 'pricingModel'>): string {
  if (a.myRatePaise <= 0 || a.pricingModel === 'FREE') return 'Free';
  const per =
    a.slotModel === 'NIGHTLY'
      ? 'night'
      : a.pricingModel === 'PER_HOUR'
        ? 'hour'
        : a.slotModel === 'FREE_DURATION'
          ? 'booking'
          : 'slot';
  return `${inr(a.myRatePaise)}/${per}`;
}

const pct = (s: string) => {
  const n = Number(s);
  return Number.isFinite(n) ? `${Math.round(n * 100) / 100} %` : s;
};
const IST = 'Asia/Kolkata';
export { whenText };
/** "16:30" in India time. */
export function clockIST(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleTimeString('en-GB', { timeZone: IST, hour: '2-digit', minute: '2-digit', hour12: false });
}
/** "Sat 14 Nov" from `YYYY-MM-DD`. */
export function dayText(date: string): string {
  const d = new Date(`${date}T00:00:00Z`);
  return Number.isNaN(d.getTime())
    ? date
    : d.toLocaleDateString('en-IN', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' });
}

/**
 * Cancellation tiers in words from the start time: "Full refund until 11 Nov, 5:00 pm · 50 % until 13 Nov, 5:00 pm ·
 * no refund after that", plus the cut-off.
 */
export function tiersInWords(
  tiers: CancellationTier[],
  startAt: string | null,
  cutoffMinutes: number,
): string[] {
  if (!startAt || tiers.length === 0) return ['No refund on cancellation.'];
  const start = Date.parse(startAt);
  const sorted = [...tiers].sort((a, b) => b.minHoursBefore - a.minHoursBefore);
  const out: string[] = [];
  for (const t of sorted) {
    const p = Number(t.refundPct);
    const until = whenText(start - t.minHoursBefore * 3_600_000);
    if (p <= 0) continue;
    out.push(`${p >= 100 ? 'Full refund' : `${pct(t.refundPct)} refund`} if cancelled before ${until}`);
  }
  const last = sorted[sorted.length - 1];
  if (!last || Number(last.refundPct) <= 0 || last.minHoursBefore > 0) out.push('No refund after that.');
  if (out.length === 1 && out[0] === 'No refund after that.') out[0] = 'No refund on cancellation.';
  if (cutoffMinutes > 0) out.push(`Cancellation closes at ${whenText(start - cutoffMinutes * 60_000)}.`);
  return out;
}

const LIMIT_WORD: Record<string, string> = { WEEK: 'this week', MONTH: 'this month' };
function limitText(d: Record<string, unknown>): string | null {
  const limit = Number(d.limit);
  const used = Number(d.used);
  if (!Number.isFinite(limit) || !Number.isFinite(used)) return null;
  if (d.period === 'ACTIVE') return `You already have ${used} of ${limit} active bookings.`;
  return `You have used ${used} of ${limit} bookings ${LIMIT_WORD[String(d.period)] ?? 'in this period'}.`;
}

/** Words for the section 12 codes the resident calls return. */
export const AMENITY_TEXT: Record<string, string> = {
  VALIDATION_FAILED: 'Some details are not valid. Check them and try again.',
  PERMISSION_DENIED: 'You are not allowed to book for this flat. Ask the owner or tenant.',
  FEATURE_NOT_IN_PLAN: 'Amenity booking is not part of your society’s plan.',
  AMENITY_NOT_FOUND: 'This amenity is not available.',
  UNIT_NOT_FOUND: 'This flat was not found.',
  BOOKING_NOT_FOUND: 'This booking was not found.',
  BOOKING_SLOT_TAKEN: 'Someone just booked this slot. Pick another one or join the waitlist.',
  BOOKING_CAPACITY_FULL: 'This slot just filled up. Pick another one or join the waitlist.',
  BOOKING_BLACKED_OUT: 'The amenity is closed at this time.',
  BOOKING_HOLD_EXPIRED: 'The hold on this slot has expired. Book again.',
  AMENITY_INACTIVE: 'This amenity is closed for bookings.',
  BOOKING_SLOT_INVALID: 'Pick one of the listed slots.',
  BOOKING_OUTSIDE_HOURS: 'This time is outside the opening hours.',
  BOOKING_DURATION_INVALID: 'This length of booking is not allowed.',
  BOOKING_NOTICE_TOO_SHORT: 'This is too soon to book. Pick a later time.',
  BOOKING_TOO_FAR_AHEAD: 'Bookings for this date are not open yet.',
  BOOKING_HEADCOUNT_INVALID: 'Too many people for this amenity.',
  BOOKING_NOT_ELIGIBLE: 'You cannot book this amenity.',
  BOOKING_GUEST_RATE_NOT_ALLOWED: 'Bookings for guests are not allowed here.',
  BOOKING_LIMIT_REACHED: 'You have reached the booking limit for your flat.',
  BOOKING_DUES_PENDING: 'Booking unavailable: your flat has dues pending.',
  BOOKING_CANCEL_WINDOW_CLOSED: 'It is too late to cancel this booking.',
  WAITLIST_DISABLED: 'This amenity has no waitlist.',
  WAITLIST_LIMIT_REACHED: 'Your flat is already on the most waitlists allowed.',
  CHARGE_HEAD_ARCHIVED: 'Booking charges are not set up. Contact the society office.',
  NO_BILL_TO: 'Your flat has no billing contact. Contact the society office.',
  GST_SETTINGS_INVALID: 'The society’s tax settings need attention. Contact the office.',
  GATEWAY_NOT_CONFIGURED: 'Online payment is not available. Contact the society office.',
  STALE_VERSION: 'This booking changed in the meantime. Reload and try again.',
  INVALID_STATE: 'This booking cannot be changed now. Reload the page.',
  IDEMPOTENCY_KEY_REUSED: 'This request was already sent with different details. Try again.',
  SOCIETY_SUSPENDED: 'New bookings and cancellations are paused while the society is suspended.',
  SOCIETY_CLOSED: 'This society is closed.',
  RATE_LIMITED: 'Too many tries. Wait a little and try again.',
};

/** Plain words for one problem or error code with its details (limit counts, dues amount, blackout title). */
export function codeText(code: string, details: Record<string, unknown> = {}, fallback = ''): string {
  if (code === 'BOOKING_DUES_PENDING') {
    const b = Number(details.balancePaise ?? details.message);
    return Number.isFinite(b) && b > 0
      ? `Booking unavailable: dues of ${inr(b)} pending.`
      : AMENITY_TEXT[code];
  }
  if (code === 'BOOKING_LIMIT_REACHED') return limitText(details) ?? AMENITY_TEXT[code];
  if (code === 'BOOKING_CAPACITY_FULL' && Number.isFinite(Number(details.remaining)))
    return Number(details.remaining) > 0
      ? `Only ${Number(details.remaining)} places are left in this slot.`
      : AMENITY_TEXT[code];
  if (code === 'BOOKING_BLACKED_OUT' && details.title) return `Closed: ${String(details.title)}.`;
  if (code === 'BOOKING_NOT_ELIGIBLE' && details.reason) return notEligibleText(String(details.reason));
  return AMENITY_TEXT[code] ?? (fallback || code);
}
export const problemText = (p: QuoteProblem) => codeText(p.code, p.details ?? {}, p.message);

export function amenityError(e: unknown): string {
  if (!(e instanceof ApiError)) return e instanceof Error ? e.message : 'Something went wrong. Try again.';
  if (e.code === 'VALIDATION_FAILED' && e.errors?.length)
    return (
      e.errors
        .map(x => x.message)
        .filter(Boolean)
        .join(' ') || AMENITY_TEXT.VALIDATION_FAILED
    );
  return codeText(e.code, (e.errors?.[0] as Record<string, unknown> | undefined) ?? {}, e.message);
}
export function plainAmenityError(e: unknown): unknown {
  return e instanceof ApiError
    ? new ApiError(e.status, e.code, amenityError(e), e.errors, e.requestId, e.retryAfterSeconds)
    : e;
}
/** True when the error or problem is the dues block (the screen offers "Pay dues"). */
export const isDues = (code: string | undefined) => code === 'BOOKING_DUES_PENDING';
/** True when the slot is taken and the waitlist may be offered. */
export function waitlistOffered(e: unknown): boolean {
  if (!(e instanceof ApiError)) return false;
  if (e.code !== 'BOOKING_SLOT_TAKEN' && e.code !== 'BOOKING_CAPACITY_FULL') return false;
  return (e.errors?.[0] as Record<string, unknown> | undefined)?.waitlistAllowed === true;
}

export { depositSettlement, type Settlement } from '../settlement';
