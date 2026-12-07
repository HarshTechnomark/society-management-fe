/**
 * Module 22 shared screen helpers: plan keys and permissions (spec 2), labels and chip tones for every state machine
 * of section 6, the BR-22 arithmetic the screens preview (quorum BR-22-17, majority BR-22-27 / 28, pass rule
 * BR-22-49, participation BR-22-48, notice days BR-22-2, election timeline BR-22-56), and readable error texts
 * (section 12). The server decides every one of them; the previews only explain.
 */
import type { Tone } from '@/components/ui/Chip';
import { ApiError } from '@/lib/apiClient';
import type {
  ActionStatus,
  AgendaOutcome,
  Attendance,
  AttendanceMode,
  AttendeeCapacity,
  CandidateStatus,
  CastingVote,
  Consent,
  ElectionStatus,
  ElectionTimeline,
  IneligibleReason,
  LinkedEntityType,
  MeetingMode,
  MeetingStatus,
  MeetingType,
  MinutesStatus,
  PassRule,
  PollAudience,
  PollOutcome,
  PollStatus,
  ProxyStatus,
  QuorumRule,
  ResolutionKind,
  ResolutionStatus,
  ResultVisibility,
  RollState,
  Rsvp,
  SeatCategory,
} from '@/types/governance';

export { GOVERNANCE_FEATURE, GOVERNANCE_PERMS, ROUTE_ID, routeId } from './keys';

// ---------------------------------------------------------------- labels

const words = (k: string) => {
  const s = k.replace(/_/g, ' ').toLowerCase();
  return s.charAt(0).toUpperCase() + s.slice(1);
};
export const labelOf = words;

export const MEETING_TYPE_LABEL: Record<MeetingType, string> = {
  COMMITTEE: 'Committee meeting',
  SUB_COMMITTEE: 'Sub-committee meeting',
  AGM: 'Annual general meeting',
  SGM: 'Special general meeting',
};
export const MEETING_TYPE_SHORT: Record<MeetingType, string> = {
  COMMITTEE: 'Committee',
  SUB_COMMITTEE: 'Sub-committee',
  AGM: 'AGM',
  SGM: 'SGM',
};
export const MEETING_MODE_LABEL: Record<MeetingMode, string> = {
  IN_PERSON: 'In person',
  ONLINE: 'Online',
  HYBRID: 'Hybrid',
};
export const CAPACITY_LABEL: Record<AttendeeCapacity, string> = {
  COMMITTEE: 'Committee',
  OWNER: 'Owner',
  CO_OWNER: 'Co-owner',
  TENANT: 'Tenant',
  INVITEE: 'Invitee',
  AUDITOR: 'Auditor',
};
export const ATTENDANCE_MODE_LABEL: Record<AttendanceMode, string> = {
  IN_PERSON: 'In person',
  ONLINE: 'Online',
  PROXY: 'By proxy',
};
export const RESOLUTION_KIND_LABEL: Record<ResolutionKind, string> = {
  ORDINARY: 'Ordinary',
  SPECIAL: 'Special',
};
export const LINKED_ENTITY_LABEL: Record<LinkedEntityType, string> = {
  EXPENSE: 'Expense',
  PURCHASE_ORDER: 'Purchase order',
  COLLECTION: 'Collection',
  APPROVAL_REQUEST: 'Approval request',
  BILLING_RULE: 'Billing rule',
  OTHER: 'Other',
};
export const AUDIENCE_LABEL: Record<PollAudience, string> = {
  OWNERS: 'Owners',
  RESIDENTS: 'Owners and tenants',
  COMMITTEE: 'Committee',
};
export const VISIBILITY_LABEL: Record<ResultVisibility, string> = {
  LIVE: 'Live while open',
  AFTER_CLOSE: 'After the poll closes',
  ADMIN_ONLY: 'Admins only until published',
};
export const PASS_RULE_LABEL: Record<PassRule, string> = {
  NONE: 'No pass rule',
  SIMPLE_MAJORITY: 'Simple majority',
  TWO_THIRDS: 'Two-thirds',
  THREE_QUARTERS: 'Three-quarters',
};
/** Residents see the reason, never an amount (BR-22-46). */
export const INELIGIBLE_REASON_LABEL: Record<IneligibleReason, string> = {
  DUES: 'Not eligible: outstanding dues',
  NO_LOGIN: 'Not eligible: no app login for the flat',
  OWNERSHIP_ENDED: 'Not eligible: ownership ended',
  OFFICER_REMOVED: 'Removed by the returning officer',
};
/** BR-22-59 candidate rule codes (22.4 `CANDIDATE_INELIGIBLE_REASONS`, `NOMINATION_NOT_ELIGIBLE` `errors[0].reasons`). */
export const CANDIDATE_REASON_TEXT: Record<string, string> = {
  NOT_OWNER: 'the candidate is not an owner of the flat',
  DUES: 'the flat has outstanding dues',
  MIN_TENURE: 'the candidate has not held the flat long enough',
  FLAT_ALREADY_REPRESENTED: 'the flat already has a candidate',
  NOT_RESIDING: 'the candidate does not live in the flat',
  NO_LOGIN: 'the candidate has no app login',
  IS_RETURNING_OFFICER: 'the returning officer cannot stand',
};
export const candidateReasonText = (codes: unknown[]): string =>
  codes.map(c => CANDIDATE_REASON_TEXT[String(c)] ?? String(c).toLowerCase().replace(/_/g, ' ')).join(', ');
