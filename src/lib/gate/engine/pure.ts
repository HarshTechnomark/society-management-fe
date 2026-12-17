/**
 * Pure helpers of the engine (no storage, no network): response reading, BR-27-18 payload scrubbing, batch cutting
 * (BR-27-26), the batch envelope (spec 8.3) and the 5.9 conflict decisions. Unit-tested on their own.
 */
import {
  OUTBOX_ROUTES,
  type BatchEnvelope,
  type BatchEvent,
  type GateEventType,
  type IncidentCreateBody,
  type OutboxItemType,
} from '@/types/gate';
import { classifyError } from '../api';
import type { OutboxRecord } from '../db';
import type { OutboxView } from '../engine.types';

export const BATCH_MAX_EVENTS = 50;
export const BATCH_MAX_BYTES = 256 * 1024;
/** A photo that never reached an outbox item (the form was left) is removed after this (orphan media). */
export const DRAFT_MEDIA_MS = 3_600_000;
/** Late photo attach is allowed for 24 hours after the entry (module 17). */
export const LATE_ATTACH_MS = 24 * 3_600_000;
export const KEEP_SETTLED_MS = 24 * 3_600_000;
export const KEEP_DISCARDED_MS = 7 * 24 * 3_600_000;
export const QUARANTINE_MS = 7 * 24 * 3_600_000;
export const BATCH_IN_PROGRESS_WAIT_MS = 5_000;
export const PHOTO_EDGE_PX = 800;
export const PHOTO_SOFT_LIMIT = 200 * 1024;

/** Statuses still waiting to be sent. */
export const QUEUED: readonly string[] = ['PENDING', 'SENDING', 'HELD'];
/** Statuses that count against the outbox quota (BR-27-32): everything not settled. */
export const ACTIVE: readonly string[] = ['PENDING', 'SENDING', 'HELD', 'REJECTED', 'EXPIRED'];
/** Final statuses that raise `itemSettled`. */
export const SETTLED: readonly string[] = ['APPLIED', 'CONFLICT', 'REJECTED', 'SUPERSEDED', 'EXPIRED'];

/** Client codes the engine writes into `resultCode` (translated under `gate.code.*`). */
export const CLIENT_CODE = {
  targetRejected: 'TARGET_REJECTED',
  tooOld: 'OFFLINE_EVENT_TOO_OLD',
  corrupt: 'LOCAL_DATA_CORRUPT',
  residentApproved: 'RESIDENT_ALREADY_APPROVED',
  enteredAfterDenied: 'ENTERED_AFTER_DENIED',
  storageFull: 'LOCAL_STORAGE_FULL',
  photoSkipped: 'PHOTO_NOT_SENT',
  staffAlreadyInside: 'STAFF_ALREADY_INSIDE',
} as const;

/** Server codes that `retry()` may move back to PENDING (BR-27-31). */
export const RETRYABLE_BY_GUARD = ['PERMISSION_DENIED', 'FEATURE_NOT_IN_PLAN'];

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object';
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/** The record a route's data stands for: the entry of a walk-in / pass admit, else the object itself. */
function mainOf(type: OutboxItemType, data: unknown): Record<string, unknown> | null {
  if (!isObj(data)) return null;
  if (type === 'VISITOR_ENTRY_CREATE') {
    const e = Array.isArray(data.entries) ? data.entries[0] : null;
    return isObj(e) ? e : null;
  }
  if (type === 'PASS_ADMIT') return isObj(data.entry) ? data.entry : null;
  return data;
}

/** The server id created or touched by an online route (stored as `resultEntityId`, BR-27-23). */
export function entityIdOf(type: OutboxItemType, data: unknown): number | null {
  const m = mainOf(type, data);
  if (!m) return null;
  const direct = num(m.id) ?? num(m.entryId) ?? num(m.shiftId);
  if (direct !== null) return direct;
  for (const k of [
    'entry',
    'delivery',
    'sos',
    'incident',
    'scan',
    'keyEntry',
    'session',
    'violation',
    'issue',
  ])
    if (isObj(m[k]) && num((m[k] as Record<string, unknown>).id) !== null)
      return num((m[k] as Record<string, unknown>).id);
  return null;
}

/** `syncConflict` of an online answer (module 17 stores the entry with it): CONFLICT instead of APPLIED. */
export function conflictOf(type: OutboxItemType, data: unknown): string | null {
  const m = mainOf(type, data);
  const c = m?.syncConflict;
  return typeof c === 'string' && c && c !== 'CLOCK_SKEW' ? c : null;
}

/** BR-17-59 mask: `98XXXXX678`. */
export function maskMobile(m: string): string {
  const d = m.replace(/\D/g, '');
  if (d.length < 6) return 'X'.repeat(d.length);
  return d.slice(0, 2) + 'X'.repeat(d.length - 5) + d.slice(-3);
}

