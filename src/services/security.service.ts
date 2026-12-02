/** Module 17 admin Security calls (spec 8.13 devices and shifts, 8.6 patrol, 8.9 incidents, 8.8 SOS, 8.14 cards and keys). */
import { api, apiList } from '@/lib/apiClient';
import {
  mapCard,
  mapCheckpoint,
  mapCreatedDevice,
  mapDevice,
  mapIncident,
  mapIssuedCard,
  mapKey,
  mapPairing,
  mapPlans,
  mapProfiles,
  mapRoundDetail,
  mapRoundList,
  mapShift,
  mapSos,
  mapSosDetail,
  mapSosRaised,
} from './securityMappers';
import { arr, obj, paged } from './visitorsMappers';
import { pick } from './visitors.service';
import type {
  AccessCard,
  CardInput,
  CardQuery,
  Checkpoint,
  CheckpointInput,
  CreatedDevice,
  DeviceInput,
  EmergencyProfiles,
  GuardDevice,
  GuardShift,
  Incident,
  IncidentInput,
  IncidentPatch,
  IncidentQuery,
  IssuedCard,
  KeyEntry,
  KeyInput,
  KeyQuery,
  PairingCode,
  PatrolPlan,
  PatrolPlans,
  PatrolRoundDetail,
  RoundList,
  RoundQuery,
  ShiftInput,
  ShiftQuery,
  SosAlert,
  SosDetail,
  SosInput,
  SosQuery,
  SosRaised,
} from '@/types/security';
import type { Paged } from '@/types/visitors';

const PAGING = ['page', 'limit'];
const SORT = ['sortBy', 'sortOrder'];
export const DEVICE_LIST_KEYS = ['status'];
export const SHIFT_LIST_KEYS = ['from', 'to', 'guardUserId', 'gateNodeId', 'status', ...SORT, ...PAGING];
export const CHECKPOINT_LIST_KEYS = ['status', 'locationNodeId', 'q', ...SORT, ...PAGING];
export const ROUND_LIST_KEYS = ['from', 'to', 'status', 'planKey', ...SORT, ...PAGING];
export const INCIDENT_LIST_KEYS = [
  'status',
  'severity',
  'category',
  'source',
  'from',
  'to',
  'q',
  ...SORT,
  ...PAGING,
];
export const SOS_LIST_KEYS = ['status', 'from', 'to', 'unitId', 'category', ...SORT, ...PAGING];
export const CARD_LIST_KEYS = ['status', 'holderType', 'unitId', 'q', ...SORT, ...PAGING];
export const KEY_LIST_KEYS = ['status', 'overdueOnly', 'keyTag', 'q', 'from', 'to', ...SORT, ...PAGING];

const read = { plan: false } as const;
const post = <T>(path: string, body: unknown, map: (r: unknown) => T, idempotent = false) =>
  api<unknown>(path, { method: 'POST', body, idempotent }).then(map);
const patch = <T>(path: string, body: unknown, map: (r: unknown) => T) =>
  api<unknown>(path, { method: 'PATCH', body }).then(map);
const list = async <T>(
  path: string,
  q: object,
  keys: string[],
  map: (r: unknown) => T,
): Promise<Paged<T>> => {
  const r = await apiList<unknown>(path, { ...read, query: pick(q, keys) });
  return paged(r.data, r.pagination, map);
};

const D = '/security/guard-devices';
const SH = '/security/guard-shifts';
const CP = '/security/patrol-checkpoints';
const IN = '/security/incidents';
const SOS = '/security/sos';
const AC = '/security/access-cards';
const KR = '/security/key-register';

