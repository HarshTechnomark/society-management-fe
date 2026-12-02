/**
 * Module 19 shapes of the waitlist, lottery and "My parking" screens (FE-D). Field names follow the backend RESPONSE
 * CONTRACT (`src/modules/parking/README.md`): `WaitlistItemDto` and `DrawDto` (8.16, 8.17), `MeParkingUnitDto` (8.18),
 * the vehicle write DTO with `warnings` (8.11, 8.19). Money is integer paise, dates `YYYY-MM-DD`, instants ISO.
 */
export type VehicleClass = 'TWO_WHEELER' | 'FOUR_WHEELER';
export type WaitlistStatus = 'WAITING' | 'OFFERED' | 'ALLOTTED' | 'DECLINED' | 'EXPIRED' | 'WITHDRAWN';
export type PriorityGroup = 'NO_SLOT' | 'ADDITIONAL';
export type DrawStatus = 'PENDING' | 'CONFIRMED' | 'REJECTED';
export type Tenure = 'OWNED' | 'SOCIETY_ALLOTTED' | 'RENTED' | 'GUEST';
export type VehicleStatus = 'PENDING_VERIFICATION' | 'ACTIVE' | 'INACTIVE' | 'REJECTED' | 'BLOCKED';
export type FuelType = 'PETROL' | 'DIESEL' | 'CNG' | 'LPG' | 'EV' | 'HYBRID' | 'OTHER';
export type VehicleWarning = 'INSURANCE_EXPIRED' | 'PUC_EXPIRED' | 'OVER_LIMIT';

/** 8.16 item (`queuePosition` is 1-based within the class queue, null once the entry left the queue). */
export interface WaitlistItem {
  id: number;
  unitLabel: string;
  vehicleClass: VehicleClass;
  wantsEv: boolean;
  preferCovered: boolean;
  priorityGroup: PriorityGroup;
  status: WaitlistStatus;
  queuedAt: string;
  queuePosition: number | null;
  offeredSlot: { id: number; slotCode: string } | null;
  offerExpiresAt: string | null;
  drawRef: string | null;
  drawRank: number | null;
  drawStatus: DrawStatus | null;
  version: number;
}

/** The 8.6 allotment item, only the fields these screens show (accept answers `item + allotment`). */
export interface AllotmentShort {
  id: number;
  slot: { id: number; slotCode: string; vehicleClass: VehicleClass };
  unit: { id: number; label: string } | null;
  tenure: Tenure;
  status: string;
  fromDate: string;
  toDate: string | null;
  monthlyChargePaise: number;
  version: number;
}
export interface AcceptResult {
  item: WaitlistItem;
  allotment: AllotmentShort | null;
}

export interface DrawEntry {
  entryId: number;
  /** Another flat's label is `X-XXXX` on the resident view. */
  unitLabel: string;
  priorityGroup: PriorityGroup;
  drawHash: string;
  rank: number;
  slotCode: string | null;
}
/** 8.17 draw result. */
export interface Draw {
  drawRef: string;
  drawKey: string;
  algorithm: string;
  seedText: string;
  snapshotHash: string;
  drawStatus: DrawStatus;
  drawnBy: { id: number; name: string } | null;
  resultFileId: number | null;
  entries: DrawEntry[];
}

/** `GET /parking/waitlist/draws` item: the draw header without `entries`, plus counts and instants (newest first). */
export interface DrawSummary extends Omit<Draw, 'entries'> {
  vehicleClass: VehicleClass;
  drawnAt: string | null;
  decidedAt: string | null;
  decidedBy: { id: number; name: string } | null;
  entryCount: number;
  slotCount: number;
}

/** `/me/parking` `recentDraws` item: a lottery the flat won and accepted in the last 30 days. */
export interface MeRecentDraw {
  entryId: number;
  vehicleClass: VehicleClass;
  drawRef: string;
  drawKey: string;
  drawStatus: DrawStatus;
  drawRank: number | null;
  allotmentId: number | null;
  closedAt: string | null;
}

/** One `errors[]` item of `422 DRAW_SLOTS_INVALID`: `message` is the reason code (`SLOT_NOT_FOUND`, `SLOT_ON_OFFER` ...). */
export interface DrawSlotProblem {
  slotId: number;
  slotCode: string | null;
  reason: string;
}

/** A free slot offered in the Offer and Run lottery pickers (8.2 item, the fields used here). */
export interface SlotOption {
  id: number;
  slotCode: string;
  vehicleClass: VehicleClass;
  isCovered: boolean;
  isEvCharging: boolean;
  levelLabel: string | null;
  locationLabel: string | null;
}

export interface MeSlot {
  allotmentId: number;
  slotCode: string;
  tenure: Tenure;
  fromDate: string;
  toDate: string | null;
  location: string | null;
  isEvCharging: boolean;
  monthlyChargePaise: number;
}
export interface MeVehicle {
  id: number;
  regNoDisplay: string;
  vehicleClass: VehicleClass;
  status: VehicleStatus;
  insuranceValidTo: string | null;
  stickers: string[];
  version: number;
}
export interface MeGuestBooking {
  id: number;
  slotCode: string;
  guestName: string | null;
  guestRegNo: string | null;
  status: string;
  guestStartsAt: string;
  guestEndsAt: string;
}
export type VehicleLimits = Partial<Record<VehicleClass, { limit: number; current: number }>>;
/** 8.18 per flat. Parts of a feature the plan lacks are null (the API omits them). */
export interface MeParkingUnit {
  unitId: number;
  unitLabel: string;
  slots: MeSlot[];
  vehicles: MeVehicle[];
  limits: VehicleLimits | null;
  waitlist: WaitlistItem[] | null;
  guestBookings: MeGuestBooking[] | null;
  openViolationsAgainstUnit: number | null;
  /** Lottery wins of the last 30 days (null without `parking.waitlist_fair_lottery`). */
  recentDraws: MeRecentDraw[] | null;
}

/** 8.19 POST body (resident: no `overLimitReason`). */
export interface VehicleInput {
  unitId: number;
  regNo: string;
  vehicleClass: VehicleClass;
  fuelType?: FuelType;
  make?: string | null;
  model?: string | null;
  colour?: string | null;
  rcFileId?: number | null;
  insuranceFileId?: number | null;
  pucFileId?: number | null;
  insuranceValidTo?: string | null;
  pucValidTo?: string | null;
}
/** 8.11 vehicle with the write `warnings`, the fields these screens use. */
export interface VehicleWriteResult {
  id: number;
  unitLabel: string;
  regNoDisplay: string;
  vehicleClass: VehicleClass;
  status: VehicleStatus;
  insuranceValidTo: string | null;
  pucValidTo: string | null;
  version: number;
  warnings: VehicleWarning[];
}

export interface WaitlistJoinInput {
  unitId: number;
  vehicleClass: VehicleClass;
  wantsEv?: boolean;
  preferCovered?: boolean;
  preferenceNote?: string;
}
export interface AdminWaitlistJoinInput extends WaitlistJoinInput {
  queuedAt?: string;
}
export interface OfferInput {
  version: number;
  slotId: number;
  ignorePreference?: boolean;
  overrideReason?: string;
}
export interface RunDrawInput {
  vehicleClass: VehicleClass;
  slotIds: number[];
  seedText: string;
}
