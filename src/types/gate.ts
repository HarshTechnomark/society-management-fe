/**
 * Module 27 (guard console) shapes of the module 17 gate routes the console calls, the 16 `GateEventType`s with their
 * payloads (module 17 8.12.3: the payload is the body of the matching online route), the lane B items (spec 27 8.9
 * table B) and the module 27 batch envelope, item results and console config (spec 27 8.3 to 8.6).
 *
 * Dates arrive as ISO strings. Field names follow the API exactly; nothing is renamed here.
 */

// ------------------------------------------------------------------ enums (module 17 gate.constants.ts)
export const VISITOR_TYPES = ['GUEST', 'DELIVERY', 'CAB', 'SERVICE', 'OTHER'] as const;
export type VisitorType = (typeof VISITOR_TYPES)[number];
/** BR-17-14: types that need a mobile. */
export const MOBILE_REQUIRED_TYPES: readonly VisitorType[] = ['GUEST', 'DELIVERY', 'CAB', 'SERVICE'];
/** BR-17-24: online walk-ins of these types need a photo when `capturePhoto` is on. */
export const PHOTO_REQUIRED_TYPES: readonly VisitorType[] = ['GUEST', 'SERVICE', 'OTHER'];
export const DESTINATIONS = ['UNIT', 'SOCIETY_OFFICE'] as const;
export type Destination = (typeof DESTINATIONS)[number];
export const ENTRY_STATUSES = [
  'WAITING',
  'APPROVED',
  'DENIED',
  'TIMED_OUT',
  'CANCELLED',
  'INSIDE',
  'EXITED',
  'AUTO_EXITED',
] as const;
export type EntryStatus = (typeof ENTRY_STATUSES)[number];
export type EntrySource = 'WALK_IN' | 'PASS';
export type DecisionSource = 'APP' | 'WHATSAPP' | 'PHONE_CALL' | 'GUARD_DISCRETION' | 'PASS' | 'ADMIN';
export const ADMIT_MODES = ['REQUEST_APPROVAL', 'GUARD_DISCRETION', 'PHONE_APPROVED'] as const;
export type AdmitMode = (typeof ADMIT_MODES)[number];
export type ApprovalMode = 'RESIDENT_APPROVAL' | 'GUARD_DISCRETION';
export type SyncConflict = 'PASS_OVERUSED' | 'PASS_CANCELLED' | 'EXIT_DUPLICATE' | 'CLOCK_SKEW';
export type PassType = 'ONE_TIME' | 'RECURRING';
export type PassStatus = 'ACTIVE' | 'USED' | 'EXPIRED' | 'CANCELLED';
export type Weekday = 'MON' | 'TUE' | 'WED' | 'THU' | 'FRI' | 'SAT' | 'SUN';
export type CollectMethod = 'CODE' | 'RESIDENT_CONFIRMED' | 'OVERRIDE';
export type ShiftStatus = 'SCHEDULED' | 'ON_DUTY' | 'ENDED' | 'MISSED' | 'CANCELLED';
export const HANDOVER_CHECKLIST_KEYS = [
  'gateKeys',
  'keyRegisterChecked',
  'cctvWorking',
  'torchCharged',
  'barrierWorking',
  'tabletOnCharger',
] as const;
export type HandoverChecklistKey = (typeof HANDOVER_CHECKLIST_KEYS)[number];
export type HandoverChecklist = Partial<Record<HandoverChecklistKey, boolean>>;
export type ScanMethod = 'QR' | 'NFC';
export type Observation =
  'ALL_OK' | 'LIGHT_NOT_WORKING' | 'DOOR_OPEN' | 'WATER_LEAK' | 'SUSPICIOUS_PERSON' | 'FIRE_HAZARD' | 'OTHER';
export type IncidentCategory =
  | 'THEFT'
  | 'TRESPASS'
  | 'FIGHT'
  | 'DAMAGE'
  | 'FIRE'
  | 'MEDICAL'
  | 'SUSPICIOUS_ACTIVITY'
  | 'LOST_FOUND'
  | 'SAFETY_HAZARD'
  | 'OTHER';
