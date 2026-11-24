/** Module 17 admin fixtures, shaped like spec 8.2, 8.11.4, 8.13 and 8.14 responses. */

export const entryRaw = (over: object = {}) => ({
  id: 9021,
  status: 'INSIDE',
  visitorType: 'GUEST',
  destination: 'UNIT',
  unitId: 340,
  unitLabel: 'B-1203',
  visitor: {
    id: 3110,
    name: 'Rahul Mehta',
    mobileMasked: '98XXXXX678',
    visitCount: 3,
    lastVisitAt: '2026-10-27T13:05:00.000Z',
  },
  purpose: 'Meeting',
  guestCount: 2,
  vehicleNumber: 'MH12AB1234',
  source: 'WALK_IN',
  passId: null,
  decisionSource: 'APP',
  decidedByName: 'Neha Shah',
  decidedAt: '2026-10-30T12:31:00.000Z',
  decisionNote: null,
  approvalExpiresAt: '2026-10-30T12:31:30.000Z',
  approvalRequestCount: 1,
  approverCount: 2,
  entryGate: { id: 501, name: 'Main Gate' },
  exitGate: null,
  checkedInAt: '2026-10-30T12:32:00.000Z',
  checkedOutAt: null,
  expectedMinutes: 120,
  isOvernight: false,
  hasPhoto: true,
  watchlist: null,
  syncConflict: null,
  version: 2,
  createdAt: '2026-10-30T12:30:00.000Z',
  ...over,
});

export const summaryRaw = (over: object = {}) => ({
  insideNow: 4,
  entriesToday: 14,
  deliveriesToday: 5,
  waitingNow: 1,
  parcelsAtGate: 3,
  patrolCompliancePct: 93,
  guardsOnDuty: [
    { userId: 88, name: 'Pradeep Singh', gate: 'Gate 1', since: '2026-10-30T02:27:41.120Z', patrolPct: 92 },
  ],
  openSos: [],
  latestInside: [
    {
      entryId: 9019,
      visitorName: 'Asha Patil',
      unitLabel: 'C-0703',
      visitorType: 'GUEST',
      checkedInAt: '2026-10-30T11:58:00.000Z',
    },
  ],
  ...over,
});

export const passRaw = (over: object = {}) => ({
  id: 77,
  passType: 'ONE_TIME',
  hostType: 'UNIT',
  status: 'ACTIVE',
  unitId: 340,
  unitLabel: 'B-1203',
  visitorName: 'Rahul Mehta',
  visitorMobileMasked: '98XXXXX111',
  visitorType: 'GUEST',
  guestCount: 2,
  validFrom: '2026-11-02T12:30:00.000Z',
  validUntil: '2026-11-02T17:30:00.000Z',
  maxEntries: 1,
  entriesUsed: 0,
  version: 1,
  createdAt: '2026-11-01T10:00:00.000Z',
  ...over,
});

export const deliveryRaw = (over: object = {}) => ({
  id: 41,
  unitId: 340,
  unitLabel: 'B-1203',
  courierName: 'Amazon',
  packageCount: 2,
  shelfLabel: 'A-3',
  isPerishable: false,
  status: 'AT_GATE',
  receivedAt: '2026-11-18T08:00:00.000Z',
  ageHours: 30,
  version: 1,
  ...over,
});

export const blacklistRaw = (over: object = {}) => ({
  id: 5,
  personName: 'Ravi K',
  mobileLast4: '0021',
  vehicleNumber: null,
  action: 'BLOCK',
  reason: 'Theft in 2025',
  status: 'ACTIVE',
  expiresAt: null,
  hitCount: 2,
  version: 1,
  createdAt: '2026-01-01T00:00:00.000Z',
  ...over,
});

