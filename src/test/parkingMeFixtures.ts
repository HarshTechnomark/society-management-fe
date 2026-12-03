/** Module 19 FE-D fixtures: raw API shapes of the backend DTOs (`WaitlistItemDto`, `DrawDto`, `MeParkingUnitDto`, vehicle write). */
export const WAITLIST_PERMS = ['parking.slots.view', 'parking.slots.edit', 'parking.slots.approve'];
export const PARKING_FEATURES = [
  'parking.vehicle_registry',
  'parking.waitlist_fair_lottery',
  'parking.vehicle_limits',
];
export const RES_PARKING_PERMS = [
  'resident.household.view',
  'resident.household.create',
  'resident.household.edit',
  'resident.household.delete',
];

export const waitlistItem = (over: Record<string, unknown> = {}) => ({
  id: 4101,
  unitLabel: 'A-1203',
  vehicleClass: 'FOUR_WHEELER',
  wantsEv: false,
  preferCovered: false,
  priorityGroup: 'NO_SLOT',
  status: 'WAITING',
  queuedAt: '2026-10-01T05:30:00.000Z',
  queuePosition: 1,
  offeredSlot: null,
  offerExpiresAt: null,
  drawRef: null,
  drawRank: null,
  drawStatus: null,
  version: 1,
  ...over,
});

export const allotment = (over: Record<string, unknown> = {}) => ({
  id: 9101,
  slot: { id: 501, slotCode: 'B2-010', vehicleClass: 'FOUR_WHEELER' },
  unit: { id: 101, label: 'A-1203' },
  tenure: 'SOCIETY_ALLOTTED',
  source: 'WAITLIST',
  status: 'ACTIVE',
  fromDate: '2026-12-02',
  toDate: null,
  parentAllotmentId: null,
  chargeMode: 'NONE',
  monthlyChargePaise: 0,
  lastBilledMonth: null,
  oneTimeChargePaise: 0,
  oneTimeInvoiceId: null,
  documentFileId: null,
  reason: null,
  endReason: null,
  version: 1,
  ...over,
});

const H = (c: string) => c.repeat(64);
export const draw = (over: Record<string, unknown> = {}) => ({
  drawRef: 'PLO/2026-27/000001',
  drawKey: 'PLO-2026-27-000001',
  algorithm: 'LOTTERY_V1',
  seedText: 'Sensex close 14-Nov-2026 77,412.35',
  snapshotHash: H('5'),
  drawStatus: 'PENDING',
  drawnBy: { id: 21, name: 'Meera Iyer' },
  resultFileId: 99812,
  entries: [
    {
      entryId: 4102,
      unitLabel: 'A-0101',
      priorityGroup: 'NO_SLOT',
      drawHash: H('3'),
      rank: 2,
      slotCode: 'B2-011',
    },
    {
      entryId: 4105,
      unitLabel: 'C-0704',
      priorityGroup: 'NO_SLOT',
      drawHash: H('0'),
      rank: 1,
      slotCode: 'B2-010',
    },
    {
      entryId: 4101,
      unitLabel: 'A-1203',
      priorityGroup: 'ADDITIONAL',
      drawHash: H('1'),
      rank: 3,
      slotCode: null,
    },
  ],
  ...over,
});

export const slot = (id: number, slotCode: string, over: Record<string, unknown> = {}) => ({
  id,
  slotCode,
  structureType: 'BASEMENT',
  vehicleClass: 'FOUR_WHEELER',
  slotUsage: 'RESIDENT',
  isCovered: true,
  sizeCategory: 'STANDARD',
  levelLabel: 'B2',
  location: { id: 7, pathLabel: 'Tower A / Basement 2' },
  parkingUnit: null,
  isEvCharging: false,
  status: 'ACTIVE',
  version: 1,
  current: null,
  ...over,
});

export const meUnit = (over: Record<string, unknown> = {}) => ({
  unitId: 101,
  unitLabel: 'A-1203',
  slots: [
    {
      allotmentId: 9101,
      slotCode: 'B1-045',
      tenure: 'SOCIETY_ALLOTTED',
      fromDate: '2026-11-16',
      toDate: null,
      location: 'Tower A / Basement 1',
      isEvCharging: true,
      monthlyChargePaise: 50000,
    },
  ],
  vehicles: [
    {
      id: 3301,
      regNoDisplay: 'MH 12 AB 1234',
      vehicleClass: 'FOUR_WHEELER',
      status: 'ACTIVE',
      insuranceValidTo: '2020-03-10',
      stickers: ['PKS/2026-27/000045'],
      version: 4,
    },
  ],
  limits: { FOUR_WHEELER: { limit: 2, current: 1 }, TWO_WHEELER: { limit: 3, current: 0 } },
  waitlist: [],
  guestBookings: [],
  openViolationsAgainstUnit: 0,
  ...over,
});

export const vehicleWrite = (over: Record<string, unknown> = {}) => ({
  id: 3302,
  unit: { id: 101, label: 'A-1203' },
  owner: null,
  regNo: 'MH14XY9999',
  regNoDisplay: 'MH 14 XY 9999',
  plateFormat: 'STANDARD',
  vehicleClass: 'FOUR_WHEELER',
  fuelType: 'PETROL',
  make: null,
  model: null,
  colour: null,
  status: 'PENDING_VERIFICATION',
  isOverLimit: false,
  insuranceValidTo: null,
  pucValidTo: null,
  documents: { RC: false, INSURANCE: false, PUC: false },
  stickers: [],
  version: 1,
  warnings: [],
  ...over,
});