export type Severity = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
export type SosCategory = 'MEDICAL' | 'FIRE' | 'SECURITY' | 'ELDER' | 'OTHER';
export type SosOutcome = 'RESOLVED' | 'FALSE_ALARM';
export type KeyToType = 'RESIDENT' | 'STAFF' | 'VENDOR' | 'GUARD' | 'OTHER';
export type BlacklistAction = 'BLOCK' | 'WATCH';
/** Shift login `language` (module 17 accepts more; the console offers these four, BR-27-55). */
export type GateLanguage = 'en' | 'hi' | 'mr' | 'gu';

/** Offline metadata every gate write accepts (module 17 8.2, BR-17-57, BR-17-58). */
export interface OfflineMeta {
  /** Lowercase UUID v4. */
  clientEventId?: string;
  /** ISO 8601 with offset, corrected device time (BR-27-43). */
  deviceRecordedAt?: string;
}

// ------------------------------------------------------------------ devices (module 17 8.3)
export interface PairBody {
  pairingCode: string;
  userAgent?: string;
}
/** `POST /gate/devices/pair` (sets the HttpOnly `sa_gate_device` cookie, never read by script). */
export interface PairResult {
  deviceId: number;
  name: string;
  society: { id: number; name: string; timezone: string };
  gate: { id: number; name: string } | null;
  /** Ed25519 public key, DER SPKI in standard base64. */
  passPublicKey: string;
}
export interface HeartbeatBody {
  appVersion: string;
  pendingQueueSize: number;
  oldestQueuedAt?: string;
}
export interface HeartbeatResult {
  /** Millisecond precision (BR-27-43). */
  serverTime: string;
  passPublicKey: string;
  settingsVersion: number;
}

// ------------------------------------------------------------------ shifts (module 17 8.4)
/** `GET /gate/shift/guards`: rostered first. 200 means the tablet is paired (BR-27-2). */
export interface GuardTile {
  userId: number;
  name: string;
  photoUrl: string | null;
  hasPin: boolean;
  pinLocked: boolean;
  rosteredNow: boolean;
}
export interface ShiftLoginBody {
  userId: number;
  /** 4 digits; held in memory only until the request ends (BR-27-4). */
  pin: string;
  gateNodeId?: number;
  takeOver?: boolean;
  language?: GateLanguage;
}
export interface ShiftLoginResult {
  shift: {
    id: number;
    status: ShiftStatus;
    gate: { id: number; name: string } | null;
    plannedStart: string | null;
    plannedEnd: string | null;
    startedAt: string | null;
  };
  me: { id: number; name: string };
  pendingHandover: PendingHandoverInfo | null;
}
/** Shift snapshot at handover (module 17 `POST /gate/shift/end` answer; gate-console README 11.3). */
export interface HandoverSnapshot {
  insideCount: number;
  waitingCount: number;
  deliveriesAtGate: number;
  openIncidents: number;
  keysOut: number;
}
/**
 * `pendingHandover` of the shift login (D26, 27.7 adds the summary fields). Not re-readable later: the console keeps
 * it in memory and sealed in `drafts` until acknowledged.
 */
export interface PendingHandoverInfo {
  fromShiftId: number;
  fromGuard: string;
  endedAt?: string;
  handoverNote?: string | null;
  handoverChecklist?: HandoverChecklist | null;
  handoverSnapshot?: HandoverSnapshot | null;
  handedToMe?: boolean;
}
export interface SetPinBody {
  pin: string;
  confirmPin: string;
}
export interface SetPinResult {
  deviceId: number;
  userId: number;
  setAt: string;
}
export interface ShiftEndBody extends OfflineMeta {
  checklist: HandoverChecklist;
  note?: string;
  handoverToUserId?: number;
}
export interface ShiftEndResult {
  shiftId: number;
  endedAt: string;
  handoverSnapshot: HandoverSnapshot | null;
}

