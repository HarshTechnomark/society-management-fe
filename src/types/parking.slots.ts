/**
 * Module 19 slots, allotments, charges and settings (spec 8.2 to 8.10, 7.7). Shapes follow the backend README
 * "RESPONSE CONTRACT": ids are numbers, money integer paise, dates `YYYY-MM-DD` (society local), `evRatedKw` a string.
 */

export const STRUCTURE_TYPES = [
  'BASEMENT',
  'STILT',
  'PODIUM',
  'OPEN',
  'COVERED_SHED',
  'MECHANICAL_STACK',
] as const;
export type StructureType = (typeof STRUCTURE_TYPES)[number];
export const VEHICLE_CLASSES = ['FOUR_WHEELER', 'TWO_WHEELER'] as const;
export type VehicleClass = (typeof VEHICLE_CLASSES)[number];
export const SLOT_USAGES = ['RESIDENT', 'GUEST', 'RESERVED', 'DIFFERENTLY_ABLED'] as const;
export type SlotUsage = (typeof SLOT_USAGES)[number];
export const SIZE_CATEGORIES = ['SMALL', 'STANDARD', 'LARGE'] as const;
export type SizeCategory = (typeof SIZE_CATEGORIES)[number];
export const EV_CHARGER_TYPES = [
  'AC_SOCKET_15A',
  'AC_TYPE2',
  'DC_CCS2',
  'BHARAT_AC001',
  'BHARAT_DC001',
] as const;
export type EvChargerType = (typeof EV_CHARGER_TYPES)[number];
export type SlotStatus = 'ACTIVE' | 'OUT_OF_SERVICE' | 'ARCHIVED';
export type Occupancy = 'FREE' | 'ALLOTTED' | 'GUEST' | 'OUT_OF_SERVICE';

export type Tenure = 'OWNED' | 'SOCIETY_ALLOTTED' | 'RENTED' | 'GUEST';
export type AllotmentSource =
  'ADMIN' | 'WAITLIST' | 'TRANSFER' | 'SWAP' | 'MIGRATION' | 'GATE' | 'RESIDENT_PREBOOK';
export type AllotmentStatus = 'SCHEDULED' | 'ACTIVE' | 'ENDED' | 'CANCELLED';
export const CHARGE_MODES = ['NONE', 'BILLING_RULE', 'MONTHLY_ADHOC'] as const;
export type ChargeMode = (typeof CHARGE_MODES)[number];
export type EndReason =
  | 'RELEASED'
  | 'REVOKED'
  | 'EXPIRED'
  | 'UNIT_ARCHIVED'
  | 'TRANSFERRED'
  | 'SWAPPED'
  | 'PARENT_ENDED'
  | 'CHECKED_OUT'
  | 'NO_SHOW'
  | 'CANCELLED';

export interface IdLabel {
  id: number;
  label: string;
}
export interface Paged<T> {
  items: T[];
  total: number;
  totalPages: number;
}

// ------------------------------------------------------------------ slots (8.2 to 8.5)
export interface SlotCurrent {
  allotmentId: number;
  tenure: Tenure;
  unitId: number;
  unitLabel: string;
  fromDate: string;
  toDate: string | null;
  user: { allotmentId: number; unitLabel: string; toDate: string | null } | null;
}

export interface Slot {
  id: number;
  slotCode: string;
  structureType: StructureType;
  vehicleClass: VehicleClass;
  slotUsage: SlotUsage;
  isCovered: boolean;
  sizeCategory: SizeCategory;
  levelLabel: string | null;
  location: { id: number; pathLabel: string } | null;
  parkingUnit: IdLabel | null;
  isEvCharging: boolean;
  /** Only with the Premium `parking.ev_charging` feature (undefined otherwise). */
  evChargerType?: EvChargerType | null;
  evRatedKw?: string | null;
  evMeterId?: number | null;
  /** Only with the Premium `parking.parking_map` feature. */
  mapX?: number | null;
  mapY?: number | null;
  status: SlotStatus;
  version: number;
  /** An OFFERED waitlist entry holds the slot (BE README addition to 8.2). */
  onOffer?: boolean;
  current: SlotCurrent | null;
}

export interface SlotHistoryRow {
  id: number;
  tenure: Tenure;
  unitLabel: string | null;
  fromDate: string;
  toDate: string | null;
  status: AllotmentStatus;
  endReason: EndReason | null;
}

export interface SlotDetail extends Slot {
  notes: string | null;
  allotments: SlotHistoryRow[];
  openViolations: number;
  offer: { waitlistId: number; unitLabel: string; offerExpiresAt: string } | null;
}

export interface SlotListQuery {
  page?: number;
  limit?: number;
  sortBy?: 'slotCode' | 'createdAt' | 'structureType';
  sortOrder?: 'asc' | 'desc';
  status?: SlotStatus[];
  vehicleClass?: VehicleClass;
  slotUsage?: SlotUsage;
  structureType?: StructureType;
  locationNodeId?: number;
  isEvCharging?: boolean;
  allotted?: boolean;
  /** BE README: no holder today or later and not on an open offer (the Offer and Run lottery pickers). */
  offerable?: boolean;
  unitId?: number;
  q?: string;
}

