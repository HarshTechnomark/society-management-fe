/**
 * Module 22 (Meetings, polls and elections) shapes: every enum of spec 22 section 7 as a `const` array and every
 * request and response shape of section 8. Times are ISO 8601 UTC strings, dates `YYYY-MM-DD` in society time,
 * money in paise, basis points as integers (`minParticipationBp` 5000 = 50 %).
 *
 * Secrecy (BR-22-74): no shape here carries a voter next to a choice, except `PollRollRow.choiceOptionIds` of a NAMED
 * poll (BR-22-80) and the caller's own `myChoiceOptionIds` on a named poll.
 */

// ---------------------------------------------------------------- enums (section 7)

export const MEETING_TYPES = ['COMMITTEE', 'SUB_COMMITTEE', 'AGM', 'SGM'] as const;
export type MeetingType = (typeof MEETING_TYPES)[number];
export const MEETING_MODES = ['IN_PERSON', 'ONLINE', 'HYBRID'] as const;
export type MeetingMode = (typeof MEETING_MODES)[number];
export const MEETING_STATUSES = [
  'DRAFT',
  'PUBLISHED',
  'IN_PROGRESS',
  'CLOSED',
  'ADJOURNED',
  'CANCELLED',
] as const;
export type MeetingStatus = (typeof MEETING_STATUSES)[number];
export const INVITEE_SCOPES = ['COMMITTEE', 'ALL_MEMBERS', 'CUSTOM'] as const;
export type InviteeScope = (typeof INVITEE_SCOPES)[number];
export const COUNT_BASES = ['MEMBER', 'UNIT'] as const;
export type CountBasis = (typeof COUNT_BASES)[number];
export const AGENDA_TEMPLATES = ['NONE', 'AGM_STANDARD'] as const;
export type AgendaTemplate = (typeof AGENDA_TEMPLATES)[number];
export const MINUTES_STATUSES = ['NOT_STARTED', 'DRAFT', 'IN_APPROVAL', 'APPROVED'] as const;
export type MinutesStatus = (typeof MINUTES_STATUSES)[number];

export const ATTENDEE_CAPACITIES = [
  'COMMITTEE',
  'OWNER',
  'CO_OWNER',
  'TENANT',
  'INVITEE',
  'AUDITOR',
] as const;
export type AttendeeCapacity = (typeof ATTENDEE_CAPACITIES)[number];
export const RSVPS = ['PENDING', 'YES', 'NO', 'MAYBE'] as const;
export type Rsvp = (typeof RSVPS)[number];
export const ATTENDANCES = ['NOT_MARKED', 'PRESENT', 'ABSENT', 'APOLOGY'] as const;
export type Attendance = (typeof ATTENDANCES)[number];
export const ATTENDANCE_MODES = ['IN_PERSON', 'ONLINE', 'PROXY'] as const;
export type AttendanceMode = (typeof ATTENDANCE_MODES)[number];
export const ATTENDANCE_SOURCES = ['MANUAL', 'QR', 'ONLINE_JOIN'] as const;
export type AttendanceSource = (typeof ATTENDANCE_SOURCES)[number];
/** 6.3, the same on attendees, poll roll and election roll. */
export const PROXY_STATUSES = ['NONE', 'PENDING_VERIFICATION', 'VERIFIED', 'REJECTED', 'VOID'] as const;
export type ProxyStatus = (typeof PROXY_STATUSES)[number];

export const AGENDA_KINDS = ['AGENDA', 'ACTION'] as const;
export type AgendaKind = (typeof AGENDA_KINDS)[number];
export const AGENDA_OUTCOMES = ['PENDING', 'DISCUSSED', 'RESOLVED', 'DEFERRED', 'NOT_TAKEN'] as const;
export type AgendaOutcome = (typeof AGENDA_OUTCOMES)[number];
export const RESOLUTION_KINDS = ['ORDINARY', 'SPECIAL'] as const;
export type ResolutionKind = (typeof RESOLUTION_KINDS)[number];
/** 6.4 */
export const ACTION_STATUSES = ['OPEN', 'IN_PROGRESS', 'DONE', 'CANCELLED'] as const;
export type ActionStatus = (typeof ACTION_STATUSES)[number];

export const VOTE_SOURCES = ['MANUAL', 'POLL'] as const;
export type VoteSource = (typeof VOTE_SOURCES)[number];
export const CASTING_VOTES = ['FOR', 'AGAINST'] as const;
export type CastingVote = (typeof CASTING_VOTES)[number];
export const RESOLUTION_STATUSES = ['PASSED', 'FAILED', 'WITHDRAWN'] as const;
export type ResolutionStatus = (typeof RESOLUTION_STATUSES)[number];
export const LINKED_ENTITY_TYPES = [
  'EXPENSE',
  'PURCHASE_ORDER',
  'COLLECTION',
  'APPROVAL_REQUEST',
  'BILLING_RULE',
  'OTHER',
] as const;
export type LinkedEntityType = (typeof LINKED_ENTITY_TYPES)[number];