// ------------------------------------------------------------------ bootstrap and summary (module 17 8.12.1, 8.12.2)
export interface BootstrapUnit {
  id: number;
  label: string;
  buildingId: number | null;
  floor: number | null;
  approverCount: number;
}
export interface BootstrapPass {
  id: number;
  passType: PassType;
  unitId: number | null;
  visitorName: string;
  visitorType: VisitorType;
  /** SHA-256 hex of `offlineSalt + ':' + code` (BR-27-47). */
  codeHashOffline: string;
  qrNonce: string;
  validFrom: string | null;
  validUntil: string | null;
  maxEntries: number | null;
  entriesUsed: number;
  guestCount: number;
  startDate: string | null;
  endDate: string | null;
  daysOfWeek: Weekday[] | null;
  windowStart: string | null;
  windowEnd: string | null;
  lastUsedDate: string | null;
  status: PassStatus;
}
export interface BootstrapBlacklistItem {
  id: number;
  action: BlacklistAction;
  mobileHashOffline: string | null;
  mobileLast4: string | null;
  vehicleNumber: string | null;
  personName: string | null;
  reason: string;
}
export interface BootstrapInsideItem {
  entryId: number;
  visitorName: string;
  unitLabel: string | null;
  checkedInAt: string | null;
}
export interface GateVisitorSettings {
  approvalMode: ApprovalMode;
  approvalTimeoutSeconds: number;
  capturePhoto: boolean;
  deliveryDefault: string;
  passGraceMinutes: number;
  overstayMinutes: number;
}
/** `GET /gate/bootstrap[?since=]` (needs `visitor.offline_capable_guard_web_console`). */
export interface BootstrapResult {
  generatedAt: string;
  society: { id: number; name: string; timezone: string };
  settings: GateVisitorSettings;
  gates: { id: number; name: string }[];
  units: BootstrapUnit[];
  /** Per device per day (BR-27-15). */
  offlineSalt: string;
  passPublicKey: string;
  passes: BootstrapPass[];
  revokedPassIds: number[];
  blacklist: BootstrapBlacklistItem[];
  removedBlacklistIds: number[];
  moveRequests: unknown[];
  renovationPermits: unknown[];
  insideNow: BootstrapInsideItem[];
}
/** `GET /gate/summary[?gateNodeId=<id>|all]`. */
export interface GateSummary {
  gateNodeId: number | null;
  insideNow: number;
  waitingNow: number;
  overstayNow: number;
  parcelsAtGate: number;
  keysOut: number;
  openSos: number;
  roundsDueNext2h: number;
  onDutyGuards: number;
}

