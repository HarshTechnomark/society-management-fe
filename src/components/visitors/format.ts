import type { Tone } from '@/components/ui/Chip';
import { ApiError } from '@/lib/apiClient';
import type { DeliveryStatus, EntryStatus, PassStatus, VisitorType, Weekday } from '@/types/visitors';
export { ago, dateTime } from '@/components/approvals/format';

export const TYPE_LABEL: Record<VisitorType, string> = {
  GUEST: 'Guest',
  DELIVERY: 'Delivery',
  CAB: 'Cab',
  SERVICE: 'Service',
  OTHER: 'Other',
};

export const ENTRY_LABEL: Record<EntryStatus, string> = {
  WAITING: 'Waiting',
  APPROVED: 'Approved',
  DENIED: 'Denied',
  TIMED_OUT: 'No answer',
  CANCELLED: 'Cancelled',
  INSIDE: 'Inside',
  EXITED: 'Exited',
  AUTO_EXITED: 'Auto exited',
};
export const ENTRY_TONE: Record<EntryStatus, Tone> = {
  WAITING: 'warn',
  APPROVED: 'info',
  DENIED: 'bad',
  TIMED_OUT: 'warn',
  CANCELLED: 'neutral',
  INSIDE: 'ok',
  EXITED: 'neutral',
  AUTO_EXITED: 'neutral',
};

export const PASS_LABEL: Record<PassStatus, string> = {
  ACTIVE: 'Active',
  USED: 'Used',
  EXPIRED: 'Expired',
  CANCELLED: 'Cancelled',
};
export const PASS_TONE: Record<PassStatus, Tone> = {
  ACTIVE: 'ok',
  USED: 'neutral',
  EXPIRED: 'neutral',
  CANCELLED: 'bad',
};

export const DELIVERY_LABEL: Record<DeliveryStatus, string> = {
  AT_GATE: 'At the gate',
  COLLECTED: 'Collected',
  RETURNED: 'Returned',
};
export const DELIVERY_TONE: Record<DeliveryStatus, Tone> = {
  AT_GATE: 'warn',
  COLLECTED: 'ok',
  RETURNED: 'neutral',
};

export const WEEKDAY_LABEL: Record<Weekday, string> = {
  MON: 'Mon',
  TUE: 'Tue',
  WED: 'Wed',
  THU: 'Thu',
  FRI: 'Fri',
  SAT: 'Sat',
  SUN: 'Sun',
};

/** "10:05 am" in India time. */
export function timeText(iso: string | null | undefined): string {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '-';
  return d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' });
}

/** "3 Nov, 10:05 am" in India time. */
export function shortDateTime(iso: string | null | undefined): string {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '-';
  return d.toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
    timeZone: 'Asia/Kolkata',
  });
}

/** "45 min", "3 h", "2 days" since `iso`. */
export function age(iso: string | null | undefined, now = Date.now()): string {
  if (!iso) return '-';
  const m = Math.max(0, Math.floor((now - Date.parse(iso)) / 60000));
  if (!Number.isFinite(m)) return '-';
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  return h < 48 ? `${h} h` : `${Math.floor(h / 24)} days`;
}

export function hoursText(h: number): string {
  if (h < 1) return 'Under 1 h';
  if (h < 48) return `${h} h`;
  return `${Math.floor(h / 24)} days`;
}