const MOBILE_KEYS = ['mobile', 'issuedToMobile'];
/** BR-27-18: once applied, the typed mobile numbers of the payload are replaced by the masked value. */
export function scrubPayload(payload: Record<string, unknown>): Record<string, unknown> {
  let out = payload;
  for (const k of MOBILE_KEYS) {
    const v = payload[k];
    if (typeof v === 'string' && /\d{6,}/.test(v.replace(/\D/g, '')) && !v.includes('X')) {
      if (out === payload) out = { ...payload };
      out[k] = maskMobile(v);
    }
  }
  return out;
}

/** The online route with `:id` filled, or null when the target is not known yet. */
export function routeFor(type: OutboxItemType, targetId: number | null | undefined): string | null {
  const { path } = OUTBOX_ROUTES[type];
  if (!path.includes(':id')) return path;
  return targetId ? path.replace(':id', String(targetId)) : null;
}

/** The batch item of an outbox record (spec 8.3): `targetId` wins over `targetClientEventId`. */
export function batchEventOf(rec: OutboxRecord, payload: Record<string, unknown>): BatchEvent {
  const ev: BatchEvent = {
    seq: rec.seq,
    clientEventId: rec.clientEventId,
    type: rec.type as GateEventType,
    deviceRecordedAt: rec.deviceRecordedAt,
    payload: payload as never,
  };
  if (rec.recordedByUserId != null) ev.recordedByUserId = rec.recordedByUserId;
  if (rec.targetId != null) ev.targetId = rec.targetId;
  else if (rec.targetClientEventId) ev.targetClientEventId = rec.targetClientEventId;
  return ev;
}

const encoder = new TextEncoder();
export const jsonBytes = (v: unknown) => encoder.encode(JSON.stringify(v)).length;

/**
 * BR-27-26: how many of `sizes` (bytes of each event, in seq order) go into one batch: at most `maxEvents` and
 * `maxBytes`, always at least one.
 */
export function cutBatch(sizes: readonly number[], maxEvents = BATCH_MAX_EVENTS, maxBytes = BATCH_MAX_BYTES) {
  let total = 600; // the envelope fields
  let n = 0;
  for (const s of sizes) {
    if (n >= maxEvents) break;
    if (n > 0 && total + s + 1 > maxBytes) break;
    total += s + 1;
    n++;
  }
  return Math.max(1, Math.min(n, sizes.length));
}

export function envelopeOf(
  clientBatchId: string,
  events: BatchEvent[],
  o: { appVersion: string; nowMs: number; offsetMs: number; recovered?: boolean },
): BatchEnvelope {
  const env: BatchEnvelope = {
    clientBatchId,
    schemaVersion: 1,
    appVersion: o.appVersion,
    deviceSentAt: new Date(o.nowMs).toISOString(),
    clockOffsetMs: Math.max(-86_400_000, Math.min(86_400_000, Math.round(o.offsetMs))),
    events,
  };
  if (o.recovered) env.recoveredFromQuarantine = true;
  return env;
}

// ------------------------------------------------------------------ 5.9 conflict decisions

/** A rejected `VISITOR_ENTRY_DECISION` the 5.9 handler looks at. */
export const isDecisionRace = (type: OutboxItemType, code: string | null, payload: Record<string, unknown>) =>
  type === 'VISITOR_ENTRY_DECISION' &&
  (code === 'INVALID_STATE' || code === 'VISITOR_ALREADY_DECIDED') &&
  payload.decision === 'PHONE_APPROVED';

export type DecisionOutcome =
  { kind: 'SUPERSEDED'; checkIn: boolean } | { kind: 'DENIED' } | { kind: 'KEEP' };

/** 5.9 rows 1 and 2, from the entry fetched after the rejection. */
export function decisionOutcome(entry: { status: string; decisionSource: string | null }): DecisionOutcome {
  if (entry.status === 'DENIED') return { kind: 'DENIED' };
  if (['APPROVED', 'INSIDE', 'EXITED', 'AUTO_EXITED'].includes(entry.status))
    return { kind: 'SUPERSEDED', checkIn: entry.status === 'APPROVED' };
  return { kind: 'KEEP' };
}

/**
 * A server result that means "already done" (5.9): treated as CONFLICT, not REJECTED. `SOS_ALREADY_ACKNOWLEDGED` on
 * a replayed `SOS_ACK`: another guard answered first, the alert is handled (27.6 README 10.8).
 */
export const isDoneConflict = (code: string | null) =>
  code === 'EXIT_DUPLICATE' || code === 'SOS_ALREADY_ACKNOWLEDGED';

/** A person inside now (`GET /gate/staff/inside`, module 20). */
export interface StaffInsideRow {
  personType: string;
  personId: number;
  inAt: string;
}

