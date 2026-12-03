/**
 * Module 19 FE-C shapes: violations (8.14, 8.15, 8.22, 8.26) and guest parking (8.21, 8.24, 8.25). Field names follow
 * the BE contract (`src/modules/parking/README.md` RESPONSE CONTRACT and the 19.3 deviations on `tmp/19-3-be`).
 */

export type VehicleClass = 'TWO_WHEELER' | 'FOUR_WHEELER';

export const VIOLATION_TYPES = [
  'WRONG_SLOT',
  'UNREGISTERED_VEHICLE',
  'BLOCKING',
  'DOUBLE_PARKING',
  'NO_PARKING_ZONE',
  'GUEST_OVERSTAY',
  'OTHER',
] as const;
export type ViolationType = (typeof VIOLATION_TYPES)[number];
export type ViolationSource = 'RESIDENT' | 'GUARD' | 'ADMIN' | 'SYSTEM';
export const VIOLATION_STATUSES = [
  'OPEN',
  'OWNER_NOTIFIED',
  'ACKNOWLEDGED',
  'ESCALATED',
  'RESOLVED',
  'DISMISSED',
] as const;
export type ViolationStatus = (typeof VIOLATION_STATUSES)[number];
export const OPEN_VIOLATION_STATUSES: readonly ViolationStatus[] = [
  'OPEN',
  'OWNER_NOTIFIED',
  'ACKNOWLEDGED',
  'ESCALATED',
];
/** 11.2: the types a resident picks from (the route accepts every type). */
export const RESIDENT_REPORT_TYPES: readonly ViolationType[] = ['WRONG_SLOT', 'BLOCKING', 'OTHER'];

export interface IdLabel {
  id: number;
  label: string;
}

/** 8.14 admin item. `reporter` only for holders of `parking.violations.view`; absent on `/me` "reported by me". */
export interface Violation {
  id: number;
  violationNo: string;
  violationType: ViolationType;
  source: ViolationSource;
  status: ViolationStatus;
  regNo: string | null;
  regNoDisplay: string | null;
  slot: { id: number; slotCode: string } | null;
  locationNodeId: number | null;
  locationText: string | null;
  offenderUnit: IdLabel | null;
  reporter: { name: string | null; unitLabel: string | null; source: ViolationSource } | null;
  photoCount: number;
  duplicateCount: number;
  isConfirmed: boolean | null;
  finePaise: number | null;
  ruleViolationId: number | null;
  fineLeviedAt: string | null;
  escalatedAt: string | null;
  createdAt: string;
  version: number;
}

/** `GET /gate/parking/violations` item (README deviation): open violations for guards, never reporter, photos, notes or fine. */
export interface ViolationGate {
  id: number;
  violationNo: string;
  violationType: ViolationType;
  status: ViolationStatus;
  regNo: string | null;
  regNoDisplay: string | null;
  slotCode: string | null;
  /** Location path label (`Tower A / Basement 1`). */
  location: string | null;
  locationText: string | null;
  offenderUnitLabel: string | null;
  createdAt: string;
  escalatedAt: string | null;
  version: number;
}
export interface GateViolationQuery {
  violationType?: ViolationType;
  sortOrder?: 'asc' | 'desc';
  page?: number;
  limit?: number;
}

/** 8.14 detail: the item plus photos, timeline and the 19.3 extra fields. */
export interface ViolationDetail extends Violation {
  note: string | null;
  visitorEntryId: number | null;
  ownerNotifiedAt: string | null;
  acknowledgedAt: string | null;
  resolvedAt: string | null;
  resolutionNote: string | null;
  warningSentAt: string | null;
  photos: { fileId: number; url: string | null }[];
  timeline: { at: string | null; label: string; byName: string | null }[];
}

/** 8.22 `againstMyUnits` item: never any reporter field (BR-19-44). */
export interface ViolationAgainstMe {
  id: number;
  violationNo: string;
  violationType: ViolationType;
  regNo: string | null;
  slotCode: string | null;
  status: ViolationStatus;
  createdAt: string;
  photoUrl: string | null;
  version: number;
}

export interface MyViolations {
  reportedByMe: Violation[];
  againstMyUnits: ViolationAgainstMe[];
}

