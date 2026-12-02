/** Module 17 admin visitor log, summary, passes, deliveries and blacklist (spec 8.2, 8.7.4, 8.10, 8.11). */

export type VisitorType = 'GUEST' | 'DELIVERY' | 'CAB' | 'SERVICE' | 'OTHER';
export type EntryStatus =
  'WAITING' | 'APPROVED' | 'DENIED' | 'TIMED_OUT' | 'CANCELLED' | 'INSIDE' | 'EXITED' | 'AUTO_EXITED';
export type DecisionSource = 'APP' | 'WHATSAPP' | 'PHONE_CALL' | 'GUARD_DISCRETION' | 'PASS' | 'ADMIN';
export type SyncConflict = 'PASS_OVERUSED' | 'PASS_CANCELLED' | 'EXIT_DUPLICATE' | 'CLOCK_SKEW';

export interface NamedRef {
  id: number;
  name: string;
}

/** `EntryDto` (spec 8.2) plus `approvedVia` of the admin log (8.11.1). */
export interface VisitorEntry {
  id: number;
  status: EntryStatus;
  visitorType: VisitorType;
  destination: 'UNIT' | 'SOCIETY_OFFICE';
  unitId: number | null;
  unitLabel: string | null;
  visitor: {
    id: number;
    name: string;
    /** Always masked (BR-17-59); the full number comes only from `visitorsService.revealMobile`. */
    mobileMasked: string | null;
    visitCount: number;
    lastVisitAt: string | null;
  };
  purpose: string | null;
  guestCount: number;
  vehicleNumber: string | null;
  source: 'WALK_IN' | 'PASS';
  passId: number | null;
  decisionSource: DecisionSource | null;
  decidedByName: string | null;
  decidedAt: string | null;
  decisionNote: string | null;
  approvedVia: string | null;
  entryGate: NamedRef | null;
  exitGate: NamedRef | null;
  checkedInAt: string | null;
  checkedOutAt: string | null;
  expectedMinutes: number | null;
  isOvernight: boolean;
  hasPhoto: boolean;
  watchlist: { entryId: number; reason: string } | null;
  syncConflict: SyncConflict | null;
  version: number;
  createdAt: string;
}

export interface TimelineEvent {
  at: string;
  label: string;
  byName: string | null;
  note: string | null;
}

export interface VisitorEntryDetail extends VisitorEntry {
  timeline: TimelineEvent[];
}

export interface EntryListQuery {
  status?: EntryStatus;
  visitorType?: VisitorType;
  unitId?: number;
  buildingId?: number;
  gateNodeId?: number;
  decisionSource?: DecisionSource;
  from?: string;
  to?: string;
  q?: string;
  conflictsOnly?: boolean;
  sortBy?: 'createdAt' | 'checkedInAt' | 'checkedOutAt';
  sortOrder?: 'asc' | 'desc';
  page?: number;
  limit?: number;
}

export interface Paged<T> {
  items: T[];
  total: number;
  totalPages: number;
}

export interface GuardOnDuty {
  userId: number;
  name: string;
  gate: string | null;
  since: string | null;
  patrolPct: number | null;
}

export interface OpenSos {
  id: number;
  category: string;
  status: string;
  unitLabel: string | null;
  locationName: string | null;
  createdAt: string;
}

export interface LatestInside {
  entryId: number;
  visitorName: string;
  unitLabel: string | null;
  visitorType: VisitorType;
  purpose: string | null;
  checkedInAt: string | null;
}

export interface VisitorSummary {
  insideNow: number;
  entriesToday: number;
  deliveriesToday: number;
  waitingNow: number;
  parcelsAtGate: number;
  patrolCompliancePct: number | null;
  guardsOnDuty: GuardOnDuty[];
  openSos: OpenSos[];
  latestInside: LatestInside[];
}

export type PassType = 'ONE_TIME' | 'RECURRING';
export type PassStatus = 'ACTIVE' | 'USED' | 'EXPIRED' | 'CANCELLED';
export type Weekday = 'MON' | 'TUE' | 'WED' | 'THU' | 'FRI' | 'SAT' | 'SUN';

export interface VisitorPass {
  id: number;
  passType: PassType;
  hostType: 'UNIT' | 'SOCIETY';
  status: PassStatus;
  unitId: number | null;
  unitLabel: string | null;
  visitorName: string;
  /** Always masked (`98XXXXX678`); admin pass routes never return the full number (BR-17-59). */
  visitorMobileMasked: string | null;
  visitorType: VisitorType;
  purpose: string | null;
  guestCount: number;
  validFrom: string | null;
  validUntil: string | null;
  maxEntries: number | null;
  entriesUsed: number;
  startDate: string | null;
  endDate: string | null;
  daysOfWeek: Weekday[];
  windowStart: string | null;
  windowEnd: string | null;
  hostName: string | null;
  version: number;
  createdAt: string;
}

export interface PassListQuery {
  unitId?: number;
  status?: PassStatus;
  passType?: PassType;
  hostType?: 'UNIT' | 'SOCIETY';
  from?: string;
  to?: string;
  q?: string;
  page?: number;
  limit?: number;
}

/** Body of `POST /visitors/passes` (spec 8.10.3). */
export interface PassInput {
  passType: PassType;
  hostType?: 'UNIT' | 'SOCIETY';
  unitId?: number;
  visitorType: VisitorType;
  visitorName: string;
  visitorMobile?: string;
  purpose?: string;
  guestCount?: number;
  validFrom?: string;
  validUntil?: string;
  maxEntries?: number;
  startDate?: string;
  endDate?: string;
  daysOfWeek?: Weekday[];
  windowStart?: string;
  windowEnd?: string;
  notifyOnEntry?: boolean;
  noteForGuard?: string;
  sendToVisitor?: boolean;
}

export type DeliveryStatus = 'AT_GATE' | 'COLLECTED' | 'RETURNED';

export interface Delivery {
  id: number;
  unitId: number | null;
  unitLabel: string;
  courierName: string;
  recipientName: string | null;
  packageCount: number;
  shelfLabel: string | null;
  isPerishable: boolean;
  status: DeliveryStatus;
  receivedAt: string;
  ageHours: number;
  collectedAt: string | null;
  collectMethod: string | null;
  collectedByName: string | null;
  returnedAt: string | null;
  returnReason: string | null;
  version: number;
}

export interface DeliveryListQuery {
  from?: string;
  to?: string;
  status?: DeliveryStatus;
  unitId?: number;
  courierName?: string;
  page?: number;
  limit?: number;
}

export type BlacklistAction = 'BLOCK' | 'WATCH';

export interface BlacklistEntry {
  id: number;
  personName: string | null;
  mobileLast4: string | null;
  vehicleNumber: string | null;
  action: BlacklistAction;
  reason: string;
  status: 'ACTIVE' | 'REMOVED';
  expiresAt: string | null;
  hitCount: number;
  lastHitAt: string | null;
  subjectType: string;
  version: number;
  createdAt: string;
}

export interface BlacklistQuery {
  status?: 'ACTIVE' | 'REMOVED';
  action?: BlacklistAction;
  q?: string;
  page?: number;
  limit?: number;
}

export interface BlacklistInput {
  personName?: string;
  mobile?: string;
  vehicleNumber?: string;
  action: BlacklistAction;
  reason: string;
  expiresAt?: string;
  photoFileId?: number;
}

export interface BlacklistPatch {
  action?: BlacklistAction;
  reason?: string;
  expiresAt?: string | null;
  version: number;
}