export const POLL_KINDS = ['INFORMAL', 'FORMAL'] as const;
export type PollKind = (typeof POLL_KINDS)[number];
export const CHOICE_TYPES = ['SINGLE', 'MULTIPLE'] as const;
export type ChoiceType = (typeof CHOICE_TYPES)[number];
export const POLL_AUDIENCES = ['OWNERS', 'RESIDENTS', 'COMMITTEE'] as const;
export type PollAudience = (typeof POLL_AUDIENCES)[number];
export const VOTE_BASES = ['UNIT', 'MEMBER'] as const;
export type VoteBasis = (typeof VOTE_BASES)[number];
export const RESULT_VISIBILITIES = ['LIVE', 'AFTER_CLOSE', 'ADMIN_ONLY'] as const;
export type ResultVisibility = (typeof RESULT_VISIBILITIES)[number];
export const PASS_RULES = ['NONE', 'SIMPLE_MAJORITY', 'TWO_THIRDS', 'THREE_QUARTERS'] as const;
export type PassRule = (typeof PASS_RULES)[number];
/** 6.5 */
export const POLL_STATUSES = ['DRAFT', 'SCHEDULED', 'OPEN', 'CLOSED', 'CLOSED_INVALID', 'CANCELLED'] as const;
export type PollStatus = (typeof POLL_STATUSES)[number];
export const POLL_OUTCOMES = ['PASSED', 'FAILED', 'NO_RULE'] as const;
export type PollOutcome = (typeof POLL_OUTCOMES)[number];
export const INTEGRITY_STATUSES = ['OK', 'MISMATCH', 'UNCHECKED'] as const;
export type IntegrityStatus = (typeof INTEGRITY_STATUSES)[number];

export const ROLL_STATES = ['ELIGIBLE', 'INELIGIBLE', 'VOTED', 'REMOVED'] as const;
export type RollState = (typeof ROLL_STATES)[number];
export const ELIGIBLE_AS = ['OWNER', 'TENANT', 'COMMITTEE'] as const;
export type EligibleAs = (typeof ELIGIBLE_AS)[number];
/** Poll roll reasons; the election roll adds `OFFICER_REMOVED`. */
export const INELIGIBLE_REASONS = ['DUES', 'NO_LOGIN', 'OWNERSHIP_ENDED', 'OFFICER_REMOVED'] as const;
export type IneligibleReason = (typeof INELIGIBLE_REASONS)[number];
export const CAST_CHANNELS = ['SELF', 'PROXY'] as const;
export type CastChannel = (typeof CAST_CHANNELS)[number];

/** 6.6 */
export const ELECTION_STATUSES = [
  'DRAFT',
  'ANNOUNCED',
  'NOMINATIONS_OPEN',
  'SCRUTINY',
  'WITHDRAWAL',
  'POLLING',
  'COUNTING',
  'RESULTS_DECLARED',
  'CANCELLED',
] as const;
export type ElectionStatus = (typeof ELECTION_STATUSES)[number];
/** 6.7 */
export const CANDIDATE_STATUSES = [
  'SUBMITTED',
  'ACCEPTED',
  'REJECTED',
  'WITHDRAWN',
  'ELECTED',
  'NOT_ELECTED',
] as const;
export type CandidateStatus = (typeof CANDIDATE_STATUSES)[number];
export const CONSENTS = ['PENDING', 'CONSENTED', 'DECLINED'] as const;
export type Consent = (typeof CONSENTS)[number];
export const FILED_BY = ['SELF', 'ADMIN'] as const;
export type FiledBy = (typeof FILED_BY)[number];

// ---------------------------------------------------------------- shared

export interface IdName {
  id: number;
  name: string;
}
export interface Ver {
  version: number;
}
export interface ReasonVer {
  version: number;
  reason: string;
}
/** Cancel bodies of polls, elections and action items carry no version in 8.6, 8.7, 8.5. */
export interface ReasonOnly {
  reason: string;
  version?: number;
}
export interface DownloadUrl {
  url: string;
  expiresAt: string | null;
}
/** Most state actions answer with the row's new status and version. */
export interface StatusResult<S extends string> {
  id: number;
  status: S;
  version: number;
}
export interface ProxyDecisionInput {
  decision: 'APPROVE' | 'REJECT';
  /** 10-300, required for REJECT. */
  reason?: string;
}
/** Proxy block of an attendee or a roll row (BR-22-21). */
export interface ProxyInfo {
  status: ProxyStatus;
  holderId: number | null;
  holderName: string | null;
  fileId: number | null;
  submittedAt: string | null;
  verifiedAt: string | null;
  rejectReason: string | null;
}
export interface QuorumRule {
  rule: 'MAJORITY' | 'FRACTION' | 'FIXED' | 'LOWER_OF' | 'HIGHER_OF' | string;
  fractionBp: number | null;
  fixed: number | null;
}
export type Paginated<T> = {
  items: T[];
  pagination: { page: number; limit: number; total: number; totalPages: number } | undefined;
};

