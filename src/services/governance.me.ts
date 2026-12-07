/**
 * Module 22 part D calls for the resident app (`/me/*`). Ballot routes send no `Idempotency-Key` (BR-22-76) and their
 * answers never echo the choice (BR-22-74).
 */
import { api } from '@/lib/apiClient';
import type {
  ActionItemListQuery,
  BallotInput,
  ConsentInput,
  NominationInput,
  PeoplePurpose,
  ProxyInput,
  RsvpInput,
  VoteInput,
} from '@/types/governance';
import { del, list, pick, post, put } from './governanceApi';
import {
  listOf,
  mapActionItem,
  mapCandidate,
  mapCast,
  mapCheckIn,
  mapGovernanceHome,
  mapJoin,
  mapMyElection,
  mapMyElectionDetail,
  mapMyMeeting,
  mapMyMeetingDetail,
  mapMyPoll,
  mapMyPollDetail,
  mapRsvp,
  mapPersonPick,
  mapProxy,
} from './governanceMappers';

type Paging = { page?: number; limit?: number };
const mm = (id: number) => `/me/meetings/${id}`;
const mp = (id: number) => `/me/polls/${id}`;
const me = (id: number) => `/me/elections/${id}`;
const proxy = (d: unknown) => mapProxy(d);

export const meMeetingsService = {
  /** Published meetings the caller is invited to. */
  list: (q: Paging & { status?: string } = {}) => list('/me/meetings', q, mapMyMeeting),
  detail: (id: number) => api<unknown>(mm(id)).then(mapMyMeetingDetail),
  rsvp: (id: number, body: RsvpInput) => put<unknown>(`${mm(id)}/rsvp`, body).then(mapRsvp),
  /** Venue QR token (`422 QR_TOKEN_INVALID`); idempotent (BR-22-15). */
  checkIn: (id: number, token: string) =>
    post<unknown>(`${mm(id)}/check-in`, { token }, true).then(mapCheckIn),
  /** ONLINE or HYBRID: returns the link and marks attendance. */
  join: (id: number) => post<unknown>(`${mm(id)}/join`, {}).then(mapJoin),
  appointProxy: (id: number, body: ProxyInput) => post<unknown>(`${mm(id)}/proxy`, body, true).then(proxy),
  withdrawProxy: (id: number) => del(`${mm(id)}/proxy`),
};

export const mePollsService = {
  /** SCHEDULED, OPEN and recent CLOSED polls the caller is on the roll of, with `hasVoted`. */
  list: (q: Paging & { status?: string } = {}) => list('/me/polls', q, mapMyPoll),
  detail: (id: number) => api<unknown>(mp(id)).then(mapMyPollDetail),
  /** No Idempotency-Key; `{ cast: true, castAt }` only. */
  vote: (id: number, body: VoteInput) => post<unknown>(`${mp(id)}/votes`, body).then(mapCast),
  appointProxy: (id: number, body: ProxyInput) => post<unknown>(`${mp(id)}/proxy`, body, true).then(proxy),
  withdrawProxy: (id: number) => del(`${mp(id)}/proxy`),
};

export const meElectionsService = {
  list: (q: Paging = {}) => list('/me/elections', q, mapMyElection),
  detail: (id: number) => api<unknown>(me(id)).then(mapMyElectionDetail),
  /** NOMINATIONS_OPEN only (`422 NOMINATION_WINDOW_CLOSED`). */
  nominate: (id: number, body: NominationInput) =>
    post<unknown>(`${me(id)}/nominations`, body, true).then(mapCandidate),
  /** By the named proposer or seconder (`403 NOMINATION_NOT_SPONSOR`). */
  consent: (id: number, candidateId: number, body: ConsentInput) =>
    post<unknown>(`${me(id)}/nominations/${candidateId}/consent`, body).then(mapCandidate),
  /** Until `withdrawalDeadlineAt`. */
  withdraw: (id: number, candidateId: number) =>
    post<unknown>(`${me(id)}/nominations/${candidateId}/withdraw`, {}).then(mapCandidate),
  /** No Idempotency-Key; an empty ballot is a blank vote (BR-22-64). */
  vote: (id: number, body: BallotInput) => post<unknown>(`${me(id)}/votes`, body).then(mapCast),
  appointProxy: (id: number, body: ProxyInput) => post<unknown>(`${me(id)}/proxy`, body, true).then(proxy),
  withdrawProxy: (id: number) => del(`${me(id)}/proxy`),
};

export const meGovernanceService = {
  /** 8.8: each block fails on its own. */
  home: () => api<unknown>('/me/governance/home').then(mapGovernanceHome),
  /** People the caller may name as proxy holder or sponsor (never the caller; `404` when the ref is hidden). */
  people: async (q: { purpose: PeoplePurpose; refId: number; q?: string; limit?: number }) =>
    listOf(await api<unknown>('/me/governance/people', { query: pick(q) })).map(mapPersonPick),
  actionItems: (q: Pick<ActionItemListQuery, 'status' | 'page' | 'limit'> = {}) =>
    list('/me/action-items', q, x => mapActionItem(x)),
};