// ------------------------------------------------------------------ visitor entries (module 17 8.2, 8.5)
export interface EntryDto {
  id: number;
  status: EntryStatus;
  visitorType: VisitorType;
  destination: Destination;
  unitId: number | null;
  unitLabel: string | null;
  visitor: {
    id: number;
    name: string;
    mobileMasked: string | null;
    visitCount: number;
    lastVisitAt: string | null;
  };
  purpose: string | null;
  guestCount: number;
  vehicleNumber: string | null;
  source: EntrySource;
  passId: number | null;
  decisionSource: DecisionSource | null;
  decidedByName: string | null;
  decidedAt: string | null;
  decisionNote: string | null;
  approvalExpiresAt: string | null;
  approvalRequestCount: number;
  approverCount: number;
  entryGate: { id: number; name: string } | null;
  exitGate: { id: number; name: string } | null;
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
export interface GuestParking {
  slotId?: number;
  hours?: number;
}
/** `POST /gate/visitors/entries` body (Idempotency-Key = `clientEventId`). */
export interface WalkInBody {
  clientEventId: string;
  visitorType: VisitorType;
  name: string;
  mobile?: string;
  company?: string;
  destination?: Destination;
  unitIds?: number[];
  admitMode: AdmitMode;
  decidedByName?: string;
  decisionNote?: string;
  purpose?: string;
  guestCount?: number;
  vehicleNumber?: string;
  expectedMinutes?: number;
  isOvernight?: boolean;
  photoFileId?: number;
  deviceRecordedAt?: string;
  guestParking?: GuestParking;
}
export interface WalkInResult {
  entries: EntryDto[];
  approverCounts: Record<string, number>;
  callFlat: boolean;
  /** Present (true) only on a replay (`200 Already recorded`). */
  duplicate?: boolean;
}
export type EntryActionBody = OfflineMeta;
export interface EntryDecisionBody extends OfflineMeta {
  decision: 'PHONE_APPROVED' | 'DENY';
  decidedByName?: string;
  decisionNote?: string;
  guestParking?: GuestParking;
}
export interface EntryCancelBody extends OfflineMeta {
  reason: string;
}
export interface EntryCheckInBody extends OfflineMeta {
  guestCount?: number;
  vehicleNumber?: string;
  guestParking?: GuestParking;
}
export interface EntryPhotoBody extends OfflineMeta {
  photoFileId: number;
}
/** `GET /gate/visitors/entries` query (default status: the open ones). */
export interface EntryListQuery {
  status?: EntryStatus[];
  visitorType?: VisitorType;
  unitId?: number;
  gateNodeId?: number;
  from?: string;
  to?: string;
  q?: string;
  overstayOnly?: boolean;
  sortBy?: 'createdAt' | 'checkedInAt';
  sortOrder?: 'asc' | 'desc';
  page?: number;
  limit?: number;
}

// ------------------------------------------------------------------ passes (module 17 8.5.5, 8.5.6)
export type PassVerifyBody = { qrToken: string; code?: never } | { code: string; qrToken?: never };
export interface PassVerifyResult {
  passId: number;
  passType: PassType;
  unitLabel: string | null;
  hostName: string | null;
  visitorType: VisitorType;
  visitorName: string;
  guestCount: number;
  entriesUsed: number;
  maxEntries: number | null;
  validFrom: string | null;
  validUntil: string | null;
  startDate: string | null;
  endDate: string | null;
  windowStart: string | null;
  windowEnd: string | null;
  noteForGuard: string | null;
  blacklist: { entryId: number; action: BlacklistAction; reason: string } | null;
}
/** `POST /gate/passes/admit` body (Idempotency-Key = `clientEventId`); exactly one of `qrToken` or `code`. */
export interface PassAdmitBody {
  qrToken?: string;
  code?: string;
  clientEventId: string;
  guestCount?: number;
  vehicleNumber?: string;
  photoFileId?: number;
  deviceRecordedAt?: string;
  guestParking?: GuestParking;
}
export interface PassAdmitResult {
  entry: EntryDto;
  pass: Record<string, unknown> & { id: number; status: PassStatus; entriesUsed: number };
}
/** The signed QR payload `{ p, s, n, e }` (module 17 `signQr`). */
export interface QrPayload {
  /** pass id */
  p: number;
  /** society id */
  s: number;
  /** nonce, equals the cached `qrNonce` */
  n: string;
  /** expiry (epoch, as signed by module 17) */
  e: number;
}

// ------------------------------------------------------------------ other event bodies (modules 17 8.7 to 8.9, 8.14)
export interface DeliveryReceiveBody {
  clientEventId: string;
  unitId: number;
  courierName: string;
  recipientName?: string;
  packageCount?: number;
  shelfLabel?: string;
  isPerishable?: boolean;
  photoFileId?: number;
  deviceRecordedAt?: string;
}
export interface DeliveryCollectBody extends OfflineMeta {
  method: CollectMethod;
  code?: string;
  collectedByName: string;
  overrideReason?: string;
}
export interface DeliveryReturnBody extends OfflineMeta {
  reason: string;
}
export interface PatrolScanBody {
  clientEventId: string;
  deviceRecordedAt?: string;
  roundId: number;
  method: ScanMethod;
  token: string;
  scannedAt: string;
  latitude?: number;
  longitude?: number;
  accuracyMeters?: number;
  observation?: Observation;
  note?: string;
  photoFileId?: number;
  createIncident?: boolean;
}
export interface IncidentCreateBody {
  clientEventId: string;
  deviceRecordedAt?: string;
  title: string;
  category: IncidentCategory;
  severity?: Severity;
  description: string;
  occurredAt: string;
  locationNodeId?: number;
  locationText?: string;
  involvedUnitIds?: number[];
  fileIds?: number[];
}
export interface SosRaiseBody {
  clientEventId: string;
  deviceRecordedAt?: string;
  category: SosCategory;
  unitId?: number;
  locationNodeId?: number;
  note?: string;
  latitude?: number | null;
  longitude?: number | null;
}
export type SosAckBody = OfflineMeta;
export interface SosResolveBody extends OfflineMeta {
  outcome: SosOutcome;
  note: string;
  createIncident?: boolean;
}
export interface KeyIssueBody {
  clientEventId: string;
  deviceRecordedAt?: string;
  keyLabel: string;
  keyTag: string;
  locationNodeId?: number;
  issuedToType: KeyToType;
  issuedToName: string;
  issuedToMobile?: string;
  issuedToUserId?: number;
  unitId?: number;
  purpose: string;
  dueBackAt: string;
  depositPaise?: number;
}
export interface KeyReturnBody extends OfflineMeta {
  note?: string;
  deductionPaise?: number;
  version?: number;
}

// ------------------------------------------------------------------ the 16 GateEventTypes (module 17 8.12.3)
export const GATE_EVENT_TYPES = [
  'VISITOR_ENTRY_CREATE',
  'VISITOR_ENTRY_DECISION',
  'VISITOR_ENTRY_CHECK_IN',
  'VISITOR_ENTRY_EXIT',
  'VISITOR_ENTRY_CANCEL',
  'PASS_ADMIT',
  'DELIVERY_RECEIVE',
  'DELIVERY_COLLECT',
  'DELIVERY_RETURN',
  'PATROL_SCAN',
  'INCIDENT_CREATE',
  'SOS_RAISE',
  'SOS_ACK',
  'SOS_RESOLVE',
  'KEY_ISSUE',
  'KEY_RETURN',
] as const;
export type GateEventType = (typeof GATE_EVENT_TYPES)[number];

/** The payload of each event type: exactly the body of its online route. */
export interface GateEventPayloads {
  VISITOR_ENTRY_CREATE: WalkInBody;
  VISITOR_ENTRY_DECISION: EntryDecisionBody;
  VISITOR_ENTRY_CHECK_IN: EntryCheckInBody;
  VISITOR_ENTRY_EXIT: EntryActionBody;
  VISITOR_ENTRY_CANCEL: EntryCancelBody;
  PASS_ADMIT: PassAdmitBody;
  DELIVERY_RECEIVE: DeliveryReceiveBody;
  DELIVERY_COLLECT: DeliveryCollectBody;
  DELIVERY_RETURN: DeliveryReturnBody;
  PATROL_SCAN: PatrolScanBody;
  INCIDENT_CREATE: IncidentCreateBody;
  SOS_RAISE: SosRaiseBody;
  SOS_ACK: SosAckBody;
  SOS_RESOLVE: SosResolveBody;
  KEY_ISSUE: KeyIssueBody;
  KEY_RETURN: KeyReturnBody;
}

// ------------------------------------------------------------------ lane B items (spec 27 8.9 table B)
export const LANE_B_TYPES = [
  'SHIFT_END',
  'STAFF_ENTRY',
  'BUILDING_ISSUE',
  'GUEST_PARKING_CHECK_OUT',
  'PARKING_VIOLATION',
  'EMERGENCY_RESPONSE',
] as const;
export type LaneBType = (typeof LANE_B_TYPES)[number];
/** Lane B bodies belong to modules 15, 17, 19 and 20; the console keeps them opaque except the shift end. */
export interface LaneBPayloads {
  SHIFT_END: ShiftEndBody;
  STAFF_ENTRY: Record<string, unknown> & { clientEventId: string };
  BUILDING_ISSUE: Record<string, unknown>;
  GUEST_PARKING_CHECK_OUT: Record<string, unknown>;
  PARKING_VIOLATION: Record<string, unknown>;
  /** Roll-call answer (module 16, BR-27-68): `targetId` = broadcast id; Idempotency-Key = `clientEventId`. */
  EMERGENCY_RESPONSE: EmergencyResponseBody;
}
export interface EmergencyResponseBody {
  status: 'SAFE' | 'NEED_HELP';
  unitId: number;
  peopleCount?: number;
  note?: string;
}

/** Everything the outbox can hold. */
export type OutboxItemType = GateEventType | LaneBType;
export type OutboxPayload<T extends OutboxItemType> = T extends GateEventType
  ? GateEventPayloads[T]
  : T extends LaneBType
    ? LaneBPayloads[T]
    : never;

export const isGateEventType = (t: string): t is GateEventType =>
  (GATE_EVENT_TYPES as readonly string[]).includes(t);
export const isLaneBType = (t: string): t is LaneBType => (LANE_B_TYPES as readonly string[]).includes(t);

/** Online route of every outbox type (`:id` is filled from `targetId`). Spec 27 8.9 tables A and B. */
export const OUTBOX_ROUTES: Record<OutboxItemType, { path: string; idempotent: boolean }> = {
  VISITOR_ENTRY_CREATE: { path: '/gate/visitors/entries', idempotent: true },
  VISITOR_ENTRY_DECISION: { path: '/gate/visitors/entries/:id/record-decision', idempotent: false },
  VISITOR_ENTRY_CHECK_IN: { path: '/gate/visitors/entries/:id/check-in', idempotent: false },
  VISITOR_ENTRY_EXIT: { path: '/gate/visitors/entries/:id/exit', idempotent: false },
  VISITOR_ENTRY_CANCEL: { path: '/gate/visitors/entries/:id/cancel', idempotent: false },
  PASS_ADMIT: { path: '/gate/passes/admit', idempotent: true },
  DELIVERY_RECEIVE: { path: '/gate/deliveries', idempotent: true },
  DELIVERY_COLLECT: { path: '/gate/deliveries/:id/collect', idempotent: false },
  DELIVERY_RETURN: { path: '/gate/deliveries/:id/return', idempotent: false },
  PATROL_SCAN: { path: '/gate/patrol/scans', idempotent: true },
  INCIDENT_CREATE: { path: '/gate/incidents', idempotent: true },
  SOS_RAISE: { path: '/gate/sos', idempotent: true },
  SOS_ACK: { path: '/gate/sos/:id/acknowledge', idempotent: false },
  SOS_RESOLVE: { path: '/gate/sos/:id/resolve', idempotent: false },
  KEY_ISSUE: { path: '/gate/keys/issue', idempotent: true },
  KEY_RETURN: { path: '/gate/keys/:id/return', idempotent: false },
  SHIFT_END: { path: '/gate/shift/end', idempotent: true },
  STAFF_ENTRY: { path: '/gate/staff/entries', idempotent: true },
  BUILDING_ISSUE: { path: '/gate/building-issues', idempotent: true },
  GUEST_PARKING_CHECK_OUT: { path: '/gate/parking/guest-sessions/:id/check-out', idempotent: true },
  PARKING_VIOLATION: { path: '/gate/parking/violations', idempotent: true },
  EMERGENCY_RESPONSE: { path: '/gate/emergency-broadcasts/:id/responses', idempotent: true },
};
/** BR-27-24: always sent at once, ahead of the backlog. Walk-in REQUEST_APPROVAL is never queued (BR-27-25). */
export const PRIORITY_TYPES: readonly OutboxItemType[] = ['SOS_RAISE', 'SOS_ACK', 'SOS_RESOLVE'];

// ------------------------------------------------------------------ module 27 batch (spec 27 8.2 to 8.4)
export type BatchItemStatus = 'APPLIED' | 'DUPLICATE' | 'CONFLICT' | 'REJECTED';
export type BatchStatus = 'PROCESSING' | 'COMPLETED' | 'PARTIAL' | 'FAILED';
export interface BatchEvent<T extends GateEventType = GateEventType> {
  /** 1 to 4,294,967,295; strictly increasing within the batch. */
  seq: number;
  clientEventId: string;
  type: T;
  deviceRecordedAt: string;
  recordedByUserId?: number;
  targetId?: number;
  targetClientEventId?: string;
  payload: GateEventPayloads[T];
}
/** `POST /gate/sync/batch` body (strict). 1-50 events, at most 512 KB. */
export interface BatchEnvelope {
  clientBatchId: string;
  schemaVersion: 1;
  appVersion: string;
  deviceSentAt: string;
  clockOffsetMs: number;
  recoveredFromQuarantine?: boolean;
  events: BatchEvent[];
}
export interface BatchItemResult {
  i: number;
  clientEventId: string;
  status: BatchItemStatus;
  entityType: string | null;
  entityId: number | null;
  code: string | null;
  /** Support text in English; never shown (the console translates `code`). */
  message: string | null;
}
export interface BatchResult {
  batchId: number;
  clientBatchId: string;
  status: BatchStatus;
  duplicate: boolean;
  attemptCount: number;
  counts: { applied: number; duplicate: number; conflict: number; rejected: number };
  results: BatchItemResult[];
  serverTime: string;
}
/** `GET /gate/sync/batches` item (the device's last 7 days). */
export interface BatchHistoryItem {
  id: number;
  clientBatchId: string;
  status: BatchStatus;
  eventCount: number;
  appliedCount: number;
  duplicateCount: number;
  conflictCount: number;
  rejectedCount: number;
  receivedAt: string;
  completedAt: string | null;
  attemptCount: number;
  [extra: string]: unknown;
}
/** Item codes created by module 27 (8.4), plus the client-only codes of the console. */
export const BATCH_ITEM_CODES = [
  'ACTOR_NOT_ALLOWED',
  'PERMISSION_DENIED',
  'FEATURE_NOT_IN_PLAN',
  'TARGET_REJECTED',
] as const;
export const CLIENT_CODES = ['LOCAL_STORAGE_FULL', 'TARGET_REJECTED', 'OFFLINE_EVENT_TOO_OLD'] as const;

// ------------------------------------------------------------------ console config (spec 27 8.5)
export interface EmergencyContact {
  label: string;
  number: string;
}
export interface ConsoleFeatures {
  offlineConsole: boolean;
  walkIn: boolean;
  preApproved: boolean;
  parcelRoom: boolean;
  blacklist: boolean;
  handover: boolean;
  patrol: boolean;
  incidents: boolean;
  keysAndCards: boolean;
  dashboard: boolean;
  vehicleLookup: boolean;
  guestParking: boolean;
  parkingFines: boolean;
  staffEntry: boolean;
  amenityCheckIn: boolean;
  moves: boolean;
  renovations: boolean;
  buildingIssues: boolean;
  sos: boolean;
}
export interface ConsoleConfig {
  serverTime: string;
  society: { id: number; name: string; timezone: string; status: string };
  device: { id: number; name: string; gateNodeId: number | null; gateName: string | null };
  settings: {
    idleLockSeconds: number;
    offlineMaxHours: number;
    requireFullscreen: boolean;
    emergencyContacts: EmergencyContact[];
  };
  features: ConsoleFeatures;
  limits: { outboxEvents: number; mediaFiles: number; mediaMegabytes: number; batchEvents: number };
  app: { minAppVersion: string; latestAppVersion: string };
}
/** Defaults of spec 27 2.3 and 8.5 `limits`, used before the first config arrives. */
export const CONSOLE_DEFAULTS = {
  idleLockSeconds: 120,
  offlineMaxHours: 72,
  requireFullscreen: true,
  outboxEvents: 2000,
  mediaFiles: 300,
  mediaMegabytes: 60,
  batchEvents: 50,
} as const;
