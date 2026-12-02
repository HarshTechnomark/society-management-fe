/**
 * Response mapping for the module 17 admin Security calls (spec 8.6, 8.8, 8.9, 8.13, 8.14). Assumptions beyond
 * what the spec prints:
 * - a device's `gate` is `{ id, name }` (8.13.2) or flat `gateNodeId` / `gateName`;
 * - a shift names its guard as `guardName` or `guard: { name }`, its gate as `gate` or `gateName`;
 * - a checkpoint may carry `qrUrl`; without it the QR content is `https://gate.societyapp.in/cp/<scanToken>` (7.7);
 * - the location name of a checkpoint, incident or key is `locationName` or `location: { name }`;
 * - the rounds list `compliance` sits in `data.compliance` when `data` is an object; for a plain array it is
 *   worked out here from the closed rounds of the page (same formula as 8.6.4);
 * - incident evidence comes as `files: [{ fileId | id, url, name }]`; involved flats as `involvedUnits: [{ id, label }]`
 *   or `involvedUnitIds` with `involvedUnitLabels`;
 * - SOS create returns the alert (8.8.1); actions return the updated alert;
 * - access card zones come as `zones: [{ id, name }]` or `zoneNodeIds`;
 * - a key entry's `overdue` is computed from `dueBackAt` when the API leaves it out.
 */
import type {
  AccessCard,
  Checkpoint,
  Compliance,
  CreatedDevice,
  EmergencyProfiles,
  GuardDevice,
  GuardShift,
  Incident,
  IssuedCard,
  KeyEntry,
  PairingCode,
  PatrolPlan,
  PatrolPlans,
  PatrolRound,
  PatrolRoundDetail,
  RoundList,
  SosAlert,
  SosDetail,
  SosRaised,
} from '@/types/security';
import { arr, bool, mapTimeline, named, num, numOrNull, obj, str, strOrNull } from './visitorsMappers';

const nameOf = (v: unknown, flat: unknown) => strOrNull(obj(v).name ?? flat);
const ids = (v: unknown) =>
  arr(v)
    .map(x => num(typeof x === 'object' ? obj(x).id : x))
    .filter(n => n > 0);

export function mapDevice(raw: unknown): GuardDevice {
  const r = obj(raw);
  return {
    id: num(r.id),
    name: str(r.name),
    deviceType: r.deviceType === 'PHONE' ? 'PHONE' : 'TABLET',
    gate: named(r.gate, r.gateName, r.gateNodeId),
    status: str(r.status, 'PENDING_PAIRING') as GuardDevice['status'],
    pairedAt: strOrNull(r.pairedAt),
    lastSeenAt: strOrNull(r.lastSeenAt),
    online: bool(r.online),
    appVersion: strOrNull(r.appVersion),
    pendingQueueSize: num(r.pendingQueueSize),
    enrolledGuards: arr(r.enrolledGuards).map(g => {
      const o = obj(g);
      return { userId: num(o.userId), name: str(o.name), pinLocked: bool(o.pinLocked) };
    }),
    version: num(r.version, 1),
  };
}

export function mapPairing(raw: unknown): PairingCode {
  const r = obj(raw);
  return {
    pairingCode: str(r.pairingCode),
    pairingCodeExpiresAt: str(r.pairingCodeExpiresAt),
    pairUrl: strOrNull(r.pairUrl),
  };
}

export function mapCreatedDevice(raw: unknown): CreatedDevice {
  const r = obj(raw);
  const u = obj(r.usage);
  return {
    ...mapPairing(r),
    id: num(r.id),
    name: str(r.name),
    status: str(r.status, 'PENDING_PAIRING') as CreatedDevice['status'],
    usage: u.used == null ? null : { used: num(u.used), limit: numOrNull(u.limit) },
  };
}

