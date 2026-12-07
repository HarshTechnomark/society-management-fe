/** Module 22 part B calls: polls (8.6). Results follow the visibility rule (`403 POLL_RESULTS_HIDDEN`). */
import { api, apiBlob, apiEnvelope } from '@/lib/apiClient';
import type {
  PollCloseInput,
  PollInput,
  PollListQuery,
  PollPatch,
  PollStatus,
  ProxyDecisionInput,
  ReasonOnly,
  RollQuery,
  Ver,
} from '@/types/governance';
import { del, list, patch, pick, post } from './governanceApi';
import {
  mapPoll,
  mapPollDetail,
  mapPollResults,
  mapPollRoll,
  mapPollRollRow,
  mapRollPreview,
  mapStatusResult,
  rollEnvelope,
} from './governanceMappers';

const p = (id: number) => `/polls/${id}`;
const status = mapStatusResult<PollStatus>;

export const pollsService = {
  list: (q: PollListQuery = {}) => list('/polls', q, mapPoll),
  detail: (id: number) => api<unknown>(p(id)).then(mapPollDetail),
  /** POST (Idem): a DRAFT with options and `version`. */
  create: (body: PollInput) => post<unknown>('/polls', body, true).then(mapPollDetail),
  /** DRAFT only; a FORMAL poll is fully locked after publish. */
  update: (id: number, body: PollPatch) => patch<unknown>(p(id), body).then(mapPollDetail),
  remove: (id: number, body?: Ver) => del(p(id), body),
  /** Counts only, no names. */
  rollPreview: (id: number) => post<unknown>(`${p(id)}/roll-preview`, {}).then(mapRollPreview),
  /** SCHEDULED, or OPEN with the roll frozen when `opensAt <= now`. */
  publish: (id: number, body: Ver) => post<unknown>(`${p(id)}/publish`, body).then(mapPollDetail),
  /** Early close; FORMAL: step-up, reason, only when every roll row has voted (BR-22-51). */
  close: (id: number, body: PollCloseInput) => post<unknown>(`${p(id)}/close`, body).then(mapPollDetail),
  cancel: (id: number, body: ReasonOnly) => post<unknown>(`${p(id)}/cancel`, body).then(status),
  /** Roll and turnout, never a choice. */
  roll: async (id: number, q: RollQuery = {}) =>
    mapPollRoll(rollEnvelope(await apiEnvelope(`${p(id)}/roll`, { query: pick(q) }))),
  results: (id: number) => api<unknown>(`${p(id)}/results`).then(mapPollResults),
  /** ADMIN_ONLY after close. */
  publishResults: (id: number) => post<unknown>(`${p(id)}/results/publish`, {}).then(mapPollResults),
  /** Step-up; NAMED polls only (`409 INVALID_STATE` otherwise). CSV blob. */
  exportCsv: (id: number) => apiBlob(`${p(id)}/export`),
  verifyProxy: (id: number, voteId: number, body: ProxyDecisionInput) =>
    post<unknown>(`${p(id)}/roll/${voteId}/proxy/verify`, body).then(mapPollRollRow),
};
