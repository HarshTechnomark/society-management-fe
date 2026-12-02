/**
 * Module 18 amenities and bookings: the shapes the screens use (admin, resident and guard), after mapping. Shared by
 * `services/amenitiesAdmin*` (admin, helper 18-a) and the resident / gate services (helper 18-b): add, never rename.
 * The backend contract is `src/modules/amenities/README.md` "Response contract" plus spec 18 sections 7 and 8.
 * Money is integer paise; percentages are `'50.0000'` strings; times are ISO UTC; `localDate` is `YYYY-MM-DD`.
 */

// ------------------------------------------------------------------ enums (spec 7)
export const AMENITY_TYPES = [
  'CLUBHOUSE',
  'PARTY_HALL',
  'GYM',
  'POOL',
  'COURT',
  'GUEST_ROOM',
  'TERRACE',
  'GARDEN',
  'OTHER',
] as const;
export type AmenityType = (typeof AMENITY_TYPES)[number];
export type BookingMode = 'EXCLUSIVE' | 'SHARED';
export type SlotModel = 'FIXED_SLOTS' | 'FREE_DURATION' | 'NIGHTLY';
export type AmenityStatus = 'ACTIVE' | 'INACTIVE';
export type EligibleRelation = 'OWNER' | 'TENANT' | 'FAMILY';
export type PricingModel = 'FREE' | 'PER_SLOT' | 'PER_HOUR';
export type PaymentMode = 'NONE' | 'PAY_NOW' | 'CHARGE_TO_UNIT';
export type RateType = 'MEMBER' | 'GUEST';
export const BLACKOUT_KINDS = ['MAINTENANCE', 'SOCIETY_EVENT', 'HOLIDAY', 'OTHER'] as const;
export type BlackoutKind = (typeof BLACKOUT_KINDS)[number];
export type BookedFor = 'UNIT' | 'SOCIETY';
export const BOOKING_STATUSES = [
  'WAITLISTED',
  'PENDING_APPROVAL',
  'HELD',
  'CONFIRMED',
  'CHECKED_IN',
  'COMPLETED',
  'CANCELLED',
  'NO_SHOW',
  'REJECTED',
  'EXPIRED',
] as const;
export type BookingStatus = (typeof BOOKING_STATUSES)[number];
export type HoldReason = 'PAYMENT' | 'OFFER';
export const DEPOSIT_STATUSES = [
  'NONE',
  'AWAITING_PAYMENT',
  'HELD',
  'SETTLING',
  'REFUNDED',
  'FORFEITED',
  'CANCELLED',
] as const;
export type BookingDepositStatus = (typeof DEPOSIT_STATUSES)[number];
export const DAMAGE_STATUSES = ['NONE', 'PROPOSED', 'CHARGED', 'WAIVED'] as const;
export type DamageStatus = (typeof DAMAGE_STATUSES)[number];
/** `damage` of a booking detail (8.10, 8.11): photos carry short-lived links. */
export interface BookingDamage {
  status: DamageStatus;
  proposedPaise: number;
  note: string | null;
  photos: { fileId: number; url: string }[];
}
export type CheckInMethod = 'QR' | 'BOOKING_NO' | 'STAFF';
export type CancelSource = 'RESIDENT' | 'ADMIN' | 'BLACKOUT' | 'SYSTEM';
/** 8.5 slot states. */
export type SlotState =
  | 'AVAILABLE'
  | 'FEW_LEFT'
  | 'FULL'
  | 'BOOKED'
  | 'SOCIETY_EVENT'
  | 'BLACKOUT'
  | 'CLOSED'
  | 'PAST'
  | 'NOT_YET_OPEN';
export type BusyKind = 'BOOKED' | 'SOCIETY_EVENT' | 'BLACKOUT';
/** 8.10 `allowedActions` of the admin booking detail. */
export type BookingAction =
  'CANCEL' | 'CHECK_IN' | 'CHECK_OUT' | 'NO_SHOW' | 'RECORD_DAMAGE' | 'DECIDE_DAMAGE' | 'RELEASE_DEPOSIT';