/** 8.14 create answer (`merged: true` when the report joined an open one, BR-19-42). */
export interface ViolationCreated {
  id: number;
  violationNo: string;
  status: ViolationStatus;
  offenderUnitLabel: string | null;
  merged: boolean;
  version: number;
}

/** 8.15 fine answer. */
export interface FineResult {
  id: number;
  violationNo: string;
  finePaise: number;
  ruleViolationId: number;
  fineLeviedAt: string;
  version: number;
}

/** 8.15 repeat offender row. */
export interface OffenderRow {
  unitId: number;
  unitLabel: string;
  confirmedCount: number;
  lastViolationAt: string;
  finedCount: number;
  warningSentAt: string | null;
}

export interface ViolationInput {
  violationType: ViolationType;
  regNo?: string | null;
  slotId?: number | null;
  locationNodeId?: number | null;
  locationText?: string | null;
  photoFileIds: number[];
  note?: string | null;
}
export interface GateViolationInput extends ViolationInput {
  visitorEntryId?: number | null;
}
export interface MeViolationInput extends ViolationInput {
  unitId: number;
}

export interface ViolationListQuery {
  status?: ViolationStatus[];
  violationType?: ViolationType;
  source?: ViolationSource;
  offenderUnitId?: number;
  slotId?: number;
  from?: string;
  to?: string;
  regNo?: string;
  fined?: boolean;
  sortBy?: 'createdAt' | 'status';
  sortOrder?: 'asc' | 'desc';
  page?: number;
  limit?: number;
}

// ------------------------------------------------------------------ guest parking
export type GuestStatus = 'SCHEDULED' | 'ACTIVE' | 'ENDED' | 'CANCELLED';

/** 8.25 guest session (also the 8.21 booking answer: field `guestRegNo`, README deviation). */
export interface GuestSession {
  id: number;
  slotCode: string;
  guestName: string | null;
  guestRegNo: string | null;
  hostUnitLabel: string | null;
  status: GuestStatus;
  guestStartsAt: string;
  guestEndsAt: string;
  guestCheckedInAt: string | null;
  guestCheckedOutAt: string | null;
  oneTimeChargePaise: number;
  oneTimeInvoiceId: number | null;
  version: number;
}

/** 8.24 gate board. */
export interface GuestBoard {
  free: { id: number; slotCode: string; vehicleClass: VehicleClass; location: string | null }[];
  active: {
    id: number;
    slotCode: string;
    guestName: string | null;
    guestRegNo: string | null;
    hostUnitLabel: string | null;
    guestEndsAt: string;
    overstay: boolean;
  }[];
  bookingsToday: {
    id: number;
    slotCode: string;
    guestName: string | null;
    guestRegNo: string | null;
    hostUnitLabel: string | null;
    guestStartsAt: string;
    guestEndsAt: string;
  }[];
}

/** 8.25 gate check-in body (`vehicleClass` is the 19.3 addition). */
export interface GuestCheckInInput {
  visitorEntryId: number;
  hostUnitId: number | null;
  regNo: string;
  guestName: string;
  slotId?: number;
  allotmentId?: number;
  hours?: number;
  vehicleClass?: VehicleClass;
}

/** 8.21 resident pre-booking body. */
export interface GuestBookingInput {
  unitId: number;
  guestName: string;
  regNo?: string;
  vehicleClass?: VehicleClass;
  startsAt: string;
  endsAt: string;
}

export interface GuestListQuery {
  status?: GuestStatus[];
  from?: string;
  to?: string;
  hostUnitId?: number;
  overstay?: boolean;
  sortBy?: 'guestStartsAt' | 'guestEndsAt';
  sortOrder?: 'asc' | 'desc';
  page?: number;
  limit?: number;
}

/** A module 17 visitor entry inside the gate, as the guest check-in picker needs it. */
export interface InsideEntry {
  id: number;
  visitorName: string;
  unitId: number | null;
  unitLabel: string | null;
  vehicleNumber: string | null;
}

/** The guest part of `GET /parking/summary` (8.2) for the admin tile. */
export interface GuestSummary {
  total: number;
  occupied: number;
}