export function mapShift(raw: unknown): GuardShift {
  const r = obj(raw);
  return {
    id: num(r.id),
    guardUserId: num(r.guardUserId ?? obj(r.guard).id),
    guardName: str(r.guardName ?? obj(r.guard).name),
    gate: named(r.gate, r.gateName, r.gateNodeId),
    plannedStart: strOrNull(r.plannedStart),
    plannedEnd: strOrNull(r.plannedEnd),
    status: str(r.status, 'SCHEDULED') as GuardShift['status'],
    startedAt: strOrNull(r.startedAt),
    endedAt: strOrNull(r.endedAt),
    endReason: strOrNull(r.endReason),
    handoverNote: strOrNull(r.handoverNote),
    handoverToName: strOrNull(r.handoverToName),
    handoverAcknowledgedAt: strOrNull(r.handoverAcknowledgedAt),
    handoverAcknowledgedByName: strOrNull(r.handoverAcknowledgedByName),
    cancelReason: strOrNull(r.cancelReason),
    version: num(r.version, 1),
  };
}

export const CHECKPOINT_QR_BASE = 'https://gate.societyapp.in/cp/';

export function mapCheckpoint(raw: unknown): Checkpoint {
  const r = obj(raw);
  const token = strOrNull(r.scanToken);
  return {
    id: num(r.id),
    locationNodeId: num(r.locationNodeId ?? obj(r.location).id),
    locationName: nameOf(r.location, r.locationName ?? r.locationPath),
    name: str(r.name),
    scanToken: token,
    qrUrl: strOrNull(r.qrUrl) ?? (token ? CHECKPOINT_QR_BASE + token : null),
    nfcUid: strOrNull(r.nfcUid),
    latitude: numOrNull(r.latitude),
    longitude: numOrNull(r.longitude),
    radiusMeters: num(r.radiusMeters, 50),
    instructions: strOrNull(r.instructions),
    sortOrder: num(r.sortOrder),
    status: r.status === 'ARCHIVED' ? 'ARCHIVED' : 'ACTIVE',
    version: num(r.version, 1),
  };
}

export function mapPlan(raw: unknown): PatrolPlan {
  const p = obj(raw);
  return {
    key: str(p.key),
    name: str(p.name),
    startTimes: arr(p.startTimes).map(t => str(t)),
    windowMinutes: num(p.windowMinutes, 30),
    checkpointIds: ids(p.checkpointIds),
    ordered: bool(p.ordered),
    active: p.active === undefined ? true : bool(p.active),
  };
}

export function mapPlans(raw: unknown): PatrolPlans {
  const r = obj(raw);
  return { plans: arr(r.plans).map(mapPlan), version: num(r.version, 1) };
}

export function mapRound(raw: unknown): PatrolRound {
  const r = obj(raw);
  return {
    id: num(r.id),
    planKey: str(r.planKey),
    planName: str(r.planName),
    scheduledStart: str(r.scheduledStart),
    windowEnd: str(r.windowEnd),
    status: str(r.status, 'SCHEDULED') as PatrolRound['status'],
    expectedCount: num(r.expectedCount),
    scannedCount: num(r.scannedCount),
    validScanCount: num(r.validScanCount),
    startedByName: strOrNull(r.startedByName ?? obj(r.startedBy).name),
    missedCheckpointIds: ids(r.missedCheckpointIds),
  };
}

export function mapRoundDetail(raw: unknown): PatrolRoundDetail {
  const r = obj(raw);
  return {
    ...mapRound(r),
    checkpoints: arr(r.checkpoints).map(c => {
      const o = obj(c);
      return { id: num(o.id), name: str(o.name), scanned: bool(o.scanned), valid: bool(o.valid) };
    }),
    scans: arr(r.scans).map(s => {
      const o = obj(s);
      return {
        id: num(o.id),
        checkpointId: num(o.checkpointId),
        checkpointName: str(o.checkpointName ?? obj(o.checkpoint).name),
        guardName: str(o.guardName ?? obj(o.guard).name),
        scannedAt: str(o.scannedAt),
        distanceMeters: numOrNull(o.distanceMeters),
        isValid: bool(o.isValid),
        invalidReason: strOrNull(o.invalidReason),
        observation: str(o.observation, 'ALL_OK'),
        note: strOrNull(o.note),
        photoUrl: strOrNull(o.photoUrl),
        outOfOrder: bool(o.outOfOrder),
      };
    }),
  };
}

const CLOSED = ['COMPLETED', 'PARTIAL', 'MISSED'];

