import type { Tone } from '@/components/ui/Chip';
import { ApiError } from '@/lib/apiClient';
import type {
  DrawStatus,
  FuelType,
  PriorityGroup,
  Tenure,
  VehicleClass,
  VehicleStatus,
  VehicleWarning,
  WaitlistStatus,
} from '@/types/parking.me';

/** Plan keys of these screens (spec 19 section 2.2, all Standard). */
export const PARKING_FEATURE = {
  /** `/me/parking`, `/me/vehicles`: the resident Parking menu entry. */
  vehicleRegistry: 'parking.vehicle_registry',
  /** Waitlist routes and draws. */
  waitlist: 'parking.waitlist_fair_lottery',
} as const;

export const CLASS_LABEL: Record<VehicleClass, string> = {
  FOUR_WHEELER: 'Car',
  TWO_WHEELER: 'Two-wheeler',
};
export const CLASS_PLURAL: Record<VehicleClass, [string, string]> = {
  FOUR_WHEELER: ['car', 'cars'],
  TWO_WHEELER: ['two-wheeler', 'two-wheelers'],
};
export const GROUP_LABEL: Record<PriorityGroup, string> = {
  NO_SLOT: 'No slot yet',
  ADDITIONAL: 'Additional slot',
};
export const WAITLIST_CHIP: Record<WaitlistStatus, [string, Tone]> = {
  WAITING: ['Waiting', 'neutral'],
  OFFERED: ['Slot offered', 'gold'],
  ALLOTTED: ['Allotted', 'ok'],
  DECLINED: ['Declined', 'neutral'],
  EXPIRED: ['Offer expired', 'bad'],
  WITHDRAWN: ['Withdrawn', 'neutral'],
};
export const DRAW_CHIP: Record<DrawStatus, [string, Tone]> = {
  PENDING: ['Waiting for confirmation', 'warn'],
  CONFIRMED: ['Confirmed', 'ok'],
  REJECTED: ['Rejected', 'bad'],
};
export const TENURE_LABEL: Record<Tenure, string> = {
  OWNED: 'Owned',
  SOCIETY_ALLOTTED: 'Allotted by society',
  RENTED: 'Rented',
  GUEST: 'Guest',
};
export const VEHICLE_CHIP: Record<VehicleStatus, [string, Tone]> = {
  PENDING_VERIFICATION: ['Waiting for verification', 'warn'],
  ACTIVE: ['Verified', 'ok'],
  INACTIVE: ['Removed', 'neutral'],
  REJECTED: ['Rejected', 'bad'],
  BLOCKED: ['Blocked', 'bad'],
};
export const FUEL_OPTIONS: { value: FuelType; label: string }[] = [
  { value: 'PETROL', label: 'Petrol' },
  { value: 'DIESEL', label: 'Diesel' },
  { value: 'CNG', label: 'CNG' },
  { value: 'LPG', label: 'LPG' },
  { value: 'EV', label: 'Electric' },
  { value: 'HYBRID', label: 'Hybrid' },
  { value: 'OTHER', label: 'Other' },
];
export const WARNING_TEXT: Record<VehicleWarning, string> = {
  INSURANCE_EXPIRED: 'The insurance date has passed. Renew it and update the vehicle.',
  PUC_EXPIRED: 'The PUC date has passed. Renew it and update the vehicle.',
  OVER_LIMIT: 'This vehicle is over the flat limit.',
};

