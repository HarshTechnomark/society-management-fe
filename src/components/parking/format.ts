/**
 * Words, tones and error text shared by the module 19 admin tabs (FE-A owns this file; the other parts may add lines).
 * Every section 12 error code has plain words here so each tab shows the same message.
 */
import type { Tone } from '@/components/ui/Chip';
import { ApiError } from '@/lib/apiClient';
import { inr, shortDate } from '@/lib/money';
import type {
  AllotmentSource,
  AllotmentStatus,
  ChargeMode,
  EndReason,
  EvChargerType,
  Occupancy,
  SizeCategory,
  SlotStatus,
  SlotUsage,
  StructureType,
  Tenure,
  VehicleClass,
} from '@/types/parking.slots';

export const STRUCTURE_LABEL: Record<StructureType, string> = {
  BASEMENT: 'Basement',
  STILT: 'Stilt',
  PODIUM: 'Podium',
  OPEN: 'Open',
  COVERED_SHED: 'Covered shed',
  MECHANICAL_STACK: 'Mechanical stack',
};
export const CLASS_LABEL: Record<VehicleClass, string> = {
  FOUR_WHEELER: 'Car (4-wheeler)',
  TWO_WHEELER: 'Bike (2-wheeler)',
};
export const CLASS_SHORT: Record<VehicleClass, string> = { FOUR_WHEELER: 'Cars', TWO_WHEELER: 'Bikes' };
export const USAGE_LABEL: Record<SlotUsage, string> = {
  RESIDENT: 'Resident',
  GUEST: 'Guest',
  RESERVED: 'Reserved',
  DIFFERENTLY_ABLED: 'Differently abled',
};
export const SIZE_LABEL: Record<SizeCategory, string> = {
  SMALL: 'Small',
  STANDARD: 'Standard',
  LARGE: 'Large',
};
export const EV_LABEL: Record<EvChargerType, string> = {
  AC_SOCKET_15A: 'AC socket 15 A',
  AC_TYPE2: 'AC Type 2',
  DC_CCS2: 'DC CCS2',
  BHARAT_AC001: 'Bharat AC001',
  BHARAT_DC001: 'Bharat DC001',
};
export const SLOT_STATUS_LABEL: Record<SlotStatus, string> = {
  ACTIVE: 'Active',
  OUT_OF_SERVICE: 'Out of service',
  ARCHIVED: 'Archived',
};
export const SLOT_STATUS_TONE: Record<SlotStatus, Tone> = {
  ACTIVE: 'ok',
  OUT_OF_SERVICE: 'warn',
  ARCHIVED: 'neutral',
};
export const OCCUPANCY_LABEL: Record<Occupancy, string> = {
  FREE: 'Free',
  ALLOTTED: 'Allotted',
  GUEST: 'Guest parked',
  OUT_OF_SERVICE: 'Out of service',
};
export const TENURE_LABEL: Record<Tenure, string> = {
  OWNED: 'Owned',
  SOCIETY_ALLOTTED: 'Society allotted',
  RENTED: 'Rented',
  GUEST: 'Guest',
};
export const TENURE_TONE: Record<Tenure, Tone> = {
  OWNED: 'gold',
  SOCIETY_ALLOTTED: 'info',
  RENTED: 'warn',
  GUEST: 'neutral',
};
export const ALLOTMENT_STATUS_LABEL: Record<AllotmentStatus, string> = {
  SCHEDULED: 'Scheduled',
  ACTIVE: 'Active',
  ENDED: 'Ended',
  CANCELLED: 'Cancelled',
};
export const ALLOTMENT_STATUS_TONE: Record<AllotmentStatus, Tone> = {
  SCHEDULED: 'info',
  ACTIVE: 'ok',
  ENDED: 'neutral',
  CANCELLED: 'neutral',
};
export const SOURCE_LABEL: Record<AllotmentSource, string> = {
  ADMIN: 'Admin',
  WAITLIST: 'Waitlist',
  TRANSFER: 'Transfer',
  SWAP: 'Swap',
  MIGRATION: 'Existing record',
  GATE: 'Gate',
  RESIDENT_PREBOOK: 'Resident booking',
};
export const CHARGE_MODE_LABEL: Record<ChargeMode, string> = {
  NONE: 'No charge',
  BILLING_RULE: 'Billing rule',
  MONTHLY_ADHOC: 'Monthly invoice',
};
export const END_REASON_LABEL: Record<EndReason, string> = {
  RELEASED: 'Released',
  REVOKED: 'Revoked',
  EXPIRED: 'Expired',
  UNIT_ARCHIVED: 'Flat archived',
  TRANSFERRED: 'Transferred',
  SWAPPED: 'Swapped',
  PARENT_ENDED: 'Owner allotment ended',
  CHECKED_OUT: 'Checked out',
  NO_SHOW: 'No show',
  CANCELLED: 'Cancelled',
};

