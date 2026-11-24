/** Module 17 admin Security screen: devices, shifts, patrol, incidents, SOS, access cards, keys (spec 8.6, 8.8, 8.9, 8.13, 8.14). */
import type { NamedRef } from './visitors';

export type DeviceStatus = 'PENDING_PAIRING' | 'ACTIVE' | 'REVOKED';

export interface GuardDevice {
  id: number;
  name: string;
  deviceType: 'TABLET' | 'PHONE';
  gate: NamedRef | null;
  status: DeviceStatus;
  pairedAt: string | null;
  lastSeenAt: string | null;
  online: boolean;
  appVersion: string | null;
  pendingQueueSize: number;
  enrolledGuards: { userId: number; name: string; pinLocked: boolean }[];
  version: number;
}

export interface DeviceInput {
  name: string;
  deviceType: 'TABLET' | 'PHONE';
  gateNodeId?: number;
}

export interface PairingCode {
  pairingCode: string;
  pairingCodeExpiresAt: string;
  pairUrl: string | null;
}

export interface CreatedDevice extends PairingCode {
  id: number;
  name: string;
  status: DeviceStatus;
  usage: { used: number; limit: number | null } | null;
}

export type ShiftStatus = 'SCHEDULED' | 'ON_DUTY' | 'ENDED' | 'MISSED' | 'CANCELLED';

export interface GuardShift {
  id: number;
  guardUserId: number;
  guardName: string;
  gate: NamedRef | null;
  plannedStart: string | null;
  plannedEnd: string | null;
  status: ShiftStatus;
  startedAt: string | null;
  endedAt: string | null;
  endReason: string | null;
  handoverNote: string | null;
  /** The guard the shift was handed to (8.4.4). */
  handoverToName: string | null;
  handoverAcknowledgedAt: string | null;
  handoverAcknowledgedByName: string | null;
  cancelReason: string | null;
  version: number;
}

export interface ShiftQuery {
  from?: string;
  to?: string;
  guardUserId?: number;
  gateNodeId?: number;
  status?: ShiftStatus;
  sortBy?: 'plannedStart';
  sortOrder?: 'asc' | 'desc';
  page?: number;
  limit?: number;
}

export interface ShiftInput {
  guardUserId: number;
  gateNodeId?: number;
  plannedStart: string;
  plannedEnd: string;
}

export interface Checkpoint {
  id: number;
  locationNodeId: number;
  locationName: string | null;
  name: string;
  scanToken: string | null;
  qrUrl: string | null;
  nfcUid: string | null;
  latitude: number | null;
  longitude: number | null;
  radiusMeters: number;
  instructions: string | null;
  sortOrder: number;
  status: 'ACTIVE' | 'ARCHIVED';
  version: number;
}

export interface CheckpointInput {
  locationNodeId: number;
  name: string;
  nfcUid?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  radiusMeters?: number;
  instructions?: string | null;
  sortOrder?: number;
}

export interface PatrolPlan {
  key: string;
  name: string;
  startTimes: string[];
  windowMinutes: number;
  checkpointIds: number[];
  ordered: boolean;
  active: boolean;
}

export interface PatrolPlans {
  plans: PatrolPlan[];
  version: number;
}

export type RoundStatus = 'SCHEDULED' | 'IN_PROGRESS' | 'COMPLETED' | 'PARTIAL' | 'MISSED';

export interface PatrolRound {
  id: number;
  planKey: string;
  planName: string;
  scheduledStart: string;
  windowEnd: string;
  status: RoundStatus;
  expectedCount: number;
  scannedCount: number;
  validScanCount: number;
  startedByName: string | null;
  missedCheckpointIds: number[];
}

export interface PatrolScan {
  id: number;
  checkpointId: number;
  checkpointName: string;
  guardName: string;
  scannedAt: string;
  distanceMeters: number | null;
  isValid: boolean;
  invalidReason: string | null;
  observation: string;
  note: string | null;
  photoUrl: string | null;
  outOfOrder: boolean;
}

export interface RoundCheckpoint {
  id: number;
  name: string;
  scanned: boolean;
  valid: boolean;
}

export interface PatrolRoundDetail extends PatrolRound {
  scans: PatrolScan[];
  /** The checkpoints of the round in plan order, with whether each was scanned (and validly). */
  checkpoints: RoundCheckpoint[];
}

export interface Compliance {
  rounds: number;
  completed: number;
  partial: number;
  missed: number;
  scanPct: number | null;
}

export interface RoundList {
  items: PatrolRound[];
  compliance: Compliance;
  total: number;
  totalPages: number;
}

export interface RoundQuery {
  from?: string;
  to?: string;
  status?: RoundStatus;
  planKey?: string;
  sortBy?: 'scheduledStart';
  sortOrder?: 'asc' | 'desc';
  page?: number;
  limit?: number;
}

export type IncidentStatus = 'OPEN' | 'UNDER_REVIEW' | 'ACTION_TAKEN' | 'CLOSED';
export type Severity = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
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

export interface Incident {
  id: number;
  title: string;
  category: IncidentCategory;
  severity: Severity;
  description: string;
  occurredAt: string;
  locationNodeId: number | null;
  locationName: string | null;
  locationText: string | null;
  involvedUnitIds: number[];
  involvedUnitLabels: string[];
  source: 'GUARD' | 'ADMIN' | 'SOS' | 'PATROL';
  sosAlertId: number | null;
  status: IncidentStatus;
  reportedByName: string | null;
  assignedToUserId: number | null;
  assignedToName: string | null;
  actionNote: string | null;
  closureNote: string | null;
  closedAt: string | null;
  helpdeskTicketId: number | null;
  files: { fileId: number; url: string | null; name: string | null }[];
  timeline: { at: string; label: string; byName: string | null; note: string | null }[];
  version: number;
  createdAt: string;
}