export const ELECTION_STAGE_LABEL: Record<keyof ElectionTimeline, string> = {
  nominationsOpenAt: 'Nominations open',
  nominationsCloseAt: 'Nominations close',
  scrutinyEndsAt: 'Scrutiny ends',
  withdrawalDeadlineAt: 'Last day to withdraw',
  pollingOpensAt: 'Polling opens',
  pollingClosesAt: 'Polling closes',
};
export const TIMELINE_KEYS = Object.keys(ELECTION_STAGE_LABEL) as (keyof ElectionTimeline)[];

// ---------------------------------------------------------------- chips for the state machines (section 6)

type ChipMap<K extends string> = Record<K, [string, Tone]>;

/** 6.1 */
export const MEETING_STATUS_CHIP: ChipMap<MeetingStatus> = {
  DRAFT: ['Draft', 'neutral'],
  PUBLISHED: ['Notice issued', 'info'],
  IN_PROGRESS: ['In progress', 'gold'],
  CLOSED: ['Closed', 'ok'],
  ADJOURNED: ['Adjourned', 'warn'],
  CANCELLED: ['Cancelled', 'bad'],
};
/** 6.2 */
export const MINUTES_STATUS_CHIP: ChipMap<MinutesStatus> = {
  NOT_STARTED: ['Not started', 'neutral'],
  DRAFT: ['Draft', 'neutral'],
  IN_APPROVAL: ['Awaiting approval', 'warn'],
  APPROVED: ['Approved', 'ok'],
};
/** 6.3 */
export const PROXY_STATUS_CHIP: ChipMap<ProxyStatus> = {
  NONE: ['No proxy', 'neutral'],
  PENDING_VERIFICATION: ['Proxy to verify', 'warn'],
  VERIFIED: ['Proxy verified', 'ok'],
  REJECTED: ['Proxy rejected', 'bad'],
  VOID: ['Proxy void', 'neutral'],
};
/** 6.4 */
export const ACTION_STATUS_CHIP: ChipMap<ActionStatus> = {
  OPEN: ['Open', 'info'],
  IN_PROGRESS: ['In progress', 'gold'],
  DONE: ['Done', 'ok'],
  CANCELLED: ['Cancelled', 'neutral'],
};
export const RSVP_CHIP: ChipMap<Rsvp> = {
  PENDING: ['No reply', 'neutral'],
  YES: ['Attending', 'ok'],
  NO: ['Not attending', 'bad'],
  MAYBE: ['Maybe', 'warn'],
};
export const ATTENDANCE_CHIP: ChipMap<Attendance> = {
  NOT_MARKED: ['Not marked', 'neutral'],
  PRESENT: ['Present', 'ok'],
  ABSENT: ['Absent', 'bad'],
  APOLOGY: ['Apology', 'warn'],
};
export const AGENDA_OUTCOME_CHIP: ChipMap<AgendaOutcome> = {
  PENDING: ['Pending', 'neutral'],
  DISCUSSED: ['Discussed', 'info'],
  RESOLVED: ['Resolved', 'ok'],
  DEFERRED: ['Deferred', 'warn'],
  NOT_TAKEN: ['Not taken up', 'neutral'],
};
export const RESOLUTION_STATUS_CHIP: ChipMap<ResolutionStatus> = {
  PASSED: ['Passed', 'ok'],
  FAILED: ['Failed', 'bad'],
  WITHDRAWN: ['Withdrawn', 'neutral'],
};
/** 6.5 */
export const POLL_STATUS_CHIP: ChipMap<PollStatus> = {
  DRAFT: ['Draft', 'neutral'],
  SCHEDULED: ['Scheduled', 'info'],
  OPEN: ['Open', 'gold'],
  CLOSED: ['Closed', 'ok'],
  CLOSED_INVALID: ['Turnout too low', 'warn'],
  CANCELLED: ['Cancelled', 'bad'],
};
export const POLL_OUTCOME_CHIP: ChipMap<PollOutcome> = {
  PASSED: ['Passed', 'ok'],
  FAILED: ['Not passed', 'bad'],
  NO_RULE: ['Result', 'neutral'],
};
export const ROLL_STATE_CHIP: ChipMap<RollState> = {
  ELIGIBLE: ['Eligible', 'info'],
  INELIGIBLE: ['Not eligible', 'warn'],
  VOTED: ['Voted', 'ok'],
  REMOVED: ['Removed', 'neutral'],
};
/** 6.6 */
export const ELECTION_STATUS_CHIP: ChipMap<ElectionStatus> = {
  DRAFT: ['Draft', 'neutral'],
  ANNOUNCED: ['Announced', 'info'],
  NOMINATIONS_OPEN: ['Nominations open', 'gold'],
  SCRUTINY: ['Scrutiny', 'info'],
  WITHDRAWAL: ['Withdrawal period', 'info'],
  POLLING: ['Polling', 'gold'],
  COUNTING: ['Counting', 'warn'],
  RESULTS_DECLARED: ['Results declared', 'ok'],
  CANCELLED: ['Cancelled', 'bad'],
};
/** 6.6 in order (the election timeline strip). */
export const ELECTION_FLOW: ElectionStatus[] = [
  'DRAFT',
  'ANNOUNCED',
  'NOMINATIONS_OPEN',
  'SCRUTINY',
  'WITHDRAWAL',
  'POLLING',
  'COUNTING',
  'RESULTS_DECLARED',
];
/** 6.7 */
export const CANDIDATE_STATUS_CHIP: ChipMap<CandidateStatus> = {
  SUBMITTED: ['Submitted', 'info'],
  ACCEPTED: ['Accepted', 'ok'],
  REJECTED: ['Rejected', 'bad'],
  WITHDRAWN: ['Withdrawn', 'neutral'],
  ELECTED: ['Elected', 'ok'],
  NOT_ELECTED: ['Not elected', 'neutral'],
};
export const CONSENT_CHIP: ChipMap<Consent> = {
  PENDING: ['Consent pending', 'warn'],
  CONSENTED: ['Consented', 'ok'],
  DECLINED: ['Declined', 'bad'],
};