export const securityService = {
  // Devices (8.13.1, 8.13.2)
  devices: async (q: { status?: string } = {}): Promise<GuardDevice[]> => {
    const r = await apiList<unknown>(D, { ...read, query: pick(q, DEVICE_LIST_KEYS) });
    return (Array.isArray(r.data) ? r.data : arr(obj(r.data).items)).map(mapDevice);
  },
  createDevice: (body: DeviceInput): Promise<CreatedDevice> => post(D, body, mapCreatedDevice, true),
  updateDevice: (id: number, body: { name?: string; gateNodeId?: number | null; version: number }) =>
    patch(`${D}/${id}`, body, mapDevice),
  /** Step-up: the API client asks the admin to confirm on `401 REAUTH_REQUIRED` and retries. */
  pairingCode: (id: number, body: { version: number }): Promise<PairingCode> =>
    post(`${D}/${id}/pairing-code`, body, mapPairing),
  resetPin: (id: number, body: { userId: number; version: number }) =>
    post(`${D}/${id}/reset-pin`, body, r => r),
  revokeDevice: (id: number, body: { reason: string; version: number }) =>
    post(`${D}/${id}/revoke`, body, r => r),

  // Shifts (8.13.3)
  shifts: (q: ShiftQuery = {}): Promise<Paged<GuardShift>> => list(SH, q, SHIFT_LIST_KEYS, mapShift),
  createShifts: async (shifts: ShiftInput[]): Promise<GuardShift[]> => {
    const r = await api<unknown>(SH, { method: 'POST', body: { shifts }, idempotent: true });
    return (Array.isArray(r) ? r : arr(obj(r).items ?? obj(r).shifts)).map(mapShift);
  },
  updateShift: (
    id: number,
    body: { gateNodeId?: number | null; plannedStart?: string; plannedEnd?: string; version: number },
  ) => patch(`${SH}/${id}`, body, mapShift),
  cancelShift: (id: number, body: { reason: string; version: number }) =>
    post(`${SH}/${id}/cancel`, body, mapShift),
  endShift: (id: number, body: { reason: string; version: number }) =>
    post(`${SH}/${id}/end`, body, mapShift),

  // Patrol (8.6.2 to 8.6.4)
  checkpoints: (
    q: { status?: string; locationNodeId?: number; q?: string; page?: number; limit?: number } = {},
  ) => list(CP, q, CHECKPOINT_LIST_KEYS, mapCheckpoint),
  createCheckpoint: (body: CheckpointInput): Promise<Checkpoint> => post(CP, body, mapCheckpoint, true),
  updateCheckpoint: (id: number, body: Partial<CheckpointInput> & { version: number }) =>
    patch(`${CP}/${id}`, body, mapCheckpoint),
  archiveCheckpoint: (id: number, body: { version: number }) =>
    post(`${CP}/${id}/archive`, body, mapCheckpoint),
  rotateToken: (id: number, body: { version: number }) =>
    post(`${CP}/${id}/rotate-token`, body, mapCheckpoint),
  plans: (): Promise<PatrolPlans> => api<unknown>('/security/patrol-plans', read).then(mapPlans),
  savePlans: (body: { plans: PatrolPlan[]; version: number }): Promise<PatrolPlans> =>
    api<unknown>('/security/patrol-plans', { method: 'PUT', body }).then(mapPlans),
  rounds: async (q: RoundQuery = {}): Promise<RoundList> => {
    const r = await apiList<unknown>('/security/patrol-rounds', { ...read, query: pick(q, ROUND_LIST_KEYS) });
    return mapRoundList(r.data, r.pagination);
  },
  round: (id: number): Promise<PatrolRoundDetail> =>
    api<unknown>(`/security/patrol-rounds/${id}`, read).then(mapRoundDetail),

  // Incidents (8.9)
  incidents: (q: IncidentQuery = {}): Promise<Paged<Incident>> =>
    list(IN, q, INCIDENT_LIST_KEYS, mapIncident),
  incident: (id: number): Promise<Incident> => api<unknown>(`${IN}/${id}`, read).then(mapIncident),
  createIncident: (body: IncidentInput): Promise<Incident> => post(IN, body, mapIncident, true),
  updateIncident: (id: number, body: IncidentPatch): Promise<Incident> =>
    patch(`${IN}/${id}`, body, mapIncident),

  // SOS (8.8): always on, so reads keep the global 402 handling out of the way too.
  /** `background` polls send `X-User-Activity: 0` so the idle timer is not bumped. */
  sosList: async (q: SosQuery = {}, opts: { background?: boolean } = {}): Promise<Paged<SosAlert>> => {
    const r = await apiList<unknown>(SOS, {
      ...read,
      query: pick(q, SOS_LIST_KEYS),
      ...(opts.background ? { activity: false } : {}),
    });
    return paged(r.data, r.pagination, mapSos);
  },
  sos: (id: number): Promise<SosDetail> => api<unknown>(`${SOS}/${id}`, read).then(mapSosDetail),
  raiseSos: (body: SosInput): Promise<SosRaised> => post(SOS, body, mapSosRaised, true),
  acknowledgeSos: (id: number): Promise<SosAlert> => post(`${SOS}/${id}/acknowledge`, {}, mapSos),
  resolveSos: (
    id: number,
    body: { outcome: 'RESOLVED' | 'FALSE_ALARM'; note: string; createIncident?: boolean },
  ): Promise<SosAlert> => post(`${SOS}/${id}/resolve`, body, mapSos),
  /** Module 09 `GET /sos/:sosId/emergency-profiles` (only while the SOS is active). */
  emergencyProfiles: (sosId: number): Promise<EmergencyProfiles> =>
    api<unknown>(`/sos/${sosId}/emergency-profiles`, read).then(mapProfiles),

  // Access cards (8.14.1, 8.14.2)
  cards: (q: CardQuery = {}): Promise<Paged<AccessCard>> => list(AC, q, CARD_LIST_KEYS, mapCard),
  card: (id: number): Promise<AccessCard> => api<unknown>(`${AC}/${id}`, read).then(mapCard),
  issueCard: (body: CardInput): Promise<IssuedCard> => post(AC, body, mapIssuedCard, true),
  blockCard: (id: number, body: { reason: string; version: number }) =>
    post(`${AC}/${id}/block`, body, mapCard),
  unblockCard: (id: number, body: { version: number }) => post(`${AC}/${id}/unblock`, body, mapCard),
  returnCard: (id: number, body: { deductionPaise?: number; reason: string; version: number }) =>
    post(`${AC}/${id}/return`, body, mapCard),
  reportCardLost: (
    id: number,
    body: { note: string; chargeReplacementFee?: boolean; replacementFeePaise?: number; version: number },
  ) => post(`${AC}/${id}/report-lost`, body, mapCard),
  cancelCard: (id: number, body: { reason: string; version: number }) =>
    post(`${AC}/${id}/cancel`, body, mapCard),

  // Key register (8.14.3)
  keys: (q: KeyQuery = {}): Promise<Paged<KeyEntry>> => list(KR, q, KEY_LIST_KEYS, r => mapKey(r)),
  issueKey: (body: KeyInput): Promise<KeyEntry> => post(KR, body, r => mapKey(r), true),
  returnKey: (id: number, body: { note?: string; deductionPaise?: number; version: number }) =>
    post(`${KR}/${id}/return`, body, r => mapKey(r)),
  reportKeyLost: (id: number, body: { note: string; version: number }) =>
    post(`${KR}/${id}/report-lost`, body, r => mapKey(r)),
};