// ---------------------------------------------------------------- meetings (8.2)

export interface MeetingListQuery {
  status?: MeetingStatus | MeetingStatus[];
  meetingType?: MeetingType | MeetingType[];
  financialYear?: string;
  from?: string;
  to?: string;
  q?: string;
  page?: number;
  limit?: number;
  sortBy?: 'scheduledStartAt' | 'meetingNo' | 'status';
  sortOrder?: 'asc' | 'desc';
}
export interface Meeting {
  id: number;
  meetingNo: string | null;
  meetingType: MeetingType;
  title: string;
  mode: MeetingMode;
  venue: string | null;
  scheduledStartAt: string;
  scheduledEndAt: string | null;
  status: MeetingStatus;
  inviteeScope: InviteeScope;
  countBasis: CountBasis;
  financialYear: string;
  minutesStatus: MinutesStatus;
  parentMeetingId: number | null;
  /** List counts when the API sends them. */
  agendaCount: number | null;
  inviteeCount: number | null;
  version: number;
}
export interface MeetingDetail extends Meeting {
  description: string | null;
  onlineLink: string | null;
  agendaTemplate: AgendaTemplate;
  agendaRevision: number;
  quorumRule: QuorumRule | null;
  noticeDaysRequired: number | null;
  shortNoticeReason: string | null;
  noticePublishedAt: string | null;
  noticeId: number | null;
  noticeDocumentId: number | null;
  startedAt: string | null;
  closedAt: string | null;
  adjournedAt: string | null;
  cancelledAt: string | null;
  adjournReason: string | null;
  cancelReason: string | null;
  eligibleCount: number | null;
  quorumRequired: number | null;
  quorumReachedAt: string | null;
  minutesDueBy: string | null;
  /** The continuation created by an adjournment. */
  childMeetingId: number | null;
  /** Earliest valid date if published today (BR-22-2), for the Publish dialog; null once published. */
  earliestValidDate: string | null;
  rsvpCounts: Record<Rsvp, number>;
  createdBy: IdName | null;
  createdAt: string | null;
  updatedAt: string | null;
}
export interface MeetingInput {
  meetingType: MeetingType;
  title: string;
  description?: string;
  mode: MeetingMode;
  venue?: string;
  onlineLink?: string;
  scheduledStartAt: string;
  scheduledEndAt?: string;
  agendaTemplate?: AgendaTemplate;
  /** SUB_COMMITTEE: 1-100 active members. */
  inviteeUserIds?: number[];
}
export type MeetingPatch = Partial<Omit<MeetingInput, 'meetingType'>> & Ver;
/** `201` of POST /meetings. */
export interface MeetingCreated {
  id: number;
  meetingNo: string | null;
  status: MeetingStatus;
  meetingType: MeetingType;
  inviteeScope: InviteeScope;
  countBasis: CountBasis;
  financialYear: string;
  version: number;
}
export interface PublishInput extends Ver {
  /** 10-300, committee types only (BR-22-3). */
  shortNoticeReason?: string;
}
export interface AdjournInput extends ReasonVer {
  newStartAt: string;
}
/** Adjourn answers with the adjourned meeting and its new DRAFT continuation. */
export interface AdjournResult {
  id: number;
  status: MeetingStatus;
  version: number;
  childMeetingId: number | null;
}

// ---------------------------------------------------------------- agenda and attendance (8.3)

export interface AgendaItem {
  id: number;
  meetingId: number;
  kind: AgendaKind;
  seq: number;
  title: string;
  description: string | null;
  presenter: IdName | null;
  notes: string | null;
  outcome: AgendaOutcome;
  requiresResolution: boolean;
  resolutionKind: ResolutionKind | null;
  draftResolutionText: string | null;
  addedAfterPublish: boolean;
  attachmentFileIds: number[];
  /** With names when the API sends `attachments[]`. */
  attachments: { id: number; name: string | null; contentType: string | null }[];
  durationMinutes: number | null;
  /** The live resolution of this item, when one is recorded. */
  resolutionId: number | null;
  /** A live poll attached to this item (AGM e-voting, BR-22-29). */
  pollId: number | null;
  version: number;
}
/** GET /meetings/:id/agenda: agenda items and action items. */
export interface Agenda {
  items: AgendaItem[];
  actionItems: ActionItem[];
  agendaRevision: number;
}
export interface AgendaItemInput {
  title: string;
  description?: string;
  presenterUserId?: number | null;
  requiresResolution?: boolean;
  resolutionKind?: ResolutionKind;
  draftResolutionText?: string;
  attachmentFileIds?: number[];
  durationMinutes?: number;
  seq?: number;
}
export type AgendaItemPatch = Partial<AgendaItemInput> & {
  version: number;
  /** During the meeting. */
  notes?: string;
  outcome?: AgendaOutcome;
};