/** Options of a `Select` from a label map. */
export const optionsOf = <K extends string>(labels: Record<K, string>, keys?: readonly K[]) =>
  (keys ?? (Object.keys(labels) as K[])).map(k => ({ value: k, label: labels[k] }));

/** "1 Nov 2026 to open" / "1 Nov 2026 to 30 Nov 2026". */
export const rangeText = (from: string, to: string | null) =>
  `${shortDate(from)} to ${to ? shortDate(to) : 'open-ended'}`;

/** "Monthly invoice · ₹500" or "No charge". */
export const chargeText = (mode: ChargeMode, monthlyPaise: number) =>
  mode === 'NONE'
    ? CHARGE_MODE_LABEL.NONE
    : `${CHARGE_MODE_LABEL[mode] ?? mode} · ${inr(monthlyPaise)}/month`;

/** Plain words for the module 19 error codes (spec 12). */
export const PARKING_ERROR_TEXT: Record<string, string> = {
  SLOT_NOT_FOUND: 'This slot no longer exists or is archived.',
  ALLOTMENT_NOT_FOUND: 'This allotment no longer exists.',
  VEHICLE_NOT_FOUND: 'This vehicle no longer exists.',
  STICKER_NOT_FOUND: 'This sticker no longer exists.',
  VIOLATION_NOT_FOUND: 'This complaint no longer exists.',
  WAITLIST_ENTRY_NOT_FOUND: 'This waitlist entry no longer exists.',
  DRAW_NOT_FOUND: 'This lottery draw was not found.',
  DOCUMENT_NOT_FOUND: 'This document was not uploaded.',
  UNIT_NOT_FOUND: 'That flat was not found.',
  LOCATION_NOT_FOUND: 'That place was not found.',
  VISITOR_ENTRY_NOT_FOUND: 'This visit no longer exists or has left.',
  SLOT_CODE_EXISTS: 'Another slot already uses this code.',
  UNIT_ALREADY_LINKED_TO_SLOT: 'That parking unit is already linked to another slot.',
  SLOT_HAS_ALLOTMENTS: 'This slot is allotted or on offer. End the allotment first.',
  SLOT_HAS_HISTORY: 'This slot has been used before, so it can only be archived.',
  SLOT_ALREADY_ALLOTTED: 'This slot is already allotted for those dates.',
  SLOT_ON_OFFER: 'This slot is on offer to a flat on the waitlist.',
  ALLOTMENT_HAS_RENTAL: 'This allotment is rented out. End the rental first.',
  VEHICLE_ALREADY_REGISTERED: 'This vehicle is already registered.',
  STICKER_NUMBER_EXISTS: 'Another sticker already has this number.',
  TAG_UID_IN_USE: 'This RFID tag is already in use.',
  FASTAG_IN_USE: 'This FASTag is already in use.',
  VEHICLE_HAS_ACTIVE_STICKER: 'This vehicle already has a sticker of this type.',
  WAITLIST_ALREADY_JOINED: 'This flat is already on the waitlist.',
  NOT_HEAD_OF_QUEUE: 'Another flat is ahead in the queue.',
  DRAW_PENDING_CONFIRMATION: 'A lottery draw is waiting for confirmation.',
  GUEST_SLOT_UNAVAILABLE: 'This guest slot is taken at that time.',
  NO_FREE_GUEST_SLOT: 'No guest slot is free.',
  GUEST_ALREADY_PARKED: 'This guest is already parked.',
  INVALID_STATE: 'This was already changed. Refresh and try again.',
  STALE_VERSION: 'Someone else changed this a moment ago. Refresh and try again.',
  MAKER_CHECKER_VIOLATION: 'A second person must confirm this.',
  IDEMPOTENCY_KEY_REUSED: 'This was already sent with different details. Try again.',
  LOCATION_INVALID: 'Choose an active floor or area.',
  PARKING_UNIT_INVALID: 'Choose an active parking-only unit, on a resident slot.',
  EV_METER_INVALID: 'That EV meter cannot be used yet.',
  SLOT_OUT_OF_SERVICE: 'This slot is out of service.',
  SLOT_NOT_ALLOTTABLE: 'Guest and reserved slots cannot be allotted to a flat.',
  SLOT_NOT_GUEST: 'This is not a guest slot.',
  SLOT_CLASS_MISMATCH: 'Both slots must be for the same kind of vehicle.',
  UNIT_NOT_ELIGIBLE: 'Choose a flat, shop or office (not the current flat or a parking-only unit).',
  REASON_REQUIRED: 'Give a reason (at least 5 characters).',
  ALLOTMENT_DATES_INVALID: 'Check the dates: within a year back or ahead, and the end not before the start.',
  PARKING_UNIT_OWNER_MISMATCH: 'The owner of this flat does not own the parking unit linked to this slot.',
  DOCUMENT_REQUIRED: 'Attach the allotment letter or sale deed extract for an owned slot.',
  RENTAL_PARENT_INVALID: 'A rental needs an active owner or society allotment on the same slot.',
  RENTAL_OF_RENTED: 'A rented slot cannot be rented out again.',
  RENTAL_SAME_UNIT: 'The renter must be a different flat.',
  RENTAL_OUTSIDE_PARENT: 'The rental dates must fall inside the holder’s dates.',
  CHARGE_INVALID: 'A monthly invoice needs an amount above zero.',
  VEHICLE_NUMBER_INVALID: 'Check the registration number.',
  PLATE_FORMAT_NOT_ALLOWED: 'Only Indian registration numbers are allowed.',
  VEHICLE_LIMIT_EXCEEDED: 'This flat already has the most vehicles allowed.',
  OWNER_NOT_LINKED: 'The owner is not linked to this flat.',
  GUEST_WINDOW_INVALID: 'Check the guest parking times.',
  GUEST_BOOKING_LIMIT: 'This flat has booked the most guest slots allowed for that day.',
  STICKER_VEHICLE_NOT_ACTIVE: 'The vehicle must be active to get a sticker.',
  VIOLATION_PHOTO_REQUIRED: 'Add at least one photo.',
  VIOLATION_PLACE_REQUIRED: 'Say where it happened.',
  VIOLATION_SELF_REPORT: 'You cannot report your own flat.',
  VIOLATION_NOT_FINEABLE: 'This complaint cannot be fined.',
  FINE_AMOUNT_INVALID: 'Check the fine amount.',
  WAITLIST_NOT_ELIGIBLE: 'This flat cannot join the waitlist.',
  WAITLIST_DUES_OUTSTANDING: 'This flat has unpaid dues above the limit.',
  EV_PREFERENCE_MISMATCH: 'This flat asked for an EV slot.',
  OFFER_EXPIRED: 'The offer has expired.',
  DRAW_NO_ENTRIES: 'Nobody is waiting for this kind of slot.',
  DRAW_SLOTS_INVALID: 'Some chosen slots are not free.',
  FILE_NOT_LINKABLE: 'The file could not be attached. Upload it again.',
  CHARGE_HEAD_NOT_FOUND: 'The charge head PARKING is missing in billing setup.',
  CHARGE_HEAD_ARCHIVED: 'The charge head PARKING is archived in billing setup.',
  NO_BILL_TO: 'Nobody can be billed for this flat (no owner or tenant).',
  FEATURE_NOT_IN_PLAN: 'This is not part of your plan.',
  REAUTH_REQUIRED: 'Please confirm it is you, then try again.',
  PERMISSION_DENIED: 'You do not have access to do this.',
  RATE_LIMITED: 'Too many tries. Wait a moment and try again.',
  NETWORK_ERROR: 'Cannot reach the server. Check your connection and try again.',
};

