/**
 * 27.6 safety reads and online-only writes (gate-console README section 10): SOS list, responder status and
 * emergency profiles (modules 17 and 09), emergency broadcasts and roll-call (module 16), patrol rounds (module 17).
 * SOS acknowledge / resolve, patrol scans, incidents and roll-call answers go through the engine (`recordEvent`).
 * Every call needs the GATE session and the paired device cookie; none of these answers is ever cached on disk
 * except the patrol rounds (BR-27-50, kept sealed by the Patrol screen).
 */
import { gateApi, gateFetch } from '@/lib/gate/api';
import type { Pagination } from '@/lib/apiClient';
import type { SosCategory } from '@/types/gate';

export type SosStatus = 'RAISED' | 'ACKNOWLEDGED';
export type ResponderStatus = 'ON_THE_WAY' | 'REACHED';

/** An item of `GET /gate/sos/active` (10.3). `raisedByMobile` is unmasked: show it only on the SOS card. */
export interface SosActiveItem {
  id: number;
  sosId: number;
  status: SosStatus;
  category: SosCategory;
  unitId: number | null;
  unitLabel: string | null;
  buildingName: string | null;
  floor: number | null;
  locationName: string | null;
  raisedByName: string | null;
  raisedByMobile: string | null;
  note: string | null;
  escalationLevel: number;
  acknowledgedByName: string | null;
  responderStatus: ResponderStatus | null;
  createdAt: string;
  raisedVia: 'RESIDENT_APP' | 'GATE' | 'ADMIN';
  acknowledgedByUserId: number | null;
  acknowledgedAt: string | null;
  responderUpdatedAt: string | null;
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
  contacts: { name: string; relation: string | null; mobile: string }[];
}
export interface EmergencyProfiles {
  sosId: number;
  unitLabel: string | null;
  people: EmergencyPerson[];
}

export type BroadcastType =
  | 'FIRE'
  | 'GAS_LEAK'
  | 'WATER'
  | 'LIFT_STUCK'
  | 'SECURITY_THREAT'
  | 'MEDICAL'
  | 'POWER'
  | 'NATURAL_DISASTER'
  | 'OTHER';
export interface GateBroadcast {
  id: number;
  type: BroadcastType;
  title: string;
  message: string;
  isDrill: boolean;
  startedAt: string;
  collectResponses: boolean;
  lastUpdateMessage: string | null;
}
export type RollStatus = 'SAFE' | 'NEED_HELP' | 'NO_RESPONSE';
export interface GateRollUnit {
  unitId: number;
  unitLabel: string;
  buildingCode: string | null;
  floor: number | null;
  status: RollStatus;
  peopleCount: number | null;
  note: string | null;
  respondedAt: string | null;
  channel: string | null;
  /** Always masked for guards (module 16). */
  contacts: { name: string; mobile: string }[];
}

export type RoundStatus = 'SCHEDULED' | 'IN_PROGRESS' | 'COMPLETED' | 'PARTIAL' | 'MISSED';
export interface PatrolCheckpoint {
  id: number;
  name: string;
  sortOrder: number;
  instructions: string | null;
  scanned: boolean;
  valid: boolean;
}
export interface PatrolRound {
  id: number;
  planKey: string | null;
  planName: string | null;
  scheduledStart: string;
  windowEnd: string;
  ordered: boolean;
  checkpointIds: number[];
  expectedCount: number;
  scannedCount: number;
  validScanCount: number;
  status: RoundStatus;
  startedAt: string | null;
  startedByUserId: number | null;
  startedByName: string | null;
  completedAt: string | null;
  closedAt: string | null;
  missedCheckpointIds: number[] | null;
  version: number;
  checkpoints: PatrolCheckpoint[];
}
export interface PatrolScanResult {
  scan: {
    id: number;
    checkpointId: number;
    isValid: boolean;
    invalidReason: 'OUT_OF_WINDOW' | 'TOO_FAR' | 'LOW_ACCURACY' | 'CLOCK_SKEW' | null;
    distanceMeters: number | null;
    outOfOrder: boolean;
  };
  round: { id: number; status: RoundStatus; validScanCount: number; expectedCount: number };
  incidentId: number | null;
  duplicate: boolean;
}

const poll = { activity: false } as const;

export const gateSafetyService = {
  /** `GET /gate/sos/active`: RAISED and ACKNOWLEDGED alerts, newest first. */
  activeSos: () => gateApi<SosActiveItem[]>('/gate/sos/active', poll),
  /** Online only; a repeat of the same status answers 200. */
  responderStatus: (id: number, responderStatus: ResponderStatus, clientEventId?: string) =>
    gateApi<unknown>(`/gate/sos/${id}/responder-status`, {
      method: 'POST',
      body: { responderStatus, ...(clientEventId ? { clientEventId } : {}) },
    }),
  /** Module 09: online only, kept in memory while the SOS card is open (BR-27-18). Only for an SOS with a flat. */
  emergencyProfiles: (sosId: number) => gateApi<EmergencyProfiles>(`/gate/sos/${sosId}/emergency-profiles`),

  /** `GET /gate/emergency-broadcasts/active`: every ACTIVE broadcast (BR-27-68). */
  activeBroadcasts: () => gateApi<GateBroadcast[]>('/gate/emergency-broadcasts/active', poll),
  /** One page of the roll-call (masked contacts). */
  rollCall: async (id: number, page = 1, limit = 100) => {
    const r = await gateFetch<GateRollUnit[]>(`/gate/emergency-broadcasts/${id}/roll-call`, {
      ...poll,
      query: { page, limit },
    });
    return { data: r.data ?? [], pagination: r.pagination as Pagination | undefined };
  },

  /** `GET /gate/patrol/rounds`: last and next 12 hours (BR-27-50). */
  rounds: () => gateApi<PatrolRound[]>('/gate/patrol/rounds', poll),
  /** Online only. */
  startRound: (id: number, clientEventId: string) =>
    gateApi<PatrolRound>(`/gate/patrol/rounds/${id}/start`, { method: 'POST', body: { clientEventId } }),
  /** Ad-hoc round (online only, `Idempotency-Key` required). */
  adHocRound: (clientEventId: string) =>
    gateApi<PatrolRound>('/gate/patrol/rounds', {
      method: 'POST',
      body: { clientEventId },
      idempotencyKey: clientEventId,
    }),
};