export interface Attendee {
  id: number;
  userId: number;
  unitId: number | null;
  unitLabel: string | null;
  personName: string;
  capacity: AttendeeCapacity;
  hasVote: boolean;
  rsvp: Rsvp;
  rsvpAt: string | null;
  attendance: Attendance;
  attendanceMode: AttendanceMode | null;
  attendanceSource: AttendanceSource | null;
  checkedInAt: string | null;
  countsForQuorum: boolean;
  proxy: ProxyInfo;
  version: number;
}
export interface AttendeeListQuery {
  rsvp?: Rsvp;
  attendance?: Attendance;
  q?: string;
  page?: number;
  limit?: number;
}
export interface AttendeesInput {
  userIds: number[];
  capacity?: AttendeeCapacity;
}
export interface AttendanceMark {
  attendeeId: number;
  attendance: Attendance;
  attendanceMode?: AttendanceMode;
}
/** `POST /meetings/:id/attendance`: the changed rows and the live quorum. */
export interface AttendanceResult {
  updated: number;
  attendees: Attendee[];
  quorum: Quorum | null;
}
/** `POST /meetings/:id/attendees`: rows added and people skipped. */
export interface AttendeesAddResult {
  added: Attendee[];
  skipped: { userId: number; reason: 'ALREADY_INVITED' | 'NOT_A_MEMBER' | string }[];
}
export interface Quorum {
  countBasis: CountBasis;
  eligibleCount: number;
  quorumRequired: number;
  presentCount: number;
  reached: boolean;
  reachedAt: string | null;
}
export interface VenueQr {
  token: string;
  validUntil: string;
  url: string;
}

// ---------------------------------------------------------------- resolutions (8.4)

export interface ResolutionListQuery {
  meetingId?: number;
  status?: ResolutionStatus | ResolutionStatus[];
  financialYear?: string;
  kind?: ResolutionKind;
  q?: string;
  page?: number;
  limit?: number;
  sortBy?: 'decidedAt' | 'resolutionNo';
  sortOrder?: 'asc' | 'desc';
}
export interface Resolution {
  id: number;
  meetingId: number;
  meetingNo: string | null;
  meetingTitle: string | null;
  agendaItemId: number | null;
  resolutionNo: string;
  resolutionKind: ResolutionKind;
  text: string;
  proposer: IdName | null;
  seconder: IdName | null;
  voteSource: VoteSource;
  pollId: number | null;
  votesFor: number;
  votesAgainst: number;
  votesAbstain: number;
  votingPresent: number;
  castingVote: CastingVote | null;
  status: ResolutionStatus;
  withdrawReason: string | null;
  decidedAt: string;
  linkedEntityType: LinkedEntityType | null;
  linkedEntityId: number | null;
  amountPaise: number | null;
  isLocked: boolean;
  version: number;
}
export interface ResolutionInput {
  agendaItemId?: number;
  resolutionKind: ResolutionKind;
  text: string;
  proposerAttendeeId?: number;
  seconderAttendeeId?: number;
  voteSource?: VoteSource;
  votesFor?: number;
  votesAgainst?: number;
  votesAbstain?: number;
  pollId?: number;
  castingVote?: CastingVote;
}
export type ResolutionPatch = Partial<
  Pick<
    ResolutionInput,
    | 'text'
    | 'votesFor'
    | 'votesAgainst'
    | 'votesAbstain'
    | 'proposerAttendeeId'
    | 'seconderAttendeeId'
    | 'castingVote'
  >
> &
  Ver;
export interface ResolutionLinkInput {
  linkedEntityType: LinkedEntityType;
  linkedEntityId: number;
  amountPaise?: number;
}

// ---------------------------------------------------------------- minutes and action items (8.5)

export interface Erratum {
  at: string;
  by: IdName | null;
  text: string;
}
export interface Minutes {
  status: MinutesStatus;
  text: string | null;
  approvedAt: string | null;
  approvedBy: IdName | null;
  contentHash: string | null;
  errata: Erratum[];
  documentId: number | null;
  dueBy: string | null;
  approvalRequestId: number | null;
  /** Comment of a module 14 rejection or change request (minutes back in DRAFT). */
  returnComment: string | null;
  /** The meeting's version, sent back on PUT and submit. */
  version: number;
}
export interface MinutesSaveInput extends Ver {
  minutesText: string;
}