/** 8.3 POST body (PATCH sends a subset plus `version` and maybe `status`). */
export interface SlotInput {
  slotCode: string;
  structureType: StructureType;
  vehicleClass: VehicleClass;
  slotUsage?: SlotUsage;
  isCovered?: boolean;
  sizeCategory?: SizeCategory;
  levelLabel?: string | null;
  locationNodeId?: number | null;
  unitId?: number | null;
  isEvCharging?: boolean;
  evChargerType?: EvChargerType | null;
  evRatedKw?: string | null;
  evMeterId?: number | null;
  mapX?: number | null;
  mapY?: number | null;
  notes?: string | null;
}
export type SlotPatch = Partial<SlotInput> & { status?: 'ACTIVE' | 'OUT_OF_SERVICE'; version: number };

/** 8.4: exactly one of `range` or `rows`, plus shared fields. */
export interface SlotBulkInput {
  range?: { prefix: string; from: number; to: number; padding?: number };
  rows?: SlotInput[];
  structureType?: StructureType;
  vehicleClass?: VehicleClass;
  slotUsage?: SlotUsage;
  isCovered?: boolean;
  sizeCategory?: SizeCategory;
  levelLabel?: string | null;
  locationNodeId?: number | null;
}

export interface ClassCounts {
  total: number;
  allotted: number;
  free: number;
  outOfService: number;
}
export interface ParkingSummary {
  total: number;
  byClass: Record<VehicleClass, ClassCounts>;
  guest: { total: number; occupied: number };
  waitlist: Record<VehicleClass, number>;
  pendingVehicles: number;
  openViolations: number;
}

export interface MapSlot {
  id: number;
  slotCode: string;
  mapX: number | null;
  mapY: number | null;
  vehicleClass: VehicleClass;
  slotUsage: SlotUsage;
  isEvCharging: boolean;
  status: SlotStatus;
  occupancy: Occupancy;
}
export interface ParkingMap {
  location: { id: number; pathLabel: string };
  slots: MapSlot[];
}

// ------------------------------------------------------------------ allotments (8.6 to 8.9)
export interface Allotment {
  id: number;
  slot: { id: number; slotCode: string; vehicleClass: VehicleClass };
  unit: IdLabel | null;
  tenure: Tenure;
  source: AllotmentSource;
  status: AllotmentStatus;
  fromDate: string;
  toDate: string | null;
  parentAllotmentId: number | null;
  chargeMode: ChargeMode;
  monthlyChargePaise: number;
  lastBilledMonth: string | null;
  oneTimeChargePaise: number;
  oneTimeInvoiceId: number | null;
  documentFileId: number | null;
  reason: string | null;
  endReason: EndReason | null;
  version: number;
}

export interface AllotmentInvoice {
  invoiceId: number;
  invoiceNo: string;
  totalPaise: number;
  status?: string;
}

export interface AllotmentDetail extends Allotment {
  rentals: Allotment[];
  previous: { id: number; unitLabel: string | null } | null;
  invoices: AllotmentInvoice[];
}

/** POST answer: the item plus the invoices raised in that call. */
export interface AllotmentCreated extends Allotment {
  invoices: AllotmentInvoice[];
}

export interface AllotmentListQuery {
  page?: number;
  limit?: number;
  sortBy?: 'fromDate' | 'slotCode' | 'unitLabel' | 'createdAt';
  sortOrder?: 'asc' | 'desc';
  status?: AllotmentStatus[];
  tenure?: Tenure[];
  slotId?: number;
  unitId?: number;
  vehicleClass?: VehicleClass;
  chargeMode?: ChargeMode;
  activeOn?: string;
}

export interface AllotmentInput {
  slotId: number;
  unitId: number;
  tenure: 'OWNED' | 'SOCIETY_ALLOTTED' | 'RENTED';
  parentAllotmentId?: number | null;
  fromDate: string;
  toDate?: string | null;
  source?: 'ADMIN' | 'MIGRATION';
  chargeMode?: ChargeMode;
  monthlyChargePaise?: number;
  oneTimeChargePaise?: number;
  documentFileId?: number | null;
  reason?: string | null;
}

export interface AllotmentPatch {
  chargeMode?: ChargeMode;
  monthlyChargePaise?: number;
  documentFileId?: number | null;
  reason?: string | null;
  toDate?: string | null;
  version: number;
}

export interface TransferResult {
  ended: Allotment;
  created: Allotment;
}
export interface SwapResult {
  ended: Allotment[];
  created: Allotment[];
}

/** `errors[0]` of `409 SLOT_ALREADY_ALLOTTED`: the holder that clashes. */
export interface SlotConflict {
  unitLabel: string;
  fromDate: string;
  toDate: string | null;
}

// ------------------------------------------------------------------ charges check (8.10)
export interface ReconcileRow {
  unitId: number;
  unitLabel: string;
  allotments: { allotmentId: number; slotCode: string; chargeMode: ChargeMode; monthlyChargePaise: number }[];
  expectedPaise: number;
  adhocInvoicedPaise: number;
}
