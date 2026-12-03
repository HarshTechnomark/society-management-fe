/** Words, chips and error texts of the module 19 violation screens (admin, gate, resident). */
import type { Tone } from '@/components/ui/Chip';
import { ApiError } from '@/lib/apiClient';
import type { ViolationSource, ViolationStatus, ViolationType } from '@/types/parking.violations';

/** Plan keys (spec 19 section 2.2). */
export const FEATURE = {
  fines: 'parking.parking_fines',
  residentViolations: 'parking.parking_violations',
  blockMyCar: 'parking.block_my_car_alert',
  repeatOffenders: 'parking.repeat_offender_handling',
} as const;

export const TYPE_LABEL: Record<ViolationType, string> = {
  WRONG_SLOT: 'Wrong slot',
  UNREGISTERED_VEHICLE: 'Unregistered vehicle',
  BLOCKING: 'Blocking',
  DOUBLE_PARKING: 'Double parking',
  NO_PARKING_ZONE: 'No parking zone',
  GUEST_OVERSTAY: 'Guest overstay',
  OTHER: 'Other',
};
/** 11.2 resident words for the three report types. */
export const RESIDENT_TYPE_LABEL: Partial<Record<ViolationType, string>> = {
  WRONG_SLOT: 'Car in my slot',
  BLOCKING: 'Blocking my car',
  OTHER: 'Other',
};

export const STATUS_CHIP: Record<ViolationStatus, [string, Tone]> = {
  OPEN: ['Open', 'warn'],
  OWNER_NOTIFIED: ['Owner told', 'info'],
  ACKNOWLEDGED: ['Moving', 'info'],
  ESCALATED: ['Escalated', 'bad'],
  RESOLVED: ['Resolved', 'ok'],
  DISMISSED: ['Dismissed', 'neutral'],
};

export const SOURCE_LABEL: Record<ViolationSource, string> = {
  RESIDENT: 'Resident',
  GUARD: 'Guard',
  ADMIN: 'Office',
  SYSTEM: 'Gate camera',
};

export const isFinal = (s: ViolationStatus) => s === 'RESOLVED' || s === 'DISMISSED';

/** "12 min", "3 h", "2 d" since an instant. */
export function ageText(iso: string, now = Date.now()): string {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return '';
  const min = Math.max(0, Math.floor((now - t) / 60_000));
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  if (h < 48) return `${h} h`;
  return `${Math.floor(h / 24)} d`;
}

/** "17 Nov, 18:05" in India time. */
export function whenIST(iso: string | null | undefined): string {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

/** Where the violation is: slot code, else the place text. */
export function placeText(v: {
  slot?: { slotCode: string } | null;
  slotCode?: string | null;
  locationText?: string | null;
}) {
  const code = v.slot?.slotCode ?? v.slotCode ?? null;
  if (code) return `Slot ${code}`;
  return v.locationText ?? 'Place not given';
}

/** Rule BR-19-40 on the form: 1 to 5 photos, and a place. Plate 4 to 16 characters when given. */
export const LIMITS = {
  photosMin: 1,
  photosMax: 5,
  placeMin: 3,
  placeMax: 120,
  noteMax: 500,
  regNoMin: 4,
  regNoMax: 16,
  resolutionNoteMax: 300,
  reasonMin: 5,
  reasonMax: 300,
  fineMinPaise: 100,
  fineMaxPaise: 1_000_000,
  fineDescriptionMin: 5,
  fineDescriptionMax: 300,
} as const;

export const VIOLATION_TEXT: Record<string, string> = {
  VALIDATION_FAILED: 'Check the highlighted fields.',
  VIOLATION_NOT_FOUND: 'This report is no longer available.',
  SLOT_NOT_FOUND: 'That slot was not found.',
  LOCATION_NOT_FOUND: 'That place was not found.',
  UNIT_NOT_FOUND: 'Choose one of your flats.',
  INVALID_STATE: 'This report has already moved on. Refresh and try again.',
  STALE_VERSION: 'Someone else changed this report. Refresh and try again.',
  IDEMPOTENCY_KEY_REUSED: 'This was already sent.',
  VIOLATION_PHOTO_REQUIRED: 'Add at least one photo (up to 5).',
  VIOLATION_PLACE_REQUIRED: 'Say where the vehicle is: a slot or a place.',
  VEHICLE_NUMBER_INVALID: 'That vehicle number does not look right. Use a number such as MH 12 AB 1234.',
  FILE_NOT_LINKABLE: 'A photo could not be attached. Take it again.',
  REASON_REQUIRED: 'Give a reason of 5 to 300 characters.',
  VIOLATION_SELF_REPORT: 'This vehicle is registered to your own flat.',
  VIOLATION_NOT_FINEABLE:
    'Only a resolved, confirmed violation of a known flat that is not fined yet can be fined.',
  FINE_AMOUNT_INVALID: 'The fine must be between ₹1 and ₹10,000.',
  MAKER_CHECKER_VIOLATION: 'You reported this violation, so another person must levy the fine.',
  REAUTH_REQUIRED: 'Confirm it is you to levy a fine.',
  FEATURE_NOT_IN_PLAN: 'This is not part of the society’s plan.',
  PERMISSION_DENIED: 'You are not allowed to do this.',
  RATE_LIMITED: 'Too many reports. Wait a while and try again.',
  SOCIETY_SUSPENDED: 'While the society is suspended, only “Blocking my car” alerts can be sent.',
  DEVICE_NOT_PAIRED: 'This browser is not a paired gate device. Ask the office to pair it.',
  DEVICE_REVOKED: 'This gate device was switched off by the office.',
};

export function violationError(e: unknown): string {
  if (!(e instanceof ApiError)) return e instanceof Error ? e.message : 'Something went wrong. Try again.';
  if (e.code === 'RATE_LIMITED' && e.retryAfterSeconds)
    return `Too many reports. Try again in ${Math.ceil(e.retryAfterSeconds / 60)} min.`;
  if (e.code === 'VALIDATION_FAILED' && e.errors?.length)
    return (
      e.errors
        .map(x => x.message)
        .filter(Boolean)
        .join(' ') || VIOLATION_TEXT.VALIDATION_FAILED
    );
  return VIOLATION_TEXT[e.code] ?? e.message;
}

/** Text check of an optional plate. */
export function plateProblem(v: string): string | null {
  const t = v.trim();
  if (!t) return null;
  if (t.length < LIMITS.regNoMin || t.length > LIMITS.regNoMax) return 'Use 4 to 16 letters and digits.';
  if (!/^[A-Za-z0-9 .-]+$/.test(t)) return 'Use letters and digits only.';
  return null;
}