export interface ActionItemListQuery {
  status?: ActionStatus | ActionStatus[];
  ownerUserId?: number;
  meetingId?: number;
  overdue?: boolean;
  page?: number;
  limit?: number;
  sortBy?: 'dueDate';
  sortOrder?: 'asc' | 'desc';
}
export interface ActionItem {
  id: number;
  meetingId: number;
  meetingNo: string | null;
  meetingTitle: string | null;
  parentItemId: number | null;
  title: string;
  owner: IdName | null;
  dueDate: string;
  status: ActionStatus;
  completedAt: string | null;
  completionNote: string | null;
  cancelReason: string | null;
  escalatedAt: string | null;
  /** Worked out from `dueDate` and the society date when the API leaves it out. */
  isOverdue: boolean;
  version: number;
}
export interface ActionItemInput {
  title: string;
  ownerUserId: number;
  dueDate: string;
  parentItemId?: number;
}
export interface ActionItemPatch extends Ver {
  title?: string;
  ownerUserId?: number;
  dueDate?: string;
  note?: string;
  status?: 'IN_PROGRESS';
}
export interface CompleteInput extends Ver {
  completionNote?: string;
}

// ---------------------------------------------------------------- polls (8.6)

export interface EligibilityRules {
  duesCleared: boolean;
  maxDuesPaise: number;
}
export interface PollListQuery {
  status?: PollStatus | PollStatus[];
  pollKind?: PollKind;
  meetingId?: number;
  q?: string;
  page?: number;
  limit?: number;
  sortBy?: 'closesAt' | 'opensAt' | 'createdAt';
  sortOrder?: 'asc' | 'desc';
}
export interface PollOption {
  id: number;
  seq: number;
  label: string;
  isAbstain: boolean;
  isPassOption: boolean;
}
export interface Poll {
  id: number;
  title: string;
  pollKind: PollKind;
  choiceType: ChoiceType;
  audience: PollAudience;
  voteBasis: VoteBasis;
  isAnonymous: boolean;
  resultVisibility: ResultVisibility;
  passRule: PassRule;
  status: PollStatus;
  opensAt: string | null;
  closesAt: string | null;
  eligibleCount: number;
  ballotsCast: number;
  outcome: PollOutcome | null;
  meetingId: number | null;
  agendaItemId: number | null;
  version: number;
}
export interface PollDetail extends Poll {
  description: string | null;
  minChoices: number;
  maxChoices: number;
  buildingIds: number[];
  allowVoteChange: boolean;
  resultsPublishedAt: string | null;
  eligibilityRules: EligibilityRules | null;
  minParticipationBp: number | null;
  proxyAllowed: boolean;
  options: PollOption[];
  openedAt: string | null;
  closedAt: string | null;
  cancelledAt: string | null;
  cancelReason: string | null;
  rollFrozenAt: string | null;
  rollHash: string | null;
  resultHash: string | null;
  fewBallots: boolean;
  integrityStatus: IntegrityStatus | null;
  createdAt: string | null;
}
export interface PollOptionInput {
  label: string;
  isAbstain?: boolean;
  isPassOption?: boolean;
}
export interface PollInput {
  title: string;
  description?: string;
  pollKind?: PollKind;
  choiceType: ChoiceType;
  minChoices?: number;
  maxChoices?: number;
  options: PollOptionInput[];
  audience: PollAudience;
  buildingIds?: number[];
  voteBasis?: VoteBasis;
  isAnonymous?: boolean;
  allowVoteChange?: boolean;
  resultVisibility?: ResultVisibility;
  eligibilityRules?: EligibilityRules;
  passRule?: PassRule;
  /** `null` clears it on PATCH; a create omits it instead. */
  minParticipationBp?: number | null;
  opensAt: string;
  closesAt: string;
  meetingId?: number;
  agendaItemId?: number;
}
export type PollPatch = Partial<PollInput> & Ver;
export interface RollPreview {
  eligible: number;
  ineligible: { DUES: number; NO_LOGIN: number; OWNERSHIP_ENDED: number };
}
export interface PollCloseInput extends Ver {
  /** Required for a FORMAL poll (BR-22-51). */
  reason?: string;
}
export interface Turnout {
  eligible: number;
  voted: number;
}
export interface PollRollRow {
  id: number;
  voterKey: string;
  unitLabel: string | null;
  personName: string | null;
  state: RollState;
  eligibleAs: EligibleAs;
  ineligibleReason: IneligibleReason | null;
  castAt: string | null;
  castChannel: CastChannel | null;
  proxy: ProxyInfo;
}
export interface PollRoll {
  items: PollRollRow[];
  turnout: Turnout;
  pagination: Paginated<unknown>['pagination'];
}
export interface RollQuery {
  state?: RollState | RollState[];
  q?: string;
  page?: number;
  limit?: number;
}
export interface OptionResult {
  id: number;
  label: string;
  voteCount: number;
  /** 0-100 with up to 2 decimals. */
  percent: number;
  isAbstain: boolean;
  isPassOption: boolean;
}
export interface PollResults {
  status: PollStatus;
  outcome: PollOutcome | null;
  ballotsCast: number;
  eligibleCount: number;
  options: OptionResult[];
  fewBallots: boolean;
  resultHash: string | null;
  resultsPublishedAt: string | null;
}