export interface IncidentQuery {
  status?: IncidentStatus;
  severity?: Severity;
  category?: IncidentCategory;
  source?: Incident['source'];
  from?: string;
  to?: string;
  q?: string;
  sortBy?: 'occurredAt' | 'severity';
  sortOrder?: 'asc' | 'desc';
  page?: number;
  limit?: number;
}

export interface IncidentInput {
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

export interface IncidentPatch {
  status?: IncidentStatus;
  severity?: Severity;
  assignedToUserId?: number | null;
  actionNote?: string;
  closureNote?: string;
  helpdeskTicketId?: number | null;
  fileIds?: number[];
  version: number;
}

export type SosStatus = 'RAISED' | 'ACKNOWLEDGED' | 'RESOLVED' | 'CANCELLED' | 'FALSE_ALARM';
export type SosCategory = 'MEDICAL' | 'FIRE' | 'SECURITY' | 'ELDER' | 'OTHER';

export interface SosAlert {
  id: number;
  status: SosStatus;
  category: SosCategory;
  unitId: number | null;
  unitLabel: string | null;
  locationName: string | null;
  raisedVia: string | null;
  raisedByName: string | null;
  note: string | null;
  escalationLevel: number;
  acknowledgedByName: string | null;
  acknowledgedAt: string | null;
  responderStatus: 'ON_THE_WAY' | 'REACHED' | null;
  resolvedAt: string | null;
  resolutionNote: string | null;
  incidentId: number | null;
  version: number;
  createdAt: string;
}

export interface SosDetail extends SosAlert {
  timeline: { at: string; label: string; byName: string | null; note: string | null }[];
}

export interface SosQuery {
  status?: SosStatus;
  from?: string;
  to?: string;
  unitId?: number;
  category?: SosCategory;
  sortBy?: 'createdAt';
  sortOrder?: 'asc' | 'desc';
  page?: number;
  limit?: number;
}

export interface SosInput {
  category: SosCategory;
  unitId?: number;
  locationNodeId?: number;
  note?: string;
  startBroadcast?: boolean;
}

export interface SosRaised {
  id: number;
  status: SosStatus;
  duplicate: boolean;
  notified: { guardsOnDuty: number; committee: number; emergencyContacts: number };
}

export interface EmergencyPerson {
  name: string;
  age: number | null;
  bloodGroup: string | null;
  isSeniorCitizen: boolean;
  isDifferentlyAbled: boolean;
  mobilityNote: string | null;
  medicalNotes: string | null;
  preferredHospital: string | null;
  contacts: { name: string; relation: string; mobile: string }[];
}

export interface EmergencyProfiles {
  sosId: number;
  unitLabel: string | null;
  people: EmergencyPerson[];
}

export type CardStatus = 'PENDING_DEPOSIT' | 'ISSUED' | 'RETURNED' | 'LOST' | 'BLOCKED' | 'CANCELLED';
export type HolderType = 'RESIDENT' | 'STAFF' | 'VENDOR' | 'OTHER';

export interface AccessCard {
  id: number;
  cardNumber: string;
  rfidUid: string | null;
  holderType: HolderType;
  holderName: string;
  unitId: number | null;
  unitLabel: string | null;
  zoneNodeIds: number[];
  zoneNames: string[];
  status: CardStatus;
  validUntil: string | null;
  depositPaise: number;
  depositStatus: string;
  depositRefundedPaise: number;
  replacementFeePaise: number;
  issuedAt: string | null;
  version: number;
  createdAt: string;
}

export interface CardQuery {
  status?: CardStatus;
  holderType?: HolderType;
  unitId?: number;
  q?: string;
  sortBy?: 'createdAt' | 'cardNumber';
  sortOrder?: 'asc' | 'desc';
  page?: number;
  limit?: number;
}

export interface CardInput {
  cardNumber: string;
  rfidUid?: string;
  holderType: HolderType;
  holderName: string;
  holderUserId?: number;
  unitId?: number;
  zoneNodeIds?: number[];
  validUntil?: string;
  depositPaise?: number;
  replacesCardId?: number;
}

export interface IssuedCard {
  id: number;
  cardNumber: string;
  status: CardStatus;
  depositPaise: number;
  depositId: number | null;
  paymentOrderId: number | null;
}

export type KeyStatus = 'OUT' | 'RETURNED' | 'LOST';
export type IssuedToType = 'RESIDENT' | 'STAFF' | 'VENDOR' | 'GUARD' | 'OTHER';

export interface KeyEntry {
  id: number;
  keyLabel: string;
  keyTag: string;
  locationName: string | null;
  issuedToType: IssuedToType;
  issuedToName: string;
  unitLabel: string | null;
  purpose: string;
  issuedAt: string;
  dueBackAt: string;
  status: KeyStatus;
  overdue: boolean;
  returnedAt: string | null;
  depositPaise: number;
  depositStatus: string;
  version: number;
}

export interface KeyQuery {
  status?: KeyStatus;
  overdueOnly?: boolean;
  keyTag?: string;
  q?: string;
  from?: string;
  to?: string;
  sortBy?: 'issuedAt' | 'dueBackAt';
  sortOrder?: 'asc' | 'desc';
  page?: number;
  limit?: number;
}

export interface KeyInput {
  keyLabel: string;
  keyTag: string;
  locationNodeId?: number;
  issuedToType: IssuedToType;
  issuedToName: string;
  issuedToMobile?: string;
  issuedToUserId?: number;
  unitId?: number;
  purpose: string;
  dueBackAt: string;
  depositPaise?: number;
}
