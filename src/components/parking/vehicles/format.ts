import type { Tone } from '@/components/ui/Chip';
import { ApiError } from '@/lib/apiClient';
import type {
  FuelType,
  PlateFormat,
  StickerStatus,
  TagType,
  VehicleClass,
  VehicleStatus,
  VehicleWarning,
} from '@/services/parking.vehicles';
export { dayText } from '@/components/amenities/admin/format';
export { isPlanError } from '@/components/visitors/format';

/** Plan keys of part B (spec 19 section 2.2). */
export const PARKING_FEATURE = {
  registry: 'parking.vehicle_registry',
  stickers: 'parking.stickers_rfid_tags',
  renewal: 'parking.sticker_renewal_cycle',
  lookup: 'parking.guard_vehicle_lookup',
  charges: 'parking.parking_charges',
  limits: 'parking.vehicle_limits',
} as const;

export const CLASS_LABEL: Record<VehicleClass, string> = {
  FOUR_WHEELER: 'Four-wheeler',
  TWO_WHEELER: 'Two-wheeler',
};
export const FUEL_LABEL: Record<FuelType, string> = {
  PETROL: 'Petrol',
  DIESEL: 'Diesel',
  CNG: 'CNG',
  LPG: 'LPG',
  EV: 'Electric',
  HYBRID: 'Hybrid',
  OTHER: 'Other',
};
export const PLATE_LABEL: Record<PlateFormat, string> = {
  STANDARD: 'Standard',
  BH_SERIES: 'BH series',
  OTHER: 'Other format',
};
export const VEHICLE_STATUS_LABEL: Record<VehicleStatus, string> = {
  PENDING_VERIFICATION: 'Waiting for verification',
  ACTIVE: 'Active',
  BLOCKED: 'Blocked',
  INACTIVE: 'Inactive',
  REJECTED: 'Rejected',
};
export const VEHICLE_STATUS_TONE: Record<VehicleStatus, Tone> = {
  PENDING_VERIFICATION: 'warn',
  ACTIVE: 'ok',
  BLOCKED: 'bad',
  INACTIVE: 'neutral',
  REJECTED: 'neutral',
};
export const TAG_LABEL: Record<TagType, string> = {
  STICKER: 'Sticker',
  RFID_TAG: 'RFID tag',
  FASTAG_LINKED: 'FASTag',
};
export const STICKER_STATUS_LABEL: Record<StickerStatus, string> = {
  ISSUED: 'Issued',
  RETURNED: 'Returned',
  LOST: 'Lost',
  REVOKED: 'Revoked',
  EXPIRED: 'Expired',
  REPLACED: 'Replaced',
};
export const STICKER_STATUS_TONE: Record<StickerStatus, Tone> = {
  ISSUED: 'ok',
  RETURNED: 'neutral',
  LOST: 'warn',
  REVOKED: 'bad',
  EXPIRED: 'warn',
  REPLACED: 'neutral',
};
export const WARNING_TEXT: Record<VehicleWarning, string> = {
  INSURANCE_EXPIRED: 'The insurance has expired.',
  PUC_EXPIRED: 'The PUC certificate has expired.',
  OVER_LIMIT: 'This flat is over its vehicle limit.',
};

/** True when a `YYYY-MM-DD` date is before `today` (expired documents show in red). */
export const isPast = (ymd: string | null, today: string) => !!ymd && ymd < today;

/** "MH12AB1234" from what a guard or admin typed: upper case, without spaces, dots and hyphens (BR-19-23). */
export const compactPlate = (v: string) => v.toUpperCase().replace(/[\s.-]/g, '');

/** Plain words for the module 19 codes of part B (spec 12). */
export const PARKING_ERROR_TEXT: Record<string, string> = {
  VEHICLE_NOT_FOUND: 'This vehicle no longer exists.',
  STICKER_NOT_FOUND: 'This sticker no longer exists.',
  UNIT_NOT_FOUND: 'That flat was not found.',
  DOCUMENT_NOT_FOUND: 'File not available.',
  VEHICLE_ALREADY_REGISTERED: 'This vehicle is already registered in this society.',
  VEHICLE_NUMBER_INVALID: 'Enter a valid vehicle number, like MH 12 AB 1234 or 22 BH 1234 AA.',
  PLATE_FORMAT_NOT_ALLOWED: 'This number format is not allowed by the society settings.',
  VEHICLE_LIMIT_EXCEEDED: 'This flat has reached its vehicle limit.',
  UNIT_NOT_ELIGIBLE: 'Vehicles can be registered only for a flat, shop or office.',
  OWNER_NOT_LINKED: 'The owner must be a resident of this flat.',
  REASON_REQUIRED: 'Enter a reason of at least 5 characters.',
  FILE_NOT_LINKABLE: 'The file could not be attached. Upload it again.',
  STICKER_NUMBER_EXISTS: 'This sticker number was already used.',
  TAG_UID_IN_USE: 'This tag is already in use.',
  FASTAG_IN_USE: 'This FASTag is already linked to another sticker.',
  VEHICLE_HAS_ACTIVE_STICKER: 'This vehicle already has an issued tag of this type.',
  STICKER_VEHICLE_NOT_ACTIVE: 'Stickers can be issued only to an active vehicle.',
  CHARGE_HEAD_NOT_FOUND: 'The parking charge head is missing in billing.',
  CHARGE_HEAD_ARCHIVED: 'The parking charge head is archived in billing.',
  NO_BILL_TO: 'The flat has no one to bill.',
  INVALID_STATE: 'This was already changed. Refresh and try again.',
  STALE_VERSION: 'Someone else changed this a moment ago. Reload and try again.',
  IDEMPOTENCY_KEY_REUSED: 'This request was already sent. Refresh the list.',
  FEATURE_NOT_IN_PLAN: 'This is not part of your plan.',
  PERMISSION_DENIED: 'You do not have permission to do this.',
  REAUTH_REQUIRED: 'Please confirm it is you, then try again.',
  RATE_LIMITED: 'Too many tries. Wait a moment and try again.',
  DEVICE_NOT_PAIRED: 'This browser is not a paired gate device. Ask the office to pair it.',
  DEVICE_REVOKED: 'This gate device was switched off by the office.',
  NETWORK_ERROR: 'Cannot reach the server. Check your connection and try again.',
};

/** The error in plain words, with the details the spec puts in `errors[0]`. */
export function parkingError(e: unknown): string {
  if (!(e instanceof ApiError)) return e instanceof Error ? e.message : 'Something went wrong. Try again.';
  const d = e.errors?.[0];
  if (e.code === 'VALIDATION_FAILED' && e.errors?.length)
    return e.errors.map(x => (x.field ? `${x.field}: ${x.message}` : x.message)).join(' ');
  if (e.code === 'VEHICLE_ALREADY_REGISTERED' && typeof d?.unitLabel === 'string')
    return `This vehicle is already registered to ${d.unitLabel}.`;
  if (e.code === 'VEHICLE_LIMIT_EXCEEDED' && d && d.limit != null)
    return `This flat already has ${String(d.current)} of ${String(d.limit)} vehicles of this class.`;
  return PARKING_ERROR_TEXT[e.code] ?? e.message;
}

export const plainParkingError = (e: unknown): unknown =>
  e instanceof ApiError
    ? new ApiError(e.status, e.code, parkingError(e), e.errors, e.requestId, e.retryAfterSeconds)
    : e;

export const isStale = (e: unknown) => e instanceof ApiError && e.code === 'STALE_VERSION';
export const isCode = (e: unknown, code: string) => e instanceof ApiError && e.code === code;