// ---------------------------------------------------------------- elections (8.7)

export interface SeatCategory {
  key: string;
  label: string;
  seats: number;
}
export interface VoterRules {
  audience: 'OWNERS' | 'RESIDENTS';
  voteBasis: VoteBasis;
  duesCleared: boolean;
  maxDuesPaise: number;
}
export interface CandidateRules {
  ownersOnly: boolean;
  duesCleared: boolean;
  maxDuesPaise: number;
  minOwnershipMonths: number;
  onePerFlat: boolean;
  residingOnly: boolean;
}
export interface ElectionTimeline {
  nominationsOpenAt: string;
  nominationsCloseAt: string;
  scrutinyEndsAt: string;
  withdrawalDeadlineAt: string;
  pollingOpensAt: string;
  pollingClosesAt: string;
}
export interface ElectionListQuery {
  status?: ElectionStatus | ElectionStatus[];
  q?: string;
  page?: number;
  limit?: number;
}
export interface Election extends ElectionTimeline {
  id: number;
  title: string;
  status: ElectionStatus;
  totalSeats: number;
  returningOfficer: IdName | null;
  eligibleCount: number;
  ballotsCast: number;
  isUnopposed: boolean;
  resultsDeclaredAt: string | null;
  version: number;
}
export interface TieBreak {
  categoryKey: string;
  witnessName: string;
  drawnAt: string | null;
  /** Who recorded the draw (the officer). */
  by: IdName | null;
  /** The tied candidates the draw was held between. */
  candidateIds: number[];
  /** Candidate ids in draw order. */
  order: number[];
}
export interface ElectedSeat {
  seatCategoryKey: string;
  candidateId: number;
  userId: number;
  name: string;
  voteCount: number | null;
  rank: number | null;
}
export interface ElectionDetail extends Election {
  description: string | null;
  seatCategories: SeatCategory[];
  voterRules: VoterRules;
  candidateRules: CandidateRules;
  voteBasis: VoteBasis;
  proxyAllowed: boolean;
  termStartDate: string | null;
  termEndDate: string | null;
  announcedAt: string | null;
  rollFrozenAt: string | null;
  rollHash: string | null;
  blankBallots: number;
  countFinalisedAt: string | null;
  resultHash: string | null;
  tieBreaks: TieBreak[];
  resultSummary: ElectedSeat[];
  committeeTermId: number | null;
  noticeId: number | null;
  cancelReason: string | null;
  cancelledAt: string | null;
  /** True when the caller is the assigned returning officer (BR-22-69). */
  isOfficer: boolean;
  integrityStatus: IntegrityStatus | null;
}
export interface ElectionInput extends ElectionTimeline {
  title: string;
  description?: string;
  totalSeats: number;
  seatCategories: SeatCategory[];
  returningOfficerUserId: number;
  voterRules?: Partial<VoterRules>;
  candidateRules?: Partial<CandidateRules>;
  termStartDate?: string;
  termEndDate?: string;
}
export type ElectionPatch = Partial<ElectionInput> & Ver;
export interface ElectionRollRow {
  id: number;
  voterKey: string;
  unitId: number;
  unitLabel: string | null;
  personName: string | null;
  eligibleAs: 'OWNER' | 'TENANT';
  state: RollState;
  ineligibleReason: IneligibleReason | null;
  rollNote: string | null;
  castAt: string | null;
  castChannel: CastChannel | null;
  proxy: ProxyInfo;
  version: number;
}
export interface ElectionRoll {
  items: ElectionRollRow[];
  turnout: Turnout;
  pagination: Paginated<unknown>['pagination'];
}
export interface Candidate {
  id: number;
  electionId: number;
  userId: number;
  unitId: number;
  unitLabel: string | null;
  candidateName: string;
  seatCategoryKey: string;
  status: CandidateStatus;
  proposer: IdName | null;
  seconder: IdName | null;
  proposerConsent: Consent;
  seconderConsent: Consent;
  filedBy: FiledBy;
  formFileId: number | null;
  manifesto: string | null;
  photoFileId: number | null;
  rejectReason: string | null;
  /** Officer view: the eligibility check result per rule. */
  eligibilityCheck: Record<string, unknown> | null;
  scrutinisedAt: string | null;
  withdrawnAt: string | null;
  /** Only after the count (officer) or the declaration (everyone). */
  voteCount: number | null;
  finalRank: number | null;
  tieFlag: boolean;
  drawOrder: number | null;
  version: number;
}
export interface NominationInput {
  unitId: number;
  seatCategoryKey: string;
  proposerUserId: number;
  seconderUserId: number;
  manifesto?: string;
  photoFileId?: number;
}
export interface PaperNominationInput extends NominationInput {
  candidateUserId: number;
  formFileId: number;
}
/** `POST …/officer/roll/:voteId` (REMOVE / RESTORE). */
export interface RollEditInput {
  action: 'REMOVE' | 'RESTORE';
  reason: string;
}
/** `POST …/officer/roll` adds a flat (README D23). */
export interface RollAddInput {
  unitId: number;
  reason: string;
}
/** `POST …/officer/roll/refresh`. */
export interface RollRefreshResult {
  eligible: number;
  ineligible: number;
  added: number;
  removed: number;
  rollHash: string | null;
}
export interface ScrutinyInput {
  decision: 'ACCEPT' | 'REJECT';
  reason?: string;
}
export interface CountCategory {
  categoryKey: string;
  label: string;
  seats: number;
  candidates: {
    candidateId: number;
    name: string;
    voteCount: number;
    rank: number;
    tieFlag: boolean;
  }[];
  /** More accepted candidates than seats (a ballot is held for it). */
  contested: boolean;
  /** A tie straddles the last seat and needs a draw (BR-22-66). */
  tiePending: boolean;
}
export interface ElectionCount {
  ballotsCast: number;
  blankBallots: number;
  eligibleCount: number;
  categories: CountCategory[];
  hasTies: boolean;
  countFinalisedAt: string | null;
}
export interface TieBreakInput {
  categoryKey: string;
  witnessName: string;
}
export interface ElectionResults {
  status: ElectionStatus;
  ballotsCast: number;
  blankBallots: number;
  eligibleCount: number;
  categories: CountCategory[];
  elected: ElectedSeat[];
  resultHash: string | null;
  resultsDeclaredAt: string | null;
  committeeTermId: number | null;
}
export interface DeclareResult {
  id: number;
  status: ElectionStatus;
  version: number;
  committeeTermId: number | null;
}