export const deviceRaw = (over: object = {}) => ({
  id: 9,
  name: 'Gate 2 tablet',
  deviceType: 'TABLET',
  gate: { id: 502, name: 'Gate 2' },
  status: 'ACTIVE',
  pairedAt: '2026-11-01T10:00:00.000Z',
  lastSeenAt: '2026-11-19T10:00:00.000Z',
  online: true,
  appVersion: '1.2.0',
  pendingQueueSize: 0,
  enrolledGuards: [{ userId: 88, name: 'Pradeep Singh', pinLocked: false }],
  version: 3,
  ...over,
});

export const shiftRaw = (over: object = {}) => ({
  id: 301,
  guardUserId: 88,
  guardName: 'Pradeep Singh',
  gate: { id: 501, name: 'Main Gate' },
  plannedStart: '2026-11-17T02:30:00.000Z',
  plannedEnd: '2026-11-17T14:30:00.000Z',
  status: 'SCHEDULED',
  version: 1,
  ...over,
});

export const roundRaw = (over: object = {}) => ({
  id: 700,
  planKey: 'night',
  planName: 'Night round',
  scheduledStart: '2026-11-18T16:30:00.000Z',
  windowEnd: '2026-11-18T17:15:00.000Z',
  status: 'COMPLETED',
  expectedCount: 4,
  scannedCount: 4,
  validScanCount: 4,
  ...over,
});

export const incidentRaw = (over: object = {}) => ({
  id: 61,
  title: 'Bicycle stolen from B wing',
  category: 'THEFT',
  severity: 'HIGH',
  description: 'A blue bicycle was taken from the B wing parking.',
  occurredAt: '2026-11-18T20:00:00.000Z',
  locationNodeId: 77,
  locationName: 'B wing parking',
  involvedUnitIds: [],
  source: 'GUARD',
  status: 'OPEN',
  reportedByName: 'Pradeep Singh',
  assignedToUserId: null,
  files: [],
  timeline: [{ at: '2026-11-18T20:05:00.000Z', label: 'Reported', byName: 'Pradeep Singh' }],
  version: 1,
  createdAt: '2026-11-18T20:05:00.000Z',
  ...over,
});

export const sosRaw = (over: object = {}) => ({
  id: 9001,
  status: 'RAISED',
  category: 'MEDICAL',
  unitId: 504,
  unitLabel: 'B-504',
  raisedVia: 'RESIDENT_APP',
  raisedByName: 'Suman Rao',
  escalationLevel: 1,
  acknowledgedByName: null,
  responderStatus: null,
  version: 1,
  createdAt: '2026-11-19T09:58:00.000Z',
  ...over,
});

export const cardRaw = (over: object = {}) => ({
  id: 12,
  cardNumber: 'GYM-0142',
  holderType: 'RESIDENT',
  holderName: 'Neha Shah',
  unitId: 340,
  unitLabel: 'B-1203',
  zones: [{ id: 801, name: 'Gym' }],
  status: 'ISSUED',
  depositPaise: 50000,
  depositStatus: 'HELD',
  version: 2,
  createdAt: '2026-11-01T10:00:00.000Z',
  ...over,
});

export const keyRaw = (over: object = {}) => ({
  id: 31,
  keyLabel: 'Terrace door, Tower B',
  keyTag: 'K-12',
  issuedToType: 'VENDOR',
  issuedToName: 'Lift Co',
  purpose: 'Lift motor check',
  issuedAt: '2026-11-19T06:00:00.000Z',
  dueBackAt: '2026-11-19T08:00:00.000Z',
  status: 'OUT',
  depositPaise: 0,
  version: 1,
  ...over,
});

export const list = (items: unknown[], over: object = {}) => ({
  pagination: { page: 1, limit: 20, total: items.length, totalPages: 1 },
  ...over,
});

/** Module 17 plan features of a Standard-and-up society (the write buttons hide without them). */
export const GATE_FEATURES = [
  'visitor.visitor_types_purpose',
  'visitor.shift_handover_log',
  'visitor.guard_patrolling_with_qr_checkpoints',
  'visitor.incident_reports',
  'visitor.access_cards_and_key_register',
  'visitor.blacklist_watchlist',
];