/** Plain words for the module 17 error codes (spec 12). */
export const GATE_ERROR_TEXT: Record<string, string> = {
  VISITOR_ENTRY_NOT_FOUND: 'This visit no longer exists.',
  PASS_NOT_FOUND: 'This pass no longer exists.',
  DELIVERY_NOT_FOUND: 'This parcel no longer exists.',
  DEVICE_NOT_FOUND: 'This device no longer exists.',
  GUARD_PIN_NOT_FOUND: 'This guard has no PIN on the device.',
  SHIFT_NOT_FOUND: 'This shift no longer exists.',
  CHECKPOINT_NOT_FOUND: 'This checkpoint no longer exists.',
  ROUND_NOT_FOUND: 'This patrol round no longer exists.',
  INCIDENT_NOT_FOUND: 'This incident no longer exists.',
  SOS_NOT_FOUND: 'This SOS alert no longer exists.',
  BLACKLIST_ENTRY_NOT_FOUND: 'This blacklist entry no longer exists.',
  ACCESS_CARD_NOT_FOUND: 'This card no longer exists.',
  KEY_ENTRY_NOT_FOUND: 'This key entry no longer exists.',
  PHOTO_NOT_AVAILABLE: 'The photo was removed after 30 days.',
  UNIT_NOT_FOUND: 'That flat was not found.',
  SHIFT_OVERLAP: 'The guard already has a shift at that time.',
  INVALID_STATE: 'This was already changed. Refresh and try again.',
  STALE_VERSION: 'Someone else changed this a moment ago. Refresh and try again.',
  CHECKPOINT_IN_USE: 'A patrol plan still uses this checkpoint. Remove it from the plan first.',
  CHECKPOINT_NAME_TAKEN: 'Another checkpoint already has this name.',
  NFC_TAG_IN_USE: 'This NFC tag is on another checkpoint.',
  SOS_ALREADY_ACKNOWLEDGED: 'Someone else acknowledged this SOS first.',
  BLACKLIST_DUPLICATE: 'This mobile or vehicle is already on the blacklist.',
  DEVICE_NAME_TAKEN: 'Another device already has this name.',
  CARD_NUMBER_IN_USE: 'A card with this number is already in use.',
  RFID_IN_USE: 'A card with this RFID is already in use.',
  KEY_ALREADY_OUT: 'This key is already out.',
  GATE_INVALID: 'Choose an active gate.',
  LOCATION_INVALID: 'Choose an active place.',
  GUARD_NOT_ELIGIBLE: 'This person is not an active guard.',
  SHIFT_TIMES_INVALID: 'A shift is 1 to 16 hours long and starts within the next 60 days.',
  PASS_WINDOW_INVALID: 'Check the dates and times of the pass.',
  PASS_LIMIT_REACHED: 'This flat already has 50 active passes.',
  CHECKPOINT_NOT_ACTIVE: 'A plan uses a checkpoint that is archived.',
  PATROL_WINDOW_OVERLAP: 'The round window is longer than the gap between start times.',
  ASSIGNEE_NOT_ELIGIBLE: 'This person cannot handle incidents.',
  TICKET_NOT_FOUND: 'That helpdesk ticket was not found.',
  BLACKLIST_NAME_ONLY_BLOCK: 'A name-only entry can only be Watch. Add a mobile or vehicle number to block.',
  DEPOSIT_UNIT_REQUIRED: 'A deposit needs a flat.',
  DEDUCTION_EXCEEDS_DEPOSIT: 'The deduction is more than the deposit.',
  REPLACED_CARD_INVALID: 'The replaced card must be a lost card.',
  DUE_BACK_INVALID: 'The key must be due back between 15 minutes and 30 days from now.',
  EXPORT_TOO_LARGE: 'The export is over 10,000 rows. Choose a shorter period.',
  FILE_NOT_LINKABLE: 'The photo could not be attached. Upload it again.',
  USAGE_LIMIT_EXCEEDED: 'Your plan allows no more guard devices. Revoke one or upgrade the plan.',
  FEATURE_NOT_IN_PLAN: 'This is not part of your plan.',
  REAUTH_REQUIRED: 'Please confirm it is you, then try again.',
  RATE_LIMITED: 'Too many tries. Wait a moment and try again.',
  NETWORK_ERROR: 'Cannot reach the server. Check your connection and try again.',
};

export const gateError = (e: unknown): string => {
  if (!(e instanceof ApiError)) return e instanceof Error ? e.message : 'Something went wrong. Try again.';
  if (e.code === 'VALIDATION_FAILED' && e.errors?.length)
    return e.errors.map(x => (x.field ? `${x.field}: ${x.message}` : x.message)).join(' ');
  return GATE_ERROR_TEXT[e.code] ?? e.message;
};

/** The error as `ErrorState` shows it: readable, keeping the support reference. */
export const plainError = (e: unknown): unknown =>
  e instanceof ApiError
    ? new ApiError(e.status, e.code, gateError(e), e.errors, e.requestId, e.retryAfterSeconds)
    : e;

export const isPlanError = (e: unknown) =>
  e instanceof ApiError && e.status === 402 && e.code === 'FEATURE_NOT_IN_PLAN';

/** Field errors of a 400 or 422: `{ field: message }`. */
export function fieldErrorsOf(e: unknown): Record<string, string> {
  if (!(e instanceof ApiError) || !e.errors) return {};
  return Object.fromEntries(e.errors.filter(x => x.field).map(x => [x.field, x.message]));
}

/** Masked mobile `98XXXXX678` from any number; the API masks already, this is for display fallbacks. */
export const last4 = (s: string | null) => (s ? `XXXXXX${s}` : '-');

/** `MH12AB1234`: uppercase without spaces or hyphens (BR-17-15). */
export const normaliseVehicle = (v: string) => v.toUpperCase().replace(/[\s-]/g, '');

/** `+91 98200 11111` → `9820011111` (BR-17-14). */
export const normaliseMobile = (v: string) => v.replace(/\D/g, '').replace(/^(91|0)(?=\d{10}$)/, '');

/** A datetime-local value (India time) as ISO with offset. */
export function localToIso(v: string): string {
  return v ? `${v.length === 16 ? `${v}:00` : v}+05:30` : '';
}

/** ISO → datetime-local value in India time. */
export function isoToLocal(iso: string): string {
  const d = new Date(Date.parse(iso) + 330 * 60000);
  return Number.isNaN(d.getTime()) ? '' : d.toISOString().slice(0, 16);
}