// ---------------------------------------------------------------- resident (`/me`)

export interface MyMeeting {
  id: number;
  meetingNo: string | null;
  meetingType: MeetingType;
  title: string;
  mode: MeetingMode;
  venue: string | null;
  scheduledStartAt: string;
  scheduledEndAt: string | null;
  status: MeetingStatus;
  myRsvp: Rsvp;
  myAttendance: Attendance;
  minutesAvailable: boolean;
}
export interface MyMeetingDetail extends MyMeeting {
  description: string | null;
  /** Only shown once joining is allowed; `/join` returns it too. */
  onlineLink: string | null;
  noticeDocumentId: number | null;
  /** Signed URL of the notice PDF when it exists. */
  noticeDownloadUrl: string | null;
  agenda: AgendaItem[];
  /** `hasCounts` false when the BE sent no vote counts (then For / Against / Abstain are not shown, never 0). */
  resolutions: (Resolution & { hasCounts: boolean })[];
  minutesText: string | null;
  minutesDocumentId: number | null;
  minutesDownloadUrl: string | null;
  myAttendeeId: number | null;
  myProxy: ProxyInfo | null;
  proxyAllowed: boolean;
  proxyDeadlineAt: string | null;
}
export interface RsvpInput {
  rsvp: Exclude<Rsvp, 'PENDING'>;
}
/** `GET /elections/:id/sponsors` row (22.4): a person behind an ELIGIBLE roll row, never the officer. */
export interface ElectionSponsor extends PersonPick {
  /** The roll row's flat (one row per person and flat). */
  unitId: number | null;
  voteId: number | null;
}
/** `PUT /me/meetings/:id/rsvp` answer (22.1). */
export interface RsvpResult {
  rsvp: Rsvp;
  rsvpAt: string | null;
}
export interface ProxyInput {
  holderUserId: number;
  proxyFileId?: number;
}
export interface CheckInResult {
  attendance: Attendance;
  attendanceMode: AttendanceMode | null;
  checkedInAt: string | null;
  alreadyCheckedIn: boolean;
}
/** `GET /me/governance/people` purposes (22.1). */
export const PEOPLE_PURPOSES = ['MEETING_PROXY', 'POLL_PROXY', 'ELECTION_PROXY', 'ELECTION_SPONSOR'] as const;
export type PeoplePurpose = (typeof PEOPLE_PURPOSES)[number];
/** A person the caller may pick as proxy holder or sponsor. */
export interface PersonPick {
  userId: number;
  name: string;
  unitLabel: string | null;
}
/** `GET /governance/people` purposes (22.1 admin picker, README 3.1 / D25). */
export const ADMIN_PEOPLE_PURPOSES = ['MEETING_INVITEE', 'ELECTION_SPONSOR'] as const;
export type AdminPeoplePurpose = (typeof ADMIN_PEOPLE_PURPOSES)[number];
/**
 * `GET /governance/people` query. MEETING_INVITEE (invitees, agenda presenters, action-item owners): `meetingId` leaves
 * out people already invited. ELECTION_SPONSOR (paper nomination): `refId` = the election (required).
 */