/** Spec 8.6.4: `scanPct = round(100 × Σ validScanCount ÷ Σ expectedCount)` over closed rounds. */
export function computeCompliance(rounds: PatrolRound[]): Compliance {
  const closed = rounds.filter(r => CLOSED.includes(r.status));
  const expected = closed.reduce((s, r) => s + r.expectedCount, 0);
  const valid = closed.reduce((s, r) => s + r.validScanCount, 0);
  return {
    rounds: closed.length,
    completed: closed.filter(r => r.status === 'COMPLETED').length,
    partial: closed.filter(r => r.status === 'PARTIAL').length,
    missed: closed.filter(r => r.status === 'MISSED').length,
    scanPct: expected > 0 ? Math.round((100 * valid) / expected) : null,
  };
}

export function mapRoundList(
  data: unknown,
  pagination: { total?: number; totalPages?: number } | undefined,
): RoundList {
  const isArr = Array.isArray(data);
  const o = obj(data);
  const items = (isArr ? (data as unknown[]) : arr(o.items)).map(mapRound);
  const c = obj(o.compliance);
  const p = isArr ? pagination : ((o.pagination as typeof pagination) ?? pagination);
  return {
    items,
    compliance:
      o.compliance != null
        ? {
            rounds: num(c.rounds),
            completed: num(c.completed),
            partial: num(c.partial),
            missed: num(c.missed),
            scanPct: numOrNull(c.scanPct),
          }
        : computeCompliance(items),
    total: num(p?.total, items.length),
    totalPages: Math.max(1, num(p?.totalPages, 1)),
  };
}

export function mapIncident(raw: unknown): Incident {
  const r = obj(raw);
  const units = arr(r.involvedUnits);
  return {
    id: num(r.id),
    title: str(r.title),
    category: str(r.category, 'OTHER') as Incident['category'],
    severity: str(r.severity, 'MEDIUM') as Incident['severity'],
    description: str(r.description),
    occurredAt: str(r.occurredAt),
    locationNodeId: numOrNull(r.locationNodeId),
    locationName: nameOf(r.location, r.locationName),
    locationText: strOrNull(r.locationText),
    involvedUnitIds: units.length ? ids(units) : ids(r.involvedUnitIds),
    involvedUnitLabels: units.length
      ? units.map(u => str(obj(u).label ?? obj(u).unitLabel))
      : arr(r.involvedUnitLabels).map(x => str(x)),
    source: str(r.source, 'ADMIN') as Incident['source'],
    sosAlertId: numOrNull(r.sosAlertId),
    status: str(r.status, 'OPEN') as Incident['status'],
    reportedByName: strOrNull(r.reportedByName ?? obj(r.reportedBy).name),
    assignedToUserId: numOrNull(r.assignedToUserId ?? obj(r.assignedTo).id),
    assignedToName: strOrNull(r.assignedToName ?? obj(r.assignedTo).name),
    actionNote: strOrNull(r.actionNote),
    closureNote: strOrNull(r.closureNote),
    closedAt: strOrNull(r.closedAt),
    helpdeskTicketId: numOrNull(r.helpdeskTicketId),
    files: arr(r.files).map(f => {
      const o = obj(f);
      return { fileId: num(o.fileId ?? o.id), url: strOrNull(o.url), name: strOrNull(o.name ?? o.fileName) };
    }),
    timeline: mapTimeline(r.timeline),
    version: num(r.version, 1),
    createdAt: str(r.createdAt),
  };
}

export function mapSos(raw: unknown): SosAlert {
  const r = obj(raw);
  const rs = strOrNull(r.responderStatus);
  return {
    id: num(r.id),
    status: str(r.status, 'RAISED') as SosAlert['status'],
    category: str(r.category, 'OTHER') as SosAlert['category'],
    unitId: numOrNull(r.unitId),
    unitLabel: strOrNull(r.unitLabel),
    locationName: nameOf(r.location, r.locationName),
    raisedVia: strOrNull(r.raisedVia),
    raisedByName: strOrNull(r.raisedByName ?? obj(r.raisedBy).name),
    note: strOrNull(r.note),
    escalationLevel: num(r.escalationLevel),
    acknowledgedByName: strOrNull(r.acknowledgedByName),
    acknowledgedAt: strOrNull(r.acknowledgedAt),
    responderStatus: rs === 'ON_THE_WAY' || rs === 'REACHED' ? rs : null,
    resolvedAt: strOrNull(r.resolvedAt),
    resolutionNote: strOrNull(r.resolutionNote),
    incidentId: numOrNull(r.incidentId),
    version: num(r.version, 1),
    createdAt: str(r.createdAt),
  };
}