/** BR-18-14 (`notEligibleReason` of 8.19, `errors[0]` of `BOOKING_NOT_ELIGIBLE`). */
export type NotEligibleReason = 'RELATION' | 'RENTED_OWNER' | 'NO_LINK';

// ------------------------------------------------------------------ JSON columns
/** BR-18-4: `days` 0 = Sunday … 6 = Saturday; `end` may be `24:00`. */
export interface FixedSlot {
  days: number[];
  start: string;
  end: string;
  label?: string | null;
}
/** BR-18-6: one row per open weekday (0 = Sunday); a missing day is closed. */
export interface OpeningHour {
  day: number;
  open: string;
  close: string;
}
export interface CancellationTier {
  minHoursBefore: number;
  refundPct: string;
}

// ------------------------------------------------------------------ catalogue (8.1 to 8.4)
export interface LocationRef {
  id: number;
  pathLabel: string;
}
/** 8.1 list item (`AmenityListItem`). */
export interface AmenityListItem {
  id: number;
  name: string;
  amenityType: AmenityType;
  status: AmenityStatus;
  location: LocationRef | null;
  capacity: number;
  bookingMode: BookingMode;
  slotModel: SlotModel;
  pricingModel: PricingModel;
  memberRatePaise: number;
  depositPaise: number;
  requiresApproval: boolean;
  upcomingBookings: number;
  coverPhotoFileId: number | null;
  /** Short-lived link of the cover photo (null when none or gone). */
  coverPhotoUrl: string | null;
  version: number;
}
/** 7.2 rules (the 8.3 body without `version`). */
export interface AmenityRulesInput {
  eligibleRelations: EligibleRelation[];
  ownerOfRentedUnitCanBook: boolean;
  minNoticeMinutes: number;
  maxAdvanceDays: number;
  maxBookingsPerUnitPerWeek: number | null;
  maxBookingsPerUnitPerMonth: number | null;
  maxActiveBookingsPerUnit: number | null;
  maxHeadcountPerBooking: number | null;
  closedOnHolidays: boolean;
  pricingModel: PricingModel;
  memberRatePaise: number;
  guestBookingAllowed: boolean;
  guestRatePaise: number;
  weekendSurchargePct: string;
  paymentMode: PaymentMode;
  depositPaise: number;
  requiresApproval: boolean;
  checkInRequired: boolean;
  waitlistEnabled: boolean;
  cancellationTiers: CancellationTier[];
  cancelCutoffMinutes: number;
  duesBlockExempt: boolean;
  termsText: string | null;
}
export interface AmenityRules extends AmenityRulesInput {
  id: number;
  amenityId: number;
  version: number;
}
/** The 7.1 catalogue fields of a create or PATCH body. */
export interface AmenityCatalogueInput {
  name: string;
  amenityType: AmenityType;
  description: string | null;
  locationNodeId: number;
  coverPhotoFileId: number | null;
  capacity: number;
  bookingMode: BookingMode;
  slotModel: SlotModel;
  fixedSlots: FixedSlot[] | null;
  openingHours: OpeningHour[];
  slotGranularityMinutes: number | null;
  minDurationMinutes: number | null;
  maxDurationMinutes: number | null;
  bufferMinutes: number;
  /** `HH:mm` */
  checkInTime: string | null;
  checkOutTime: string | null;
  minNights: number | null;
  maxNights: number | null;
  sortOrder: number;
}
/** GET / POST / PATCH `/amenities/:id`: 7.1 + location + rules (+ PATCH `affectedFutureBookings`, status `activeFutureBookings`). */
export interface Amenity extends AmenityCatalogueInput {
  id: number;
  status: AmenityStatus;
  inactiveReason: string | null;
  location: LocationRef | null;
  /** Short-lived link of the cover photo (null when none or gone). */
  coverPhotoUrl: string | null;
  rules: AmenityRules | null;
  version: number;
  affectedFutureBookings?: number;
  activeFutureBookings?: number;
}
export type AmenityCreateInput = AmenityCatalogueInput & { rules: AmenityRulesInput };
export type AmenityPatch = Partial<AmenityCatalogueInput> & { version: number };
export interface AmenityListQuery {
  status?: AmenityStatus;
  amenityType?: AmenityType;
  q?: string;
  page?: number;
  limit?: number;
  sortBy?: 'sortOrder' | 'name' | 'createdAt';
  sortOrder?: 'asc' | 'desc';
}