// ---------------------------------------------------------------- BR-22 previews

/** BR-22-2: earliest valid meeting date = publish date (society-local) + N + 1 days (clear days). */
export function earliestMeetingDate(publishDate: string, noticeDays: number): string {
  const d = new Date(`${publishDate}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + noticeDays + 1);
  return d.toISOString().slice(0, 10);
}
/** `errors[0].earliestDate` of `422 NOTICE_PERIOD_TOO_SHORT`. */
export function earliestDateOf(e: unknown): string | null {
  if (!(e instanceof ApiError) || e.code !== 'NOTICE_PERIOD_TOO_SHORT') return null;
  const first = (e.errors?.[0] ?? {}) as unknown as Record<string, unknown>;
  return typeof first.earliestDate === 'string' ? first.earliestDate : null;
}

/** BR-22-17: required quorum from the rule and the voting base; capped at base, at least 1. */
export function quorumRequired(rule: QuorumRule, base: number): number {
  const fraction = Math.ceil((base * (rule.fractionBp ?? 0)) / 10000);
  const fixed = rule.fixed ?? 0;
  const raw =
    rule.rule === 'MAJORITY'
      ? Math.floor(base / 2) + 1
      : rule.rule === 'FRACTION'
        ? fraction
        : rule.rule === 'FIXED'
          ? fixed
          : rule.rule === 'LOWER_OF'
            ? Math.min(fraction, fixed)
            : rule.rule === 'HIGHER_OF'
              ? Math.max(fraction, fixed)
              : 1;
  return Math.max(1, Math.min(raw, base));
}

/**
 * BR-22-27 / 28: the decision a resolution's counts give. Abstentions never count; a casting vote breaks an
 * ordinary tie only. `specialMajority` is the `governance.specialMajority` setting.
 */
export function resolutionOutcome(
  kind: ResolutionKind,
  votes: { for: number; against: number },
  specialMajority: 'TWO_THIRDS' | 'THREE_QUARTERS' = 'TWO_THIRDS',
  castingVote: CastingVote | null = null,
): 'PASSED' | 'FAILED' {
  let f = votes.for;
  let a = votes.against;
  if (castingVote && kind === 'ORDINARY' && f === a) {
    if (castingVote === 'FOR') f += 1;
    else a += 1;
  }
  const cast = f + a;
  if (kind === 'ORDINARY') return f > a ? 'PASSED' : 'FAILED';
  if (cast < 1) return 'FAILED';
  const ok = specialMajority === 'THREE_QUARTERS' ? f * 4 >= 3 * cast : f * 3 >= 2 * cast;
  return ok ? 'PASSED' : 'FAILED';
}

/** BR-22-49: pass rule on `pass` votes out of `cast` (abstain excluded). */
export function passRuleMet(rule: PassRule, pass: number, cast: number): boolean | null {
  if (rule === 'NONE') return null;
  if (cast <= 0) return false;
  if (rule === 'SIMPLE_MAJORITY') return pass * 2 > cast;
  if (rule === 'TWO_THIRDS') return pass * 3 >= 2 * cast;
  return pass * 4 >= 3 * cast;
}
/** BR-22-48: turnout below the minimum makes the poll CLOSED_INVALID. */
export const participationMet = (bp: number | null, ballots: number, eligible: number) =>
  bp == null || ballots * 10000 >= bp * eligible;
/** 5000 → "50 %", 3333 → "33.33 %". */
export const bpLabel = (bp: number | null | undefined) =>
  bp == null ? '-' : `${Number((bp / 100).toFixed(2))} %`;
/** Turnout "41 of 72 (56.9 %)". */
export function turnoutLabel(voted: number, eligible: number): string {
  const pct = eligible > 0 ? ` (${Number(((voted * 100) / eligible).toFixed(1))} %)` : '';
  return `${voted} of ${eligible}${pct}`;
}

/** BR-22-56 client check of the election timeline: the first broken gap, or null. Hours from the setting. */
export function timelineProblem(
  t: Partial<ElectionTimeline>,
  minStageHours = 24,
): { field: keyof ElectionTimeline; message: string } | null {
  for (let i = 0; i < TIMELINE_KEYS.length; i++) {
    const key = TIMELINE_KEYS[i];
    if (!t[key]) return { field: key, message: `${ELECTION_STAGE_LABEL[key]} is required.` };
    if (i === 0) continue;
    const prev = TIMELINE_KEYS[i - 1];
    const gapHours = (Date.parse(t[key]!) - Date.parse(t[prev]!)) / 3_600_000;
    const need = key === 'pollingClosesAt' ? 6 : minStageHours;
    if (!(gapHours >= need))
      return {
        field: key,
        message: `${ELECTION_STAGE_LABEL[key]} must be at least ${need} hours after ${ELECTION_STAGE_LABEL[prev].toLowerCase()}.`,
      };
  }
  return null;
}
/** BR-22-56 / 57: seats add up, first key GENERAL, keys `^[A-Z][A-Z0-9_]{1,19}$`. */
export function seatsProblem(totalSeats: number, cats: SeatCategory[]): string | null {
  if (totalSeats < 3 || totalSeats > 25) return 'The committee must have 3 to 25 seats.';
  if (cats.length < 1 || cats.length > 6) return 'Use 1 to 6 seat categories.';
  if (cats[0]?.key !== 'GENERAL') return 'The first category must be GENERAL.';
  if (cats.some(c => !/^[A-Z][A-Z0-9_]{1,19}$/.test(c.key)))
    return 'Category keys use capital letters, digits and _.';
  if (new Set(cats.map(c => c.key)).size !== cats.length) return 'Category keys must be different.';
  if (cats.some(c => c.seats < 1)) return 'Each category needs at least one seat.';
  const sum = cats.reduce((s, c) => s + c.seats, 0);
  return sum === totalSeats ? null : `The categories add up to ${sum} seats, not ${totalSeats}.`;
}
/** The current stage deadline of an election (resident "next deadline"). */
export function nextDeadline(status: ElectionStatus, t: ElectionTimeline): string | null {
  const at: Partial<Record<ElectionStatus, keyof ElectionTimeline>> = {
    ANNOUNCED: 'nominationsOpenAt',
    NOMINATIONS_OPEN: 'nominationsCloseAt',
    SCRUTINY: 'scrutinyEndsAt',
    WITHDRAWAL: 'pollingOpensAt',
    POLLING: 'pollingClosesAt',
  };
  const k = at[status];
  return k ? t[k] : null;
}

/** Proxy actions show only when the plan key is on and the record allows proxies (BR-22-21, BR-22-72). */
export const proxyPending = (s: ProxyStatus) => s === 'PENDING_VERIFICATION';

// ---------------------------------------------------------------- errors (section 12)

export const GOVERNANCE_ERROR_TEXT: Record<string, string> = {
  REAUTH_REQUIRED: 'Confirm it is you to continue.',
  POLL_NOT_ELIGIBLE: 'You are not on the voter list of this poll.',
  POLL_RESULTS_HIDDEN: 'Results are not available yet.',
  ELECTION_RESULTS_HIDDEN: 'The results are not available until the officer counts and declares them.',
  ELECTION_NOT_ELIGIBLE: 'You are not on the voter list of this election.',
  NOT_RETURNING_OFFICER: 'Only the returning officer can do this.',
  NOMINATION_NOT_SPONSOR: 'You are not named as proposer or seconder of this nomination.',
  MEETING_NOT_FOUND: 'This meeting was not found.',
  RESOLUTION_NOT_FOUND: 'This resolution was not found.',
  POLL_NOT_FOUND: 'This poll was not found.',
  ELECTION_NOT_FOUND: 'This election was not found.',
  CANDIDATE_NOT_FOUND: 'This nomination was not found.',
  NOT_FOUND: 'This item was not found.',
  STALE_VERSION: 'Someone else changed this just now. Reload and try again.',
  INVALID_STATE: 'This action is not allowed in the current status.',
  MAKER_CHECKER_VIOLATION: 'Someone other than the person who submitted must approve.',
  IDEMPOTENCY_KEY_REUSED: 'This request was already sent. Reload to see the result.',
  MINUTES_LOCKED: 'The minutes are approved, so this can no longer change.',
  RESOLUTION_LOCKED: 'This resolution is locked because the minutes are approved.',
  POLL_ALREADY_VOTED: 'A vote has already been cast for you or your flat.',
  POLL_VOTE_CHANGE_NOT_ALLOWED: 'This poll does not allow changing a vote.',
  POLL_NOT_OPEN: 'This poll is not open for voting.',
  POLL_ALREADY_ATTACHED: 'This agenda item already has a poll.',
  ELECTION_ALREADY_ACTIVE: 'Another election is still running.',
  ELECTION_ALREADY_VOTED: 'A ballot has already been cast for you or your flat.',
  ELECTION_NOT_POLLING: 'Polling is not open.',
  ELECTION_ROLL_LOCKED: 'The voter list is locked because polling has opened.',
  ELECTION_SCRUTINY_PENDING: 'Some nominations still wait for scrutiny.',
  ELECTION_COUNT_NOT_READY: 'The count cannot start yet. Try again in a minute.',
  ELECTION_TIE_PENDING: 'A tie for the last seat needs a draw of lots first.',
  NOMINATION_CONSENT_PENDING: 'The proposer and seconder must both consent first.',
  NOTICE_PERIOD_TOO_SHORT: 'The meeting date is inside the required notice period.',
  SHORT_NOTICE_NOT_ALLOWED: 'Short notice is not allowed for this meeting.',
  MEETING_AGENDA_EMPTY: 'Add at least one agenda item before issuing the notice.',
  MEETING_VENUE_REQUIRED: 'Add a venue for an in-person or hybrid meeting.',
  MEETING_LINK_REQUIRED: 'Add an https:// link for an online or hybrid meeting.',
  MEETING_NO_INVITEES: 'This meeting has no invitees.',
  MEETING_TOO_EARLY: 'A meeting can start at most 30 minutes before its time.',
  QUORUM_NOT_REACHED: 'Quorum is not present, so a resolution cannot be recorded.',
  // QUORUM_WAIT_NOT_ELAPSED: the server text says from when adjourning is allowed (browser test bug 15)
  AGENDA_ITEMS_PENDING: 'Some agenda items still need an outcome or a resolution.',
  AGENDA_LIMIT_REACHED: 'A meeting can have at most 60 agenda items.',
  QR_TOKEN_INVALID: 'This QR code has expired. Scan the code on the screen again.',
  RESOLUTION_VOTES_INVALID: 'The vote counts do not fit the members present.',
  RESOLUTION_POLL_NOT_CLOSED: 'The poll on this item is not closed yet.',
  MINUTES_EMPTY: 'Write the minutes before sending them for approval.',
  ERRATA_LIMIT_REACHED: 'These minutes already have 50 errata.',
  ACTION_OWNER_INVALID: 'The owner must be an active member.',
  ACTION_DUE_PAST: 'The due date cannot be in the past.',
  PROXY_NOT_ALLOWED: 'Proxies are not allowed here.',
  PROXY_HOLDER_INVALID: 'This person cannot hold your proxy.',
  PROXY_SELF: 'You cannot be your own proxy.',
  PROXY_DEADLINE_PASSED: 'The deadline for proxies has passed.',
  PROXY_LIMIT_REACHED: 'This person already holds the most proxies allowed.',
  POLL_OPTIONS_INVALID:
    'Check the options: 2 to 20, different labels, one abstain and one pass option at most.',
  POLL_SETTINGS_INVALID: 'These poll settings do not go together.',
  POLL_WINDOW_INVALID: 'The poll must close 1 hour to 60 days after it opens.',
  POLL_NO_ELIGIBLE_VOTERS: 'Nobody is eligible to vote in this poll.',
  ELECTION_SEATS_INVALID: 'The seats do not fit the committee size or do not add up.',
  ELECTION_TIMELINE_INVALID: 'The election dates are out of order or too close together.',
  ELECTION_CONFLICT_OF_INTEREST: 'The returning officer cannot be a candidate, proposer or seconder.',
  ELECTION_OFFICER_INVALID:
    'The returning officer must be an active member whose role can view elections (for example a committee member or the auditor).',
  ELECTION_ROLL_EMPTY: 'Nobody is on the voter list.',
  ELECTION_BALLOT_INVALID: 'Check your choices: no more candidates than seats.',
  ELECTION_NO_WINNERS: 'No candidate is elected, so results cannot be declared.',
  NOMINATION_WINDOW_CLOSED: 'Nominations are not open.',
  NOMINATION_NOT_ELIGIBLE: 'The candidate does not meet the nomination rules.',
  NOMINATION_SPONSOR_INVALID: 'The proposer or seconder is not eligible or already sponsors someone.',
  WITHDRAWAL_DEADLINE_PASSED: 'The last day to withdraw has passed.',
  FEATURE_NOT_IN_PLAN: 'This is not part of your plan.',
  SOCIETY_SUSPENDED: 'The society is suspended. Changes are paused.',
  SOCIETY_CLOSED: 'The society is closed. Changes are not possible.',
  RATE_LIMITED: 'Too many tries. Wait a while and try again.',
};

/** `dueDate` / `options.2.label` → "Due date" / "Option 3, label". */
export function fieldLabel(field: string): string {
  const parts = field.split(/[.[\]]+/).filter(Boolean);
  const last = parts.at(-1) ?? field;
  const rowAt = parts.findIndex(p => /^\d+$/.test(p));
  const w = last
    .replace(/(Paise|Bp|Ids?)$/, '')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .toLowerCase();
  const name = w.charAt(0).toUpperCase() + w.slice(1);
  if (rowAt < 0) return name;
  const list = parts[rowAt - 1] ?? 'row';
  const what = list === 'options' ? 'Option' : list === 'seatCategories' ? 'Category' : 'Row';
  return `${what} ${Number(parts[rowAt]) + 1}, ${name.toLowerCase()}`;
}
const sentence = (m: string) => (/[.!?]$/.test(m) ? m : `${m}.`);

export const governanceError = (e: unknown): string => {
  if (!(e instanceof ApiError)) return e instanceof Error ? e.message : 'Something went wrong. Try again.';
  if (e.code === 'VALIDATION_FAILED' && e.errors?.length)
    return e.errors
      .map(x => sentence(x.field ? `${fieldLabel(x.field)}: ${x.message}` : x.message))
      .join(' ');
  if (e.code === 'NOTICE_PERIOD_TOO_SHORT') {
    const d = earliestDateOf(e);
    if (d) return `${GOVERNANCE_ERROR_TEXT.NOTICE_PERIOD_TOO_SHORT} The earliest valid date is ${d}.`;
  }
  if (e.code === 'NOMINATION_NOT_ELIGIBLE' && e.errors?.[0]) {
    // 22.4: errors[0] = { field, message, code (first reason), reasons[] (BR-22-59 codes) }
    const d = e.errors[0];
    const codes = Array.isArray(d.reasons) ? d.reasons : d.code ? [d.code] : [];
    if (codes.length)
      return `${GOVERNANCE_ERROR_TEXT.NOMINATION_NOT_ELIGIBLE} ${sentence(candidateReasonText(codes).replace(/^./, c => c.toUpperCase()))}`;
    if (d.message) return `${GOVERNANCE_ERROR_TEXT.NOMINATION_NOT_ELIGIBLE} ${sentence(d.message)}`;
  }
  if (e.code === 'AGENDA_ITEMS_PENDING' && e.errors?.length) {
    // 22.2: errors[] = { field: 'agendaItemIds', message: '<title>: no resolution recorded', agendaItemId }
    const items = e.errors.map(x => x.message).filter(Boolean);
    if (items.length) return `${GOVERNANCE_ERROR_TEXT.AGENDA_ITEMS_PENDING} ${items.map(sentence).join(' ')}`;
  }
  return GOVERNANCE_ERROR_TEXT[e.code] ?? e.message;
};
/** The error as `ErrorState` shows it: readable, keeping the support reference (`requestId`, spec 11.3). */
export const plainGovernanceError = (e: unknown): unknown =>
  e instanceof ApiError
    ? new ApiError(e.status, e.code, governanceError(e), e.errors, e.requestId, e.retryAfterSeconds)
    : e;
export const isPlanError = (e: unknown) =>
  e instanceof ApiError && e.status === 402 && e.code === 'FEATURE_NOT_IN_PLAN';
export const isStale = (e: unknown) => e instanceof ApiError && e.code === 'STALE_VERSION';
export const isReauth = (e: unknown) => e instanceof ApiError && e.code === 'REAUTH_REQUIRED';
/** Field errors of a 400 or 422: `{ field: message }`. */
export function fieldErrorsOf(e: unknown): Record<string, string> {
  if (!(e instanceof ApiError) || !e.errors) return {};
  return Object.fromEntries(e.errors.filter(x => x.field).map(x => [x.field, x.message]));
}

// ---------------------------------------------------------------- uploads (purpose `GOVERNANCE_DOCUMENT`, 7.11)

/** Agenda attachments, proxy forms, paper nomination forms: PDF, JPEG or PNG, up to 10 MB. */
export const GOVERNANCE_DOC_ACCEPT = 'application/pdf,image/jpeg,image/png';
export const GOVERNANCE_DOC_MAX_BYTES = 10 * 1024 * 1024;
/** Candidate photo (`USER_PHOTO`). */
export const PHOTO_ACCEPT = 'image/jpeg,image/png,image/webp';
