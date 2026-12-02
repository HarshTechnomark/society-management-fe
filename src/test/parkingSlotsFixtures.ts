/** Module 19 FE-A fixtures: raw API shapes of the backend README "RESPONSE CONTRACT" (8.2 to 8.10, 7.7). */
import { ok } from './helpers';

export const PK_VIEW = ['parking.slots.view'];
export const PK_ALL = [
  'parking.slots.view',
  'parking.slots.create',
  'parking.slots.edit',
  'parking.slots.delete',
];
/** Standard plan parking features. */
export const PK_STANDARD = [
  'parking.parking_structure',
  'parking.slot_allotment',
  'parking.allocation_conflict_detection',
  'parking.vehicle_registry',
  'parking.stickers_rfid_tags',
  'parking.visitor_parking',
  'parking.parking_charges',
  'parking.waitlist_fair_lottery',
  'parking.parking_fines',
];
export const PK_PREMIUM = [
  ...PK_STANDARD,
  'parking.ev_charging',
  'parking.parking_map',
  'parking.slot_swap_rental_marketplace',
];

export const slotRaw = (over: object = {}) => ({
  id: 701,
  slotCode: 'B1-045',
  structureType: 'BASEMENT',
  vehicleClass: 'FOUR_WHEELER',
  slotUsage: 'RESIDENT',
  isCovered: true,
  sizeCategory: 'STANDARD',
  levelLabel: 'B1',
  location: { id: 77, pathLabel: 'Tower A / Basement 1' },
  parkingUnit: null,
  isEvCharging: false,
  status: 'ACTIVE',
  version: 3,
  current: {
    allotmentId: 9101,
    tenure: 'SOCIETY_ALLOTTED',
    unitId: 101,
    unitLabel: 'A-1203',
    fromDate: '2026-11-01',
    toDate: null,
    user: null,
  },
  ...over,
});

export const freeSlotRaw = (over: object = {}) =>
  slotRaw({ id: 702, slotCode: 'B1-046', current: null, version: 1, ...over });

export const slotDetailRaw = (over: object = {}) => ({
  ...slotRaw(),
  notes: 'Near the lift',
  allotments: [
    {
      id: 9101,
      tenure: 'SOCIETY_ALLOTTED',
      unitLabel: 'A-1203',
      fromDate: '2026-11-01',
      toDate: null,
      status: 'ACTIVE',
      endReason: null,
    },
  ],
  openViolations: 0,
  offer: null,
  ...over,
});

export const summaryRaw = () => ({
  total: 90,
  byClass: {
    FOUR_WHEELER: { total: 60, allotted: 58, free: 1, outOfService: 1 },
    TWO_WHEELER: { total: 24, allotted: 0, free: 24, outOfService: 0 },
  },
  guest: { total: 6, occupied: 1 },
  waitlist: { FOUR_WHEELER: 4, TWO_WHEELER: 2 },
  pendingVehicles: 6,
  openViolations: 3,
});

export const allotmentRaw = (over: object = {}) => ({
  id: 9101,
  slot: { id: 701, slotCode: 'B1-045', vehicleClass: 'FOUR_WHEELER' },
  unit: { id: 101, label: 'A-1203' },
  tenure: 'SOCIETY_ALLOTTED',
  source: 'ADMIN',
  status: 'ACTIVE',
  fromDate: '2026-11-16',
  toDate: null,
  parentAllotmentId: null,
  chargeMode: 'MONTHLY_ADHOC',
  monthlyChargePaise: 50000,
  lastBilledMonth: '2026-11',
  oneTimeChargePaise: 0,
  oneTimeInvoiceId: null,
  documentFileId: null,
  reason: null,
  endReason: null,
  version: 2,
  ...over,
});

export const allotmentDetailRaw = (over: object = {}) => ({
  ...allotmentRaw(),
  rentals: [],
  previous: null,
  invoices: [{ invoiceId: 501, invoiceNo: 'INV-2026-0501', totalPaise: 25000, status: 'ISSUED' }],
  ...over,
});

export const reconcileRaw = () => [
  {
    unitId: 101,
    unitLabel: 'A-1203',
    allotments: [
      { allotmentId: 9101, slotCode: 'B1-045', chargeMode: 'BILLING_RULE', monthlyChargePaise: 50000 },
    ],
    expectedPaise: 50000,
    adhocInvoicedPaise: 0,
  },
  {
    unitId: 102,
    unitLabel: 'A-1204',
    allotments: [
      { allotmentId: 9102, slotCode: 'B1-046', chargeMode: 'MONTHLY_ADHOC', monthlyChargePaise: 30000 },
    ],
    expectedPaise: 30000,
    adhocInvoicedPaise: 0,
  },
];

export const LOCATIONS = ok([
  {
    id: 5,
    nodeType: 'BUILDING',
    name: 'Tower A',
    status: 'ACTIVE',
    children: [{ id: 77, nodeType: 'AREA', name: 'Basement 1', status: 'ACTIVE', children: [] }],
  },
]);

export const pageOf = (total: number, totalPages = 1) => ({
  pagination: { page: 1, limit: 25, total, totalPages },
});

type Kind = 'INT' | 'BOOL' | 'ENUM';
const row = (key: string, type: Kind, value: unknown, version = 1) => ({
  key,
  namespace: 'parking',
  type,
  value,
  default: value,
  isDefault: true,
  version,
  canEdit: true,
  requiresStepUp: false,
  requiresReason: false,
  editVia: 'SETTINGS',
});

/** The 28 keys of 7.7 with their defaults. */
export const settingsRaw = () => [
  row('parking.maxFourWheelersPerUnit', 'INT', 2),
  row('parking.maxTwoWheelersPerUnit', 'INT', 3),
  row('parking.requireVehicleVerification', 'BOOL', true),
  row('parking.allowOtherPlateFormat', 'BOOL', true),
  row('parking.lookupShowsOwnerName', 'BOOL', true),
  row('parking.defaultChargeMode', 'ENUM', 'BILLING_RULE'),
  row('parking.defaultMonthlyChargeFourWheelerPaise', 'INT', 0),
  row('parking.defaultMonthlyChargeTwoWheelerPaise', 'INT', 0),
  row('parking.evTariffPerKwhPaise', 'INT', 1200),
  row('parking.guestSlotMaxHours', 'INT', 4),
  row('parking.guestOverstayGraceMinutes', 'INT', 15),
  row('parking.guestOverstayFeePerHourPaise', 'INT', 0),
  row('parking.guestPreBookMaxDaysAhead', 'INT', 7),
  row('parking.guestPreBookMaxPerUnitPerDay', 'INT', 2),
  row('parking.stickerValidityMonths', 'INT', 0),
  row('parking.stickerFeePaise', 'INT', 0),
  row('parking.stickerReplacementFeePaise', 'INT', 10000),
  row('parking.violationEscalationMinutes', 'INT', 30),
  row('parking.repeatOffenderWarnCount', 'INT', 3),
  row('parking.repeatOffenderWindowDays', 'INT', 30),
  row('parking.defaultFinePaise', 'INT', 50000),
  row('parking.waitlistMode', 'ENUM', 'FIFO'),
  row('parking.waitlistRequiresVehicle', 'BOOL', true),
  row('parking.waitlistOnlyWithoutSlot', 'BOOL', false),
  row('parking.waitlistBlockOnDues', 'BOOL', false),
  row('parking.waitlistDuesLimitPaise', 'INT', 0),
  row('parking.offerAcceptDays', 'INT', 7),
  row('parking.inactiveVehicleRetentionDays', 'INT', 365),
];
