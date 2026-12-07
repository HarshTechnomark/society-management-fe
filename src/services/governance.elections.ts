/**
 * Module 22 part C calls: elections (8.7) and the returning officer desk. Officer routes answer
 * `403 NOT_RETURNING_OFFICER` to anyone but the assigned officer (BR-22-69).
 */
import { api, apiEnvelope } from '@/lib/apiClient';
import type {
  ElectionInput,
  ElectionListQuery,
  ElectionPatch,
  ElectionStatus,
  PaperNominationInput,
  ProxyDecisionInput,
  ReasonOnly,
  RollAddInput,
  RollEditInput,
  RollQuery,
  ScrutinyInput,
  TieBreakInput,
  Ver,
} from '@/types/governance';
import { del, list, patch, pick, post } from './governanceApi';
import {
  listOf,
  mapCandidate,
  mapDeclare,
  mapElection,
  mapElectionCount,
  mapElectionDetail,
  mapElectionResults,
  mapElectionRoll,
  mapElectionRollRow,
  mapElectionSponsor,
  mapRollRefresh,
  mapStatusResult,
  rollEnvelope,
} from './governanceMappers';

const e = (id: number) => `/elections/${id}`;
const o = (id: number) => `/elections/${id}/officer`;
const status = mapStatusResult<ElectionStatus>;

export const electionsService = {
  list: (q: ElectionListQuery = {}) => list('/elections', q, mapElection),
  detail: (id: number) => api<unknown>(e(id)).then(mapElectionDetail),
  /** POST (Idem); one unfinished election (`409 ELECTION_ALREADY_ACTIVE`). */
  create: (body: ElectionInput) => post<unknown>('/elections', body, true).then(mapElectionDetail),
  /** DRAFT, or the timeline before NOMINATIONS_OPEN. */
  update: (id: number, body: ElectionPatch) => patch<unknown>(e(id), body).then(mapElectionDetail),
  remove: (id: number, body?: Ver) => del(e(id), body),
  /** Step-up: freezes the roll and sends the notice (`422 ELECTION_ROLL_EMPTY`). */
  announce: (id: number, body: Ver) => post<unknown>(`${e(id)}/announce`, body).then(mapElectionDetail),
  /** Step-up; spec 8.7 body `{ reason }` only (no version: the BE schema is strict). */
  cancel: (id: number, body: Omit<ReasonOnly, 'version'>) =>
    post<unknown>(`${e(id)}/cancel`, body).then(status),
  /** Turnout and states, never a choice. */
  roll: async (id: number, q: RollQuery = {}) =>
    mapElectionRoll(rollEnvelope(await apiEnvelope(`${e(id)}/roll`, { query: pick(q) }))),
  /** All nominations for the officer and editors; accepted only for residents. */
  candidates: (id: number) => api<unknown>(`${e(id)}/candidates`).then(d => listOf(d).map(mapCandidate)),
  /** After RESULTS_DECLARED; the officer after the count. */
  results: (id: number) => api<unknown>(`${e(id)}/results`).then(mapElectionResults),
  /** Paper nomination for a member (`formFileId` mandatory); sends an Idempotency-Key. */
  fileNomination: (id: number, body: PaperNominationInput) =>
    post<unknown>(`${e(id)}/nominations`, body, true).then(mapCandidate),
  /**
   * Paper-nomination people picker (22.4 `GET /elections/:id/sponsors`, `governance.elections.edit`): people behind
   * ELIGIBLE roll rows, never the officer. Overlaps 22.1 `GET /governance/people?purpose=ELECTION_SPONSOR`
   * (`governancePeopleService`); the integrator keeps one, so the screens call only this function.
   */
  sponsors: async (id: number, q: { q?: string; limit?: number } = {}) =>
    listOf(await api<unknown>(`${e(id)}/sponsors`, { query: pick(q) })).map(mapElectionSponsor),
};

export const officerService = {
  /** Until polling opens (`409 ELECTION_ROLL_LOCKED` after). */
  refreshRoll: (id: number) => post<unknown>(`${o(id)}/roll/refresh`, {}).then(mapRollRefresh),
  /** Adds a flat to the roll (README D23: no vote id yet). */
  addToRoll: (id: number, body: RollAddInput) =>
    post<unknown>(`${o(id)}/roll`, body).then(mapElectionRollRow),
  /** REMOVE or RESTORE a roll row. */
  editRoll: (id: number, voteId: number, body: RollEditInput) =>
    post<unknown>(`${o(id)}/roll/${voteId}`, body).then(mapElectionRollRow),
  /** `409 NOMINATION_CONSENT_PENDING`, `422 NOMINATION_NOT_ELIGIBLE`. */
  scrutinise: (id: number, candidateId: number, body: ScrutinyInput) =>
    post<unknown>(`${o(id)}/scrutinise/${candidateId}`, body).then(mapCandidate),
  verifyProxy: (id: number, voteId: number, body: ProxyDecisionInput) =>
    post<unknown>(`${o(id)}/proxy/${voteId}/verify`, body).then(mapElectionRollRow),
  /** After polling closes (`409 ELECTION_COUNT_NOT_READY`): ranked tally per category and ties. */
  count: (id: number) => post<unknown>(`${o(id)}/count`, {}).then(mapElectionCount),
  /** Draw of lots with a witness (BR-22-66). */
  tieBreak: (id: number, body: TieBreakInput) =>
    post<unknown>(`${o(id)}/tie-break`, body).then(mapElectionCount),
  /** Step-up; `409 ELECTION_TIE_PENDING`, `422 ELECTION_NO_WINNERS`; hands the winners to module 10. */
  /** Empty body (spec 8.7; the BE schema is strict, a `version` is refused). */
  declare: (id: number) => post<unknown>(`${o(id)}/declare`, {}).then(mapDeclare),
};