// ------------------------------------------------------------------ blackouts (8.7)
export interface Blackout {
  id: number;
  /** null = every amenity of the society. */
  amenityId: number | null;
  amenityName: string | null;
  kind: BlackoutKind;
  title: string;
  startAt: string;
  endAt: string;
  cancelExisting: boolean;
  cancelledCount: number;
  version: number;
}
export interface BlackoutInput {
  amenityId: number | null;
  kind: BlackoutKind;
  title: string;
  startAt: string;
  endAt: string;
  cancelExisting: boolean;
}
export interface BlackoutListQuery {
  amenityId?: number;
  all?: boolean;
  from?: string;
  to?: string;
  page?: number;
  limit?: number;
  sortBy?: 'startAt';
  sortOrder?: 'asc' | 'desc';
}

// ------------------------------------------------------------------ availability (8.5)
export interface AvailabilitySlot {
  start: string;
  end: string;
  label: string | null;
  state: SlotState;
  remaining: number | null;
  mine: boolean;
  title?: string | null;
  unitLabel?: string | null;
}
export interface BusyInterval {
  startAt: string;
  endAt: string;
  kind: BusyKind;
  unitLabel?: string | null;
  title?: string | null;
  /** admin route only */
  bookingId?: number;
  bookingNo?: string;
  status?: BookingStatus;
}
export interface AvailabilityDay {
  date: string;
  closed: boolean;
  slots?: AvailabilitySlot[];
  open?: { start: string; end: string }[];
  busy?: BusyInterval[];
  blackouts: { id: number; title: string; startAt: string; endAt: string }[];
}
/**
 * Booking limits of an amenity the resident picker honours (8.5 / 8.19, flat in the item and the availability
 * response). Null when the server leaves a field out or it does not apply to the slot model; the picker then falls
 * back to its defaults (`pickerRules` in the resident `slots.ts`).
 */
export interface BookingConstraints {
  /** FREE_DURATION: start times and lengths are multiples of this (15, 30 or 60). */
  slotGranularityMinutes: number | null;
  minDurationMinutes: number | null;
  maxDurationMinutes: number | null;
  /** Exclusive amenities: gap kept after each booking. */
  bufferMinutes: number | null;
  /** NIGHTLY: `HH:mm`. */
  checkInTime: string | null;
  checkOutTime: string | null;
  minNights: number | null;
  maxNights: number | null;
  /** Rule value as stored (null = up to capacity). */
  maxHeadcountPerBooking: number | null;
  /** Effective upper bound of the headcount (`min(capacity, maxHeadcountPerBooking ?? capacity)`). */
  maxHeadcount: number | null;
  minNoticeMinutes: number | null;
  maxAdvanceDays: number | null;
}
export interface Availability extends Partial<BookingConstraints> {
  amenityId: number;
  slotModel: SlotModel;
  bookingMode: BookingMode;
  capacity: number;
  days?: AvailabilityDay[];
  nights?: { date: string; state: SlotState; title?: string | null }[];
  generatedAt: string;
}