export interface AdminPeopleQuery {
  purpose: AdminPeoplePurpose;
  q?: string;
  refId?: number;
  meetingId?: number;
  page?: number;
  limit?: number;
}
/** A row of the admin people picker: `roleKey` / `roleName` are null for ELECTION_SPONSOR. */
export interface AdminPersonPick extends PersonPick {
  unitId: number | null;
  roleKey: string | null;
  roleName: string | null;
}
export interface JoinResult {
  onlineLink: string;
}

export interface MyPoll {
  id: number;
  title: string;
  pollKind: PollKind;
  choiceType: ChoiceType;
  status: PollStatus;
  opensAt: string | null;
  closesAt: string | null;
  hasVoted: boolean;
  isAnonymous: boolean;
  resultVisibility: ResultVisibility;
}
export interface MyPollDetail extends MyPoll {
  description: string | null;
  /** When the poll actually closed (early close included); shown instead of the planned close. */
  closedAt: string | null;
  minChoices: number;
  maxChoices: number;
  options: PollOption[];
  allowVoteChange: boolean;
  /** Roll state of the caller (or the flat). */
  myState: RollState | null;
  myIneligibleReason: IneligibleReason | null;
  /** Server-worded reason (`myRow.ineligibleReasonLabel`), never an amount. */
  myIneligibleLabel: string | null;
  myCastAt: string | null;
  /** The caller may cast now (on the roll, ELIGIBLE, poll OPEN). */
  canVote: boolean;
  /** Only on a NAMED poll (BR-22-80). */
  myChoiceOptionIds: number[] | null;
  /** True when the caller must re-authenticate before casting (FORMAL with `formalVoteReauth`). */
  needsReauth: boolean;
  proxyAllowed: boolean;
  myProxy: ProxyInfo | null;
  results: PollResults | null;
}
export interface VoteInput {
  optionIds: number[];
  /** 22.3: a VERIFIED proxy holder casts for the principal's roll row (BR-22-72). */
  onBehalfOfVoteId?: number;
}
export interface CastResult {
  cast: boolean;
  castAt: string | null;
}

export interface MyElection {
  id: number;
  title: string;
  status: ElectionStatus;
  nextDeadlineAt: string | null;
  canVote: boolean;
  hasVoted: boolean;
}
export interface ConsentRequest {
  candidateId: number;
  candidateName: string;
  seatCategoryKey: string;
  seatCategoryLabel: string | null;
  role: 'PROPOSER' | 'SECONDER';
  consent: Consent;
}
export interface MyElectionDetail extends MyElection, ElectionTimeline {
  description: string | null;
  seatCategories: SeatCategory[];
  totalSeats: number;
  /** Accepted candidates (BR-22-61), with manifestos. */
  candidates: Candidate[];
  myNomination: Candidate | null;
  consentRequests: ConsentRequest[];
  myState: RollState | null;
  myIneligibleReason: IneligibleReason | null;
  myCastAt: string | null;
  /** Categories with a contest (more accepted candidates than seats). */
  contestedCategoryKeys: string[];
  needsReauth: boolean;
  proxyAllowed: boolean;
  myProxy: ProxyInfo | null;
  results: ElectionResults | null;
}
export interface BallotInput {
  choices: { seatCategoryKey: string; candidateIds: number[] }[];
  /** 22.4: a VERIFIED proxy holder casts for the principal's roll row (BR-22-72). */
  onBehalfOfVoteId?: number;
}
export interface ConsentInput {
  decision: 'CONSENT' | 'DECLINE';
}

export interface HomeMeeting {
  id: number;
  title: string;
  meetingType: MeetingType;
  scheduledStartAt: string;
  mode: MeetingMode;
  myRsvp: Rsvp;
}
export interface HomePoll {
  id: number;
  title: string;
  closesAt: string | null;
  hasVoted: boolean;
}
export interface HomeElection {
  id: number;
  title: string;
  status: ElectionStatus;
  nextDeadlineAt: string | null;
  canVote: boolean;
  hasVoted: boolean;
}
export interface HomeResolution {
  resolutionNo: string;
  text: string;
  status: ResolutionStatus;
  decidedAt: string;
}
/** GET /me/governance/home (8.8): each block fails on its own, so a block may be `null` with its error code. */
export interface GovernanceHome {
  upcomingMeetings: HomeMeeting[] | null;
  openPolls: HomePoll[] | null;
  election: HomeElection | null;
  latestResolutions: HomeResolution[] | null;
  myActionItems: ActionItem[] | null;
  /** Blocks the server could not build (`{ upcomingMeetings: 'FEATURE_NOT_IN_PLAN' }`). */
  blockErrors: Record<string, string>;
}

// ---------------------------------------------------------------- realtime (9.4)

export interface QuorumChanged {
  presentCount: number;
  quorumRequired: number;
  reached: boolean;
}
export interface TurnoutChanged {
  ballotsCast: number;
  eligibleCount: number;
}