export const parkingError = (e: unknown): string => {
  if (!(e instanceof ApiError)) return e instanceof Error ? e.message : 'Something went wrong. Try again.';
  if (e.code === 'VALIDATION_FAILED' && e.errors?.length)
    return e.errors.map(x => (x.field ? `${x.field}: ${x.message}` : x.message)).join(' ');
  if (e.code === 'SLOT_CODE_EXISTS' && e.errors?.length) {
    const codes = e.errors.map(x => String(x.slotCode ?? x.message)).filter(Boolean);
    if (codes.length) return `These codes are already used: ${codes.join(', ')}.`;
  }
  return PARKING_ERROR_TEXT[e.code] ?? e.message;
};

/** The error as `ErrorState` shows it: readable, keeping the support reference. */
export const plainError = (e: unknown): unknown =>
  e instanceof ApiError
    ? new ApiError(e.status, e.code, parkingError(e), e.errors, e.requestId, e.retryAfterSeconds)
    : e;

export const isPlanError = (e: unknown) =>
  e instanceof ApiError && e.status === 402 && e.code === 'FEATURE_NOT_IN_PLAN';
export const isStale = (e: unknown) => e instanceof ApiError && e.code === 'STALE_VERSION';

/** Field errors of a 400 or 422: `{ field: message }`. */
export function fieldErrorsOf(e: unknown): Record<string, string> {
  if (!(e instanceof ApiError) || !e.errors || e.code === 'SLOT_CODE_EXISTS') return {};
  return Object.fromEntries(e.errors.filter(x => x.field).map(x => [x.field, x.message]));
}

/** Rupees typed by a person ("500" or "499.50") to paise; null when not a valid amount. */
export function rupeesToPaise(text: string): number | null {
  const t = text.trim().replace(/,/g, '');
  if (t === '') return 0;
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return null;
  return Math.round(Number(t) * 100);
}
export const paiseToRupees = (p: number) => (p % 100 === 0 ? String(p / 100) : (p / 100).toFixed(2));