// ------------------------------------------------------------------ quote and create (8.8, 8.9)
export interface LimitUsage {
  limit: number;
  used: number;
}
export interface LimitsView {
  week: LimitUsage | null;
  month: LimitUsage | null;
  active: LimitUsage | null;
}
export interface QuoteProblem {
  code: string;
  message: string;
  details?: Record<string, unknown>;
}
export interface Quote {
  available: boolean;
  amenityId: number;
  localDate: string | null;
  slotLabel: string | null;
  startAt: string | null;
  endAt: string | null;
  rateType: RateType;
  ratePaise: number;
  baseFeePaise: number;
  surchargePaise: number;
  feePaise: number;
  gstEstimatePaise: number;
  depositPaise: number;
  estimatedTotalPaise: number;
  paymentMode: PaymentMode;
  requiresApproval: boolean;
  limits: LimitsView;
  cancellationTiers: CancellationTier[];
  cancelCutoffMinutes: number;
  termsText: string | null;
  problems: QuoteProblem[];
}
/** 8.8 body (resident: no `bookedFor`, `overrideRules`, `overrideReason`; create adds `joinWaitlist`). */
export interface QuoteInput {
  amenityId: number;
  unitId?: number;
  bookedFor?: BookedFor;
  date: string;
  startTime?: string;
  endTime?: string;
  nights?: number;
  headcount: number;
  isForGuests?: boolean;
  purpose?: string;
  overrideRules?: boolean;
  overrideReason?: string;
}
export type BookingInput = QuoteInput & { joinWaitlist?: boolean };
export interface Checkout {
  orderId: number;
  grossAmountPaise: number;
  expiresAt: string;
  gateway: Record<string, unknown> | null;
}

// ------------------------------------------------------------------ bookings (8.9 to 8.11)
/** 8.9 short booking (create, pay, accept-offer) and list rows. */
export interface BookingShort {
  id: number;
  bookingNo: string;
  status: BookingStatus;
  holdReason: HoldReason | null;
  holdExpiresAt: string | null;
  amenityId: number;
  amenityName: string;
  bookedFor: BookedFor;
  unitId: number | null;
  unitLabel: string | null;
  localDate: string;
  slotLabel: string;
  startAt: string;
  endAt: string;
  headcount: number;
  feePaise: number;
  chargeTotalPaise: number;
  depositPaise: number;
  depositStatus: BookingDepositStatus;
  damageStatus: DamageStatus;
  version: number;
}
export interface BookingWriteResult {
  booking: BookingShort;
  checkout: Checkout | null;
  paymentError: { code: string; message: string } | null;
  /** The envelope `message` ("Booking held. Complete payment within 15 minutes." / "Sent for approval" / "Booking confirmed"). */
  message?: string;
}
export interface TimelineEvent {
  at: string;
  label: string;
  byName: string | null;
  note: string | null;
}
/** 8.10 admin detail: every column except `checkInToken`, plus the joined facts. */
export interface BookingDetail extends BookingShort {
  bookerRelation: string | null;
  isAdminBooking: boolean;
  rulesOverridden: boolean;
  overrideReason: string | null;
  isForGuests: boolean;
  purpose: string | null;
  actualHeadcount: number | null;
  nights: number | null;
  rateType: RateType;
  ratePaise: number;
  baseFeePaise: number;
  surchargePaise: number;
  paymentMode: PaymentMode;
  creditedPaise: number;
  refundPct: string | null;
  depositRefundedPaise: number;
  /** When the deposit refund was raised (settlement job, early release or damage decision); null before. */
  depositSettleRequestedAt: string | null;
  cancelledAt: string | null;
  cancelSource: CancelSource | null;
  cancelReason: string | null;
  decisionNote: string | null;
  /** Module 14 request of a booking that needs approval (BR-18-27); null otherwise. */
  approvalRequestId: number | null;
  checkedInAt: string | null;
  checkInMethod: CheckInMethod | null;
  checkedOutAt: string | null;
  completedAt: string | null;
  noShowAt: string | null;
  damageProposedPaise: number;
  damageNote: string | null;
  damageRecordedByUserId: number | null;
  damageChargedPaise: number;
  damageDeductedPaise: number;
  damageInvoiceId: number | null;
  gstEstimatePaise: number | null;
  createdAt: string | null;
  amenity: { id: number; name: string };
  unit: { id: number; label: string } | null;
  bookedBy: { id: number; name: string } | null;
  invoice: { id: number; invoiceNo: string; totalPaise: number; outstandingPaise: number } | null;
  deposit: { id: number; status: string; receivedPaise: number } | null;
  approval: { status: string; statusLabel: string } | null;
  timeline: TimelineEvent[];
  allowedActions: BookingAction[];
  /** Damage with its photos (short-lived links), null when none was recorded. */
  damage: BookingDamage | null;
}
export interface BookingListQuery {
  status?: BookingStatus[];
  amenityId?: number;
  unitId?: number;
  bookedFor?: BookedFor;
  from?: string;
  to?: string;
  depositStatus?: BookingDepositStatus;
  damageStatus?: DamageStatus;
  q?: string;
  page?: number;
  limit?: number;
  sortBy?: 'startAt' | 'createdAt' | 'bookingNo';
  sortOrder?: 'asc' | 'desc';
}
/** 8.14 cancel response. */
export interface CancelResult {
  id: number;
  status: BookingStatus;
  refundPct: string | null;
  creditedPaise: number;
  depositStatus: BookingDepositStatus;
  depositNote: string | null;
  version: number;
}

