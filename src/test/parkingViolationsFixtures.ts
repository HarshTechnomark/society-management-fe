/** Raw API rows of module 19 FE-C (violations and guest parking), shaped as `tmp/19-3-be` answers them. */

export const violationRaw = (over: object = {}) => ({
  id: 301,
  violationNo: 'PVL/2026-27/000012',
  violationType: 'WRONG_SLOT',
  source: 'RESIDENT',
  status: 'OWNER_NOTIFIED',
  regNo: 'MH14XY9999',
  regNoDisplay: 'MH 14 XY 9999',
  slot: { id: 45, slotCode: 'B1-045' },
  locationNodeId: null,
  locationText: null,
  offenderUnit: { id: 12, label: 'A-0402' },
  reporter: { name: 'Asha Rao', unitLabel: 'A-0101', source: 'RESIDENT' },
  photoCount: 2,
  duplicateCount: 0,
  isConfirmed: null,
  finePaise: null,
  ruleViolationId: null,
  fineLeviedAt: null,
  escalatedAt: null,
  createdAt: new Date(Date.now() - 25 * 60_000).toISOString(),
  version: 2,
  ...over,
});

export const violationDetailRaw = (over: object = {}) => ({
  ...violationRaw(),
  note: 'Blue sedan',
  visitorEntryId: null,
  ownerNotifiedAt: new Date(Date.now() - 24 * 60_000).toISOString(),
  acknowledgedAt: null,
  resolvedAt: null,
  resolutionNote: null,
  warningSentAt: null,
  photos: [
    { fileId: 901, url: 'https://files.test/901' },
    { fileId: 902, url: null },
  ],
  timeline: [{ at: new Date().toISOString(), label: 'Reported', byName: 'Asha Rao' }],
  ...over,
});

export const againstRaw = (over: object = {}) => ({
  id: 401,
  violationNo: 'PVL/2026-27/000020',
  violationType: 'WRONG_SLOT',
  regNo: 'MH14XY9999',
  slotCode: 'B1-045',
  status: 'OWNER_NOTIFIED',
  createdAt: new Date(Date.now() - 5 * 60_000).toISOString(),
  photoUrl: 'https://files.test/77',
  version: 3,
  ...over,
});

export const createdRaw = (over: object = {}) => ({
  id: 310,
  violationNo: 'PVL/2026-27/000013',
  status: 'OWNER_NOTIFIED',
  offenderUnitLabel: 'A-0402',
  merged: false,
  version: 1,
  ...over,
});

export const offenderRaw = (over: object = {}) => ({
  unitId: 12,
  unitLabel: 'A-0402',
  confirmedCount: 4,
  lastViolationAt: new Date().toISOString(),
  finedCount: 1,
  warningSentAt: null,
  ...over,
});

export const guestRaw = (over: object = {}) => ({
  id: 9188,
  slotCode: 'G-03',
  guestName: 'Kunal Mehta',
  guestRegNo: 'GJ01CD5678',
  hostUnitLabel: 'B-0402',
  status: 'ACTIVE',
  guestStartsAt: new Date(Date.now() - 3600_000).toISOString(),
  guestEndsAt: new Date(Date.now() + 3 * 3600_000).toISOString(),
  guestCheckedInAt: new Date(Date.now() - 3600_000).toISOString(),
  guestCheckedOutAt: null,
  oneTimeChargePaise: 0,
  oneTimeInvoiceId: null,
  version: 2,
  ...over,
});

export const boardRaw = (over: object = {}) => ({
  free: [
    { id: 81, slotCode: 'G-01', vehicleClass: 'FOUR_WHEELER', location: 'Visitor parking' },
    { id: 82, slotCode: 'G-02', vehicleClass: 'TWO_WHEELER', location: null },
  ],
  active: [
    {
      id: 9188,
      slotCode: 'G-03',
      guestName: 'Kunal Mehta',
      guestRegNo: 'GJ01CD5678',
      hostUnitLabel: 'B-0402',
      guestEndsAt: new Date(Date.now() - 40 * 60_000).toISOString(),
      overstay: true,
    },
  ],
  bookingsToday: [
    {
      id: 9200,
      slotCode: 'G-04',
      guestName: 'Meera Shah',
      guestRegNo: null,
      hostUnitLabel: 'A-0101',
      guestStartsAt: new Date(Date.now() + 3600_000).toISOString(),
      guestEndsAt: new Date(Date.now() + 4 * 3600_000).toISOString(),
    },
  ],
  ...over,
});

export const insideEntryRaw = (over: object = {}) => ({
  id: 5001,
  status: 'INSIDE',
  visitorType: 'GUEST',
  unitId: 77,
  unitLabel: 'B-0402',
  visitor: { id: 1, name: 'Kunal Mehta', mobileMasked: '98XXXXX111', visitCount: 2, lastVisitAt: null },
  vehicleNumber: 'GJ01CD5678',
  ...over,
});

export const pageOf = (items: unknown[], total = items.length) => ({
  page: 1,
  limit: 20,
  total,
  totalPages: Math.max(1, Math.ceil(total / 20)),
});