export const mapSosDetail = (raw: unknown): SosDetail => ({
  ...mapSos(raw),
  timeline: mapTimeline(obj(raw).timeline),
});

export function mapSosRaised(raw: unknown): SosRaised {
  const r = obj(raw);
  const n = obj(r.notified);
  return {
    id: num(r.id),
    status: str(r.status, 'RAISED') as SosRaised['status'],
    duplicate: bool(r.duplicate),
    notified: {
      guardsOnDuty: num(n.guardsOnDuty),
      committee: num(n.committee),
      emergencyContacts: num(n.emergencyContacts),
    },
  };
}

export function mapProfiles(raw: unknown): EmergencyProfiles {
  const r = obj(raw);
  return {
    sosId: num(r.sosId),
    unitLabel: strOrNull(r.unitLabel),
    people: arr(r.people).map(p => {
      const o = obj(p);
      return {
        name: str(o.name),
        age: numOrNull(o.age),
        bloodGroup: strOrNull(o.bloodGroup),
        isSeniorCitizen: bool(o.isSeniorCitizen),
        isDifferentlyAbled: bool(o.isDifferentlyAbled),
        mobilityNote: strOrNull(o.mobilityNote),
        medicalNotes: strOrNull(o.medicalNotes),
        preferredHospital: strOrNull(o.preferredHospital),
        contacts: arr(o.contacts).map(c => {
          const x = obj(c);
          return { name: str(x.name), relation: str(x.relation), mobile: str(x.mobile) };
        }),
      };
    }),
  };
}

export function mapCard(raw: unknown): AccessCard {
  const r = obj(raw);
  const zones = arr(r.zones);
  return {
    id: num(r.id),
    cardNumber: str(r.cardNumber),
    rfidUid: strOrNull(r.rfidUid),
    holderType: str(r.holderType, 'OTHER') as AccessCard['holderType'],
    holderName: str(r.holderName),
    unitId: numOrNull(r.unitId),
    unitLabel: strOrNull(r.unitLabel),
    zoneNodeIds: zones.length ? ids(zones) : ids(r.zoneNodeIds),
    zoneNames: zones.map(z => str(typeof z === 'object' ? obj(z).name : z)).filter(Boolean),
    status: str(r.status, 'ISSUED') as AccessCard['status'],
    validUntil: strOrNull(r.validUntil),
    depositPaise: num(r.depositPaise),
    depositStatus: str(r.depositStatus, 'NONE'),
    depositRefundedPaise: num(r.depositRefundedPaise),
    replacementFeePaise: num(r.replacementFeePaise),
    issuedAt: strOrNull(r.issuedAt),
    version: num(r.version, 1),
    createdAt: str(r.createdAt),
  };
}

export function mapIssuedCard(raw: unknown): IssuedCard {
  const r = obj(raw);
  return {
    id: num(r.id),
    cardNumber: str(r.cardNumber),
    status: str(r.status, 'ISSUED') as IssuedCard['status'],
    depositPaise: num(r.depositPaise),
    depositId: numOrNull(r.depositId),
    paymentOrderId: numOrNull(r.paymentOrderId),
  };
}

export function mapKey(raw: unknown, now = Date.now()): KeyEntry {
  const r = obj(raw);
  const status = str(r.status, 'OUT') as KeyEntry['status'];
  const due = str(r.dueBackAt);
  return {
    id: num(r.id),
    keyLabel: str(r.keyLabel),
    keyTag: str(r.keyTag),
    locationName: nameOf(r.location, r.locationName),
    issuedToType: str(r.issuedToType, 'OTHER') as KeyEntry['issuedToType'],
    issuedToName: str(r.issuedToName),
    unitLabel: strOrNull(r.unitLabel),
    purpose: str(r.purpose),
    issuedAt: str(r.issuedAt),
    dueBackAt: due,
    status,
    overdue: r.overdue != null ? bool(r.overdue) : status === 'OUT' && Date.parse(due) < now,
    returnedAt: strOrNull(r.returnedAt),
    depositPaise: num(r.depositPaise),
    depositStatus: str(r.depositStatus, 'NONE'),
    version: num(r.version, 1),
  };
}