/** Plain words for the codes these screens meet (spec 19 section 12). */
const TEXT: Record<string, string> = {
  VALIDATION_FAILED: 'Some details are not right. Check the form.',
  UNIT_NOT_FOUND: 'This flat was not found.',
  UNIT_NOT_ELIGIBLE: 'A parking-only unit cannot join the waitlist or register vehicles.',
  WAITLIST_ENTRY_NOT_FOUND: 'This waitlist entry was not found. It may have been removed.',
  WAITLIST_ALREADY_JOINED: 'This flat is already on the waitlist for this vehicle type.',
  WAITLIST_DUES_OUTSTANDING: 'Clear the pending dues of the flat before joining the waitlist.',
  SLOT_NOT_FOUND: 'This slot was not found.',
  SLOT_ALREADY_ALLOTTED: 'This slot is already allotted.',
  SLOT_ON_OFFER: 'This slot is already offered to another flat.',
  SLOT_CLASS_MISMATCH: 'This slot is for a different vehicle type.',
  SLOT_OUT_OF_SERVICE: 'This slot is out of service.',
  SLOT_NOT_ALLOTTABLE: 'Only active resident slots can be offered.',
  NOT_HEAD_OF_QUEUE: 'This flat is not first in the queue. Give a reason to offer out of turn.',
  EV_PREFERENCE_MISMATCH: 'The flat asked for an EV charging slot. Tick "Offer anyway" to offer this slot.',
  OFFER_EXPIRED: 'The offer has expired.',
  INVALID_STATE: 'This was already changed. Refresh to see the latest.',
  STALE_VERSION: 'Someone else changed this. Refresh and try again.',
  DRAW_NOT_FOUND: 'This lottery draw was not found.',
  DRAW_PENDING_CONFIRMATION:
    'Another lottery for this vehicle type is waiting for confirmation. Confirm or reject it first.',
  DRAW_NO_ENTRIES: 'Nobody is waiting for this vehicle type.',
  DRAW_SLOTS_INVALID: 'Some slots cannot be drawn. Remove them and try again.',
  MAKER_CHECKER_VIOLATION: 'You ran this lottery. Another committee member must confirm or reject it.',
  REAUTH_REQUIRED: 'Confirm it is you to continue.',
  VEHICLE_NOT_FOUND: 'This vehicle was not found.',
  VEHICLE_ALREADY_REGISTERED: 'This vehicle is already registered in the society.',
  VEHICLE_NUMBER_INVALID: 'Enter a valid number plate, for example MH 12 AB 1234 or 22 BH 1234 AA.',
  PLATE_FORMAT_NOT_ALLOWED: 'Your society does not accept this kind of number plate.',
  OWNER_NOT_LINKED: 'The owner is not linked to this flat.',
  FILE_NOT_LINKABLE: 'One of the files cannot be attached. Upload it again.',
  FEATURE_NOT_IN_PLAN: 'This is not part of your plan.',
};

const NOT_ELIGIBLE: Record<string, string> = {
  NO_VEHICLE: 'Register a verified vehicle of this type before joining the waitlist.',
  ALREADY_HAS_SLOT: 'This flat already holds a slot of this type.',
};

/** Plain words for an API error of the waitlist, lottery or vehicle calls. */
export function parkingError(e: unknown): string {
  if (!(e instanceof ApiError)) return e instanceof Error ? e.message : 'Something went wrong. Try again.';
  const first = (e.errors?.[0] ?? {}) as Record<string, unknown>;
  if (e.code === 'WAITLIST_NOT_ELIGIBLE')
    return NOT_ELIGIBLE[String(first.reason)] ?? e.message ?? 'This flat cannot join the waitlist.';
  if (e.code === 'VEHICLE_LIMIT_EXCEEDED' && first.limit != null)
    return `Your flat already has ${String(first.current)} of ${String(first.limit)} allowed vehicles of this type.`;
  if (e.code === 'SLOT_ALREADY_ALLOTTED' && first.unitLabel)
    return `This slot is allotted to ${String(first.unitLabel)} from ${String(first.fromDate)}.`;
  if (e.code === 'VALIDATION_FAILED' && e.errors?.length)
    return (
      e.errors
        .map(x => x.message)
        .filter(Boolean)
        .join(' ') || TEXT.VALIDATION_FAILED
    );
  return TEXT[e.code] ?? e.message ?? 'Something went wrong. Try again.';
}

/** Reason code of a `DRAW_SLOTS_INVALID` item in plain words. */
export const slotProblemText = (code: string): string =>
  ({
    SLOT_NOT_FOUND: 'not found',
    SLOT_ALREADY_ALLOTTED: 'already allotted',
    SLOT_ON_OFFER: 'already offered',
    SLOT_CLASS_MISMATCH: 'wrong vehicle type',
    SLOT_NOT_ALLOTTABLE: 'not a resident slot',
    SLOT_OUT_OF_SERVICE: 'out of service',
  })[code] ?? code.toLowerCase().replace(/_/g, ' ');

/** "28 Nov, 6:30 pm" in India time. */
export function whenText(iso: string | null | undefined): string {
  if (!iso) return '-';
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? iso
    : d.toLocaleString('en-IN', {
        timeZone: 'Asia/Kolkata',
        day: 'numeric',
        month: 'short',
        hour: 'numeric',
        minute: '2-digit',
        hour12: true,
      });
}