// ------------------------------------------------------------------ calendar and report (8.6, 8.18)
export interface CalendarBooking {
  id: number;
  bookingNo: string;
  amenityId: number;
  amenityName: string;
  unitLabel: string | null;
  bookedFor: BookedFor;
  status: BookingStatus;
  startAt: string;
  endAt: string;
  headcount: number;
  slotLabel: string;
}
export interface CalendarBlackout {
  id: number;
  amenityId: number | null;
  kind: BlackoutKind;
  title: string;
  startAt: string;
  endAt: string;
}
/** A calendar lane: active amenities plus any amenity booked in the range (it may be inactive now). */
export interface CalendarLane {
  id: number;
  name: string;
  status: AmenityStatus;
}
export interface CalendarData {
  amenities: CalendarLane[];
  bookings: CalendarBooking[];
  blackouts: CalendarBlackout[];
}
export interface SummaryRow {
  amenityId: number | null;
  name: string;
  bookings: number;
  completed: number;
  cancelled: number;
  noShows: number;
  bookedHours: number;
  feeBilledPaise: number;
  creditedPaise: number;
  damageChargedPaise: number;
  depositsHeldPaise: number;
}
export interface SummaryReport {
  rows: SummaryRow[];
  totals: SummaryRow;
}

// ------------------------------------------------------------------ resident (8.11, 8.19) and gate (8.21)
/** 8.19 item. */
export interface MyAmenity extends Partial<BookingConstraints> {
  id: number;
  name: string;
  amenityType: AmenityType;
  description: string | null;
  coverPhotoFileId: number | null;
  /** Short-lived link of the cover photo (null when none or gone). */
  coverPhotoUrl: string | null;
  location: LocationRef | null;
  capacity: number;
  bookingMode: BookingMode;
  slotModel: SlotModel;
  pricingModel: PricingModel;
  myRatePaise: number;
  /** null when the amenity takes no guest bookings. */
  guestRatePaise: number | null;
  depositPaise: number;
  paymentMode: PaymentMode;
  requiresApproval: boolean;
  waitlistEnabled: boolean;
  eligible: boolean;
  notEligibleReason: NotEligibleReason | string | null;
  /** Server wording for `notEligibleReason`. */
  notEligibleText: string | null;
  termsText: string | null;
}
/** 8.11 resident detail. */
export interface MyBookingDetail extends BookingShort {
  checkInToken: string | null;
  payable: { amountPaise: number; holdExpiresAt: string } | null;
  refundPreview: { refundPct: string; creditPaise: number } | null;
  damage: BookingDamage | null;
  /** Deposit settlement (BR-18-39 to 41): what module 13 refunded, set by `onDepositRefunded`. */
  depositRefundedPaise: number;
  /** When the refund was raised (settlement job, early release or damage decision); null before. */
  depositSettleRequestedAt: string | null;
  /** Damage charge approved (`CHARGE`), the part taken from the deposit, and the invoice for any excess. */
  damageChargedPaise: number;
  damageDeductedPaise: number;
  damageInvoiceId: number | null;
}
/** 8.21 gate row: no amounts, no token. */
export interface GateBooking {
  id: number;
  bookingNo: string;
  amenityName: string;
  unitLabel: string | null;
  bookerFirstName: string | null;
  slotLabel: string;
  startAt: string;
  endAt: string;
  headcount: number;
  status: BookingStatus;
}

export interface Paged<T> {
  items: T[];
  total: number;
  totalPages: number;
}