/**
 * 5.9 "Offline staff IN twice": a replayed `STAFF_ENTRY` IN answered `ALREADY_INSIDE` is SUPERSEDED (already inside)
 * when the person's open visit began at or before this event's time; otherwise it stays a failure-queue item.
 */
export function staffAlreadyInside(
  inside: readonly StaffInsideRow[],
  payload: Record<string, unknown>,
  deviceRecordedAt: string,
): boolean {
  if (payload.direction !== 'IN') return false;
  const p = inside.find(x => x.personType === payload.personType && x.personId === payload.personId);
  if (!p) return false;
  const at = Date.parse(typeof payload.occurredAt === 'string' ? payload.occurredAt : deviceRecordedAt);
  const inAt = Date.parse(p.inAt);
  return Number.isFinite(at) && Number.isFinite(inAt) && inAt <= at;
}

/**
 * 5.9 and BR-27-53: the failure-queue items that offer one-tap "Report incident", with the incident body to record
 * (`engine.recordEvent('INCIDENT_CREATE', body)`; the engine fills `clientEventId`). Null when nothing is offered.
 */
export function incidentOffer(
  view: Pick<OutboxView, 'type' | 'status' | 'resultCode' | 'payload' | 'deviceRecordedAt'>,
  unitLabel?: string | null,
): IncidentCreateBody | null {
  if (view.status !== 'REJECTED') return null;
  const p = view.payload;
  const who =
    typeof p.name === 'string' ? p.name : typeof p.collectedByName === 'string' ? p.collectedByName : '';
  const flat = unitLabel ? ` Flat ${unitLabel}.` : '';
  const base = { clientEventId: '', occurredAt: view.deviceRecordedAt };
  switch (view.resultCode) {
    case CLIENT_CODE.enteredAfterDenied:
      return {
        ...base,
        title: 'Offline entry after resident denied',
        category: 'OTHER',
        severity: 'MEDIUM',
        description: `Visitor ${who || 'unknown'} entered while offline although the resident denied.${flat}`,
      };
    case 'VISITOR_BLACKLISTED':
      return {
        ...base,
        title: 'Blocked visitor was let in',
        category: 'TRESPASS',
        severity: 'HIGH',
        description: `Blocked visitor ${who || 'unknown'} was let in while the tablet was offline.${flat}`,
      };
    case 'DELIVERY_CODE_INVALID':
    case 'DELIVERY_CODE_LOCKED':
    case 'HANDOVER_NOT_ALLOWED':
      return {
        ...base,
        title: 'Parcel handed over without a valid code',
        category: 'OTHER',
        severity: 'MEDIUM',
        description: `Parcel handed over offline to ${who || 'unknown'} without a valid code.${flat}`,
      };
    case 'APPROVAL_WINDOW_PASSED':
      return {
        ...base,
        title: 'Offline entry after the approval window',
        category: 'OTHER',
        severity: 'LOW',
        description: `Visitor entered while offline after the approval window passed.${flat}`,
      };
    default:
      return null;
  }
}

/** Codes with their own text under `gate.code.*`; everything else shows `gate.error.generic` (BR-27-62). */
export const CODE_KEYS: readonly string[] = [
  'TARGET_REJECTED',
  'OFFLINE_EVENT_TOO_OLD',
  'LOCAL_DATA_CORRUPT',
  'RESIDENT_ALREADY_APPROVED',
  'ENTERED_AFTER_DENIED',
  'LOCAL_STORAGE_FULL',
  'PHOTO_NOT_SENT',
  'VISITOR_BLACKLISTED',
  'DELIVERY_CODE_INVALID',
  'EXIT_DUPLICATE',
  'PASS_OVERUSED',
  'PASS_CANCELLED',
  'UNIT_NOT_FOUND',
  'CLIENT_EVENT_CONFLICT',
  'ROUND_CLOSED',
  'PERMISSION_DENIED',
  'FEATURE_NOT_IN_PLAN',
  'ACTOR_NOT_ALLOWED',
  'APPROVAL_WINDOW_PASSED',
  'VALIDATION_FAILED',
  'ALREADY_INSIDE',
  'SOS_ALREADY_ACKNOWLEDGED',
  'STAFF_ALREADY_INSIDE',
];
/** The translation key of an outbox `resultCode`. */
export const codeMessageKey = (code: string | null | undefined): string =>
  code && CODE_KEYS.includes(code) ? `gate.code.${code}` : 'gate.error.generic';

/**
 * An upload failure that will not heal by retrying: a 4xx other than 401 (session), 408, 409 in progress, 423 and
 * 429 (BR-27-29 TERMINAL). Network errors and 5xx are retryable: the item and its photo stay queued.
 */
export const uploadRefused = (status: number, code: string) =>
  classifyError(status, code, 'item').cls === 'TERMINAL';
