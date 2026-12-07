/**
 * Module 22 plan keys (spec 2.2, all Premium) and permission groups (2.1), kept free of client code so server route
 * pages can import them. `format.ts` re-exports everything here.
 */
import { PERMISSIONS } from '@/constants/permissions';

// ---------------------------------------------------------------- plan keys (spec 2.2)

export const GOVERNANCE_FEATURE = {
  /** Meetings pages, `/me/meetings`: base key of the Meetings area. */
  meetingScheduler: 'governance.meeting_scheduler',
  /** Publish (notice period check and notice dispatch). */
  noticePeriodEngine: 'governance.notice_period_engine',
  agendaBuilder: 'governance.agenda_builder',
  /** Venue QR, QR check-in, online join (manual marking needs only the scheduler). */
  qrAttendance: 'governance.qr_and_online_attendance',
  quorumMeter: 'governance.live_quorum_meter',
  minutes: 'governance.minutes_drafting',
  actionItems: 'governance.action_items_tracker',
  resolutions: 'governance.resolutions_register',
  /** Polls pages, `/me/polls`. */
  polls: 'governance.polls_engine',
  /** `duesCleared` rules and non-default voter / candidate rules. */
  eligibilityRules: 'governance.eligibility_rules',
  /** `pollKind = 'FORMAL'`. */
  formalVoting: 'governance.sealed_formal_voting',
  /** Elections pages, `/me/elections`. */
  elections: 'governance.society_elections',
  /** Every proxy route and `proxy*` field. */
  proxyVoting: 'governance.proxy_voting',
  /** Poll on an AGM agenda item; `voteSource = 'POLL'` on a resolution. */
  agmEVoting: 'governance.agm_e_voting_per_flat',
  /** `GET /me/governance/home`. */
  timeline: 'governance.governance_timeline',
} as const;

// ---------------------------------------------------------------- permissions (spec 2.1)

const G = PERMISSIONS.governance;
const RP = PERMISSIONS.resident.polls;
export const GOVERNANCE_PERMS = {
  meetingsView: G.meetings.view,
  meetingsCreate: G.meetings.create,
  meetingsEdit: G.meetings.edit,
  meetingsApprove: G.meetings.approve,
  pollsView: G.polls.view,
  pollsCreate: G.polls.create,
  pollsEdit: G.polls.edit,
  pollsApprove: G.polls.approve,
  electionsView: G.elections.view,
  electionsCreate: G.elections.create,
  electionsEdit: G.elections.edit,
  electionsApprove: G.elections.approve,
  /** Resident: see meetings, polls, elections; cast a vote when on the roll (the roll decides, BR-22-58). */
  residentView: RP.view,
  /** Resident: RSVP, proxy, QR check-in, join, nominate, consent. */
  residentAct: RP.create,
} as const;

/** Route ids are positive integers; anything else is a 404 without a call. */
export const ROUTE_ID = /^[1-9]\d{0,19}$/;
export const routeId = (raw: string): number | null => {
  const id = Number(raw);
  return ROUTE_ID.test(raw) && Number.isSafeInteger(id) ? id : null;
};
