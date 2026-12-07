/**
 * Module 22 fixtures: raw API shapes of spec 22 section 8 (Sky Heights, the US-22 examples: a 72-flat AGM with the
 * LOWER_OF quorum rule, the CCTV poll, the 9-seat election). Each builder takes overrides.
 */
export const GOVERNANCE_PREMIUM = [
  'governance.meeting_scheduler',
  'governance.notice_period_engine',
  'governance.agenda_builder',
  'governance.qr_and_online_attendance',
  'governance.live_quorum_meter',
  'governance.minutes_drafting',
  'governance.action_items_tracker',
  'governance.resolutions_register',
  'governance.polls_engine',
  'governance.eligibility_rules',
  'governance.sealed_formal_voting',
  'governance.society_elections',
  'governance.proxy_voting',
  'governance.agm_e_voting_per_flat',
  'governance.governance_timeline',
];
/** Chairman / Secretary: every governance key. */
export const GOVERNANCE_ADMIN = [
  'governance.meetings.view',
  'governance.meetings.create',
  'governance.meetings.edit',
  'governance.meetings.approve',
  'governance.polls.view',
  'governance.polls.create',
  'governance.polls.edit',
  'governance.polls.approve',
  'governance.elections.view',
  'governance.elections.create',
  'governance.elections.edit',
  'governance.elections.approve',
];
/** A committee member: view and draft meetings only. */
export const GOVERNANCE_MEMBER = ['governance.meetings.view', 'governance.meetings.create'];
/** Owner in the resident app (default matrix: view and create). */
export const GOVERNANCE_OWNER = ['resident.polls.view', 'resident.polls.create'];
/** Tenant: view only. */
export const GOVERNANCE_TENANT = ['resident.polls.view'];

export const pageOf = (total: number) => ({
  pagination: { page: 1, limit: 20, total, totalPages: Math.max(1, Math.ceil(total / 20)) },
});

// ---------------------------------------------------------------- meetings

export const meetingRaw = (over: object = {}) => ({
  id: 41,
  meetingNo: 'MTG/2026-27/000001',
  meetingType: 'AGM',
  title: 'Annual general meeting 2026',
  mode: 'HYBRID',
  venue: 'Clubhouse hall',
  scheduledStartAt: '2026-11-30T05:30:00.000Z',
  scheduledEndAt: '2026-11-30T08:30:00.000Z',
  status: 'PUBLISHED',
  inviteeScope: 'ALL_MEMBERS',
  countBasis: 'UNIT',
  financialYear: '2026-27',
  minutesStatus: 'NOT_STARTED',
  parentMeetingId: null,
  agendaCount: 7,
  inviteeCount: 88,
  version: 3,
  ...over,
});
export const meetingDetailRaw = (over: object = {}) =>
  meetingRaw({
    description: 'Adoption of accounts, auditor appointment, CCTV upgrade.',
    onlineLink: 'https://meet.example.com/sky-agm',
    agendaTemplate: 'AGM_STANDARD',
    agendaRevision: 0,
    quorumRule: { rule: 'LOWER_OF', fractionBp: 3333, fixed: 20 },
    noticeDaysRequired: 14,
    shortNoticeReason: null,
    noticePublishedAt: '2026-10-30T06:00:00.000Z',
    noticeId: 912,
    noticeDocumentId: 3301,
    startedAt: null,
    closedAt: null,
    adjournedAt: null,
    cancelledAt: null,
    adjournReason: null,
    cancelReason: null,
    eligibleCount: null,
    quorumRequired: null,
    quorumReachedAt: null,
    minutesDueBy: null,
    createdAt: '2026-10-20T09:00:00.000Z',
    updatedAt: '2026-10-30T06:00:00.000Z',
    ...over,
  });
export const agendaItemRaw = (over: object = {}) => ({
  id: 501,
  meetingId: 41,
  kind: 'AGENDA',
  seq: 1,
  title: 'Adopt the audited accounts for 2025-26',
  description: null,
  presenterUserId: 102,
  presenterName: 'Meera Joshi',
  notes: null,
  outcome: 'PENDING',
  requiresResolution: 1,
  resolutionKind: 'ORDINARY',
  draftResolutionText: 'Resolved that the audited accounts for 2025-26 be adopted.',
  addedAfterPublish: 0,
  attachmentFileIds: '[7001]',
  durationMinutes: 20,
  version: 1,
  ...over,
});
export const actionItemRaw = (over: object = {}) => ({
  id: 610,
  meetingId: 41,
  meetingNo: 'MTG/2026-27/000001',
  meetingTitle: 'Annual general meeting 2026',
  kind: 'ACTION',
  parentItemId: 501,
  title: 'Get three CCTV quotations',
  ownerUserId: 103,
  ownerName: 'Anil Shah',
  dueDate: '2026-11-12',
  actionStatus: 'OPEN',
  completedAt: null,
  completionNote: null,
  cancelReason: null,
  escalatedAt: null,
  version: 1,
  ...over,
});
export const agendaRaw = (over: object = {}) => ({
  agendaRevision: 0,
  items: [
    agendaItemRaw({ id: 502, seq: 2, title: 'Appoint the statutory auditor', requiresResolution: 0 }),
    agendaItemRaw(),
  ],
  actionItems: [actionItemRaw()],
  ...over,
});
export const attendeeRaw = (over: object = {}) => ({
  id: 801,
  userId: 201,
  unitId: 3302,
  unitLabel: 'B-302',
  personName: 'Kavita Rao',
  capacity: 'OWNER',
  hasVote: 1,
  rsvp: 'YES',
  rsvpAt: '2026-11-01T10:00:00.000Z',
  attendance: 'PRESENT',
  attendanceMode: 'IN_PERSON',
  attendanceSource: 'QR',
  checkedInAt: '2026-11-30T05:35:00.000Z',
  countsForQuorum: 1,
  proxyStatus: 'NONE',
  proxyHolderAttendeeId: null,
  version: 2,
  ...over,
});
/** US-22-02: 72 flats, LOWER_OF(3333 bp, 20) = 20. */
export const quorumRaw = (over: object = {}) => ({
  countBasis: 'UNIT',
  eligibleCount: 72,
  quorumRequired: 20,
  presentCount: 19,
  reached: false,
  reachedAt: null,
  ...over,
});
/** US-22-03: 31 for, 9 against, 4 abstain → PASSED. */
export const resolutionRaw = (over: object = {}) => ({
  id: 71,
  meetingId: 41,
  meeting: { id: 41, meetingNo: 'MTG/2026-27/000001', title: 'Annual general meeting 2026' },
  agendaItemId: 501,
  resolutionNo: 'RES/2026-27/000003',
  resolutionKind: 'ORDINARY',
  text: 'Resolved that the audited accounts for 2025-26 be adopted.',
  proposerAttendeeId: 801,
  proposerName: 'Kavita Rao',
  seconderAttendeeId: 802,
  seconderName: 'Rahul Mehta',
  voteSource: 'MANUAL',
  pollId: null,
  votesFor: 31,
  votesAgainst: 9,
  votesAbstain: 4,
  votingPresent: 44,
  castingVote: null,
  status: 'PASSED',
  withdrawReason: null,
  decidedAt: '2026-11-30T06:40:00.000Z',
  linkedEntityType: null,
  linkedEntityId: null,
  amountPaise: null,
  isLocked: 0,
  version: 1,
  ...over,
});
export const minutesRaw = (over: object = {}) => ({
  status: 'APPROVED',
  text: '# Minutes of the AGM\n\nPresent: 44 flats.',
  approvedAt: '2026-12-05T10:00:00.000Z',
  approvedBy: { id: 101, name: 'Rajesh Kulkarni' },
  contentHash: 'a'.repeat(64),
  errata:
    '[{"at":"2026-12-06T10:00:00.000Z","by":101,"byName":"Rajesh Kulkarni","text":"Item 3: read 41 for."}]',
  documentId: 3310,
  dueBy: '2026-12-30',
  approvalRequestId: 9001,
  version: 9,
  ...over,
});

// ---------------------------------------------------------------- polls

export const pollOptionRaw = (over: object = {}) => ({
  id: 901,
  seq: 1,
  label: 'Yes, upgrade the CCTV',
  isAbstain: 0,
  isPassOption: 1,
  ...over,
});
/** US-22-06: CCTV poll, UNIT basis, dues cleared. */
export const pollRaw = (over: object = {}) => ({
  id: 55,
  title: 'CCTV upgrade for the parking level',
  pollKind: 'INFORMAL',
  choiceType: 'SINGLE',
  audience: 'OWNERS',
  voteBasis: 'UNIT',
  isAnonymous: 1,
  resultVisibility: 'AFTER_CLOSE',
  passRule: 'SIMPLE_MAJORITY',
  status: 'OPEN',
  opensAt: '2026-12-01T04:30:00.000Z',
  closesAt: '2026-12-08T12:30:00.000Z',
  eligibleCount: 64,
  ballotsCast: 41,
  outcome: null,
  meetingId: null,
  agendaItemId: null,
  version: 2,
  ...over,
});
export const pollDetailRaw = (over: object = {}) =>
  pollRaw({
    description: 'Quote of Rs 3.2 lakh from SecureView.',
    minChoices: 1,
    maxChoices: 1,
    buildingIds: null,
    allowVoteChange: 0,
    resultsPublishedAt: null,
    eligibilityRules: '{"duesCleared":true,"maxDuesPaise":0}',
    minParticipationBp: 5000,
    proxyAllowed: 0,
    options: [
      pollOptionRaw({ id: 903, seq: 3, label: 'Abstain', isAbstain: 1, isPassOption: 0 }),
      pollOptionRaw(),
      pollOptionRaw({ id: 902, seq: 2, label: 'No', isPassOption: 0 }),
    ],
    openedAt: '2026-12-01T04:30:00.000Z',
    closedAt: null,
    cancelledAt: null,
    cancelReason: null,
    rollFrozenAt: '2026-12-01T04:30:00.000Z',
    rollHash: 'b'.repeat(64),
    resultHash: null,
    fewBallots: 0,
    integrityStatus: null,
    createdAt: '2026-11-25T09:00:00.000Z',
    ...over,
  });
export const rollPreviewRaw = (over: object = {}) => ({
  eligible: 64,
  ineligible: { DUES: 6, NO_LOGIN: 2 },
  ...over,
});
export const pollRollRowRaw = (over: object = {}) => ({
  id: 7001,
  voterKey: 'U3302',
  unitLabel: 'B-302',
  personName: null,
  state: 'VOTED',
  eligibleAs: 'OWNER',
  ineligibleReason: null,
  castAt: '2026-12-02T08:14:00.000Z',
  castChannel: 'SELF',
  proxyStatus: 'NONE',
  ...over,
});
export const pollResultsRaw = (over: object = {}) => ({
  status: 'CLOSED',
  outcome: 'PASSED',
  ballotsCast: 41,
  eligibleCount: 64,
  options: [
    { id: 901, label: 'Yes, upgrade the CCTV', voteCount: 30 },
    { id: 902, label: 'No', voteCount: 8 },
    { id: 903, label: 'Abstain', voteCount: 3, isAbstain: 1 },
  ],
  fewBallots: 0,
  resultHash: 'c'.repeat(64),
  ...over,
});

// ---------------------------------------------------------------- elections

const TIMELINE = {
  nominationsOpenAt: '2027-01-05T04:30:00.000Z',
  nominationsCloseAt: '2027-01-10T12:30:00.000Z',
  scrutinyEndsAt: '2027-01-12T12:30:00.000Z',
  withdrawalDeadlineAt: '2027-01-14T12:30:00.000Z',
  pollingOpensAt: '2027-01-17T03:30:00.000Z',
  pollingClosesAt: '2027-01-17T12:30:00.000Z',
};
/** US-22-08: 9 seats. */
export const electionRaw = (over: object = {}) => ({
  id: 12,
  title: 'Managing committee election 2027',
  status: 'NOMINATIONS_OPEN',
  totalSeats: 9,
  returningOfficerUserId: 150,
  returningOfficerName: 'Adv. S. Kelkar',
  eligibleCount: 70,
  ballotsCast: 0,
  isUnopposed: 0,
  resultsDeclaredAt: null,
  version: 4,
  ...TIMELINE,
  ...over,
});
export const electionDetailRaw = (over: object = {}) =>
  electionRaw({
    description: 'Elections for the 2027-32 committee.',
    seatCategories:
      '[{"key":"GENERAL","label":"General","seats":7},{"key":"WOMEN","label":"Women","seats":2}]',
    voterRules: { audience: 'OWNERS', voteBasis: 'UNIT', duesCleared: false, maxDuesPaise: 0 },
    candidateRules: {
      ownersOnly: true,
      duesCleared: true,
      maxDuesPaise: 0,
      minOwnershipMonths: 12,
      onePerFlat: true,
      residingOnly: false,
    },
    voteBasis: 'UNIT',
    proxyAllowed: 0,
    termStartDate: '2027-02-01',
    termEndDate: '2032-01-31',
    announcedAt: '2026-12-20T06:00:00.000Z',
    rollFrozenAt: '2026-12-20T06:00:00.000Z',
    rollHash: 'd'.repeat(64),
    blankBallots: 0,
    countFinalisedAt: null,
    resultHash: null,
    tieBreakJson: null,
    resultSummary: null,
    committeeTermId: null,
    noticeId: 950,
    cancelReason: null,
    cancelledAt: null,
    isOfficer: false,
    ...over,
  });
export const candidateRaw = (over: object = {}) => ({
  id: 301,
  electionId: 12,
  userId: 201,
  unitId: 3302,
  unitLabel: 'B-302',
  candidateName: 'Kavita Rao',
  seatCategoryKey: 'WOMEN',
  status: 'SUBMITTED',
  proposer: { id: 202, name: 'Rahul Mehta' },
  seconder: { id: 203, name: 'Sunil Patil' },
  proposerConsent: 'CONSENTED',
  seconderConsent: 'PENDING',
  filedBy: 'SELF',
  formFileId: null,
  manifesto: 'Water audit and solar panels.',
  photoFileId: null,
  rejectReason: null,
  scrutinisedAt: null,
  withdrawnAt: null,
  voteCount: null,
  finalRank: null,
  tieFlag: 0,
  drawOrder: null,
  version: 1,
  ...over,
});
/** US-22-09: two candidates tied on 41 for the last GENERAL seat. */
export const countRaw = (over: object = {}) => ({
  ballotsCast: 58,
  blankBallots: 1,
  eligibleCount: 70,
  categories: [
    {
      categoryKey: 'GENERAL',
      label: 'General',
      seats: 7,
      candidates: [
        { candidateId: 310, name: 'Amit Desai', voteCount: 52, rank: 1, tieFlag: 0 },
        { candidateId: 316, name: 'Priya Nair', voteCount: 41, rank: 7, tieFlag: 1 },
        { candidateId: 317, name: 'Rohan Iyer', voteCount: 41, rank: 7, tieFlag: 1 },
      ],
    },
    { categoryKey: 'WOMEN', label: 'Women', seats: 2, candidates: [] },
  ],
  countFinalisedAt: '2027-01-17T13:00:00.000Z',
  ...over,
});
export const electionRollRowRaw = (over: object = {}) => ({
  id: 8801,
  voterKey: 'U3302',
  unitId: 3302,
  unitLabel: 'B-302',
  personName: 'Kavita Rao',
  eligibleAs: 'OWNER',
  state: 'ELIGIBLE',
  ineligibleReason: null,
  rollNote: null,
  castAt: null,
  castChannel: null,
  proxyStatus: 'NONE',
  version: 1,
  ...over,
});

// ---------------------------------------------------------------- resident

export const myMeetingRaw = (over: object = {}) =>
  meetingRaw({ myRsvp: 'PENDING', myAttendance: 'NOT_MARKED', ...over });
type Over = Record<string, unknown>;
const omit = (o: Over, keys: string[]): Over =>
  Object.fromEntries(Object.entries(o).filter(([k]) => !keys.includes(k)));
/** `GET /me/meetings/:id` (BE README 3.1): `{ meeting, agenda, me, notice, minutes, resolutions }`. Flat overrides
 * go to the meeting; `myAttendee` / `me` replace the caller's row. */
export const myMeetingDetailRaw = (over: Over = {}) => {
  const { myAttendee, me, agenda, notice, minutes, resolutions, ...rest } = over;
  const meeting = omit(
    meetingDetailRaw({ proxyAllowed: 1, proxyDeadlineAt: '2026-11-29T05:30:00.000Z', ...rest }),
    ['eligibleCount'],
  );
  return {
    meeting,
    agenda: agenda ?? [agendaItemRaw()],
    me: myAttendee ??
      me ?? {
        ...attendeeRaw({
          rsvp: 'YES',
          attendance: 'NOT_MARKED',
          attendanceMode: null,
          attendanceSource: null,
        }),
        checkedInAt: null,
        proxy: {
          status: 'NONE',
          holder: null,
          fileId: null,
          submittedAt: null,
          verifiedAt: null,
          rejectReason: null,
        },
      },
    notice: notice ?? { documentId: meeting.noticeDocumentId, downloadUrl: null },
    minutes: minutes ?? null,
    resolutions: resolutions ?? [],
  };
};
/** `GET /me/polls/:id` (README 3.3): `{ poll, myRow, hasVoted, myChoiceOptionIds, canVote, needsReauth, results }`. */
export const myPollDetailRaw = (over: Over = {}) => {
  const {
    hasVoted = false,
    myChoiceOptionIds = null,
    needsReauth = false,
    results = null,
    myState = 'ELIGIBLE',
    myCastAt = null,
    myIneligibleReason = null,
    proxyStatus = 'NONE',
    canVote,
    ...rest
  } = over;
  const poll = pollDetailRaw(rest);
  return {
    poll,
    myRow: { id: 9901, voterKey: 'U3302', state: myState, myIneligibleReason, castAt: myCastAt, proxyStatus },
    hasVoted,
    myChoiceOptionIds,
    canVote: canVote ?? (poll.status === 'OPEN' && myState === 'ELIGIBLE'),
    needsReauth,
    results,
  };
};
/** `GET /me/elections/:id` (README 3.4): `{ election, myRow, …, mySponsorRequests, myNomination, results }`. */
export const myElectionDetailRaw = (over: Over = {}) => {
  const {
    canVote = true,
    hasVoted = false,
    needsReauth = false,
    candidates = [
      candidateRaw({ id: 310, candidateName: 'Amit Desai', seatCategoryKey: 'GENERAL', status: 'ACCEPTED' }),
      candidateRaw({ status: 'ACCEPTED' }),
      candidateRaw({ id: 302, candidateName: 'Neha Kapoor', status: 'ACCEPTED' }),
      candidateRaw({ id: 303, candidateName: 'Sonal Gupta', status: 'ACCEPTED' }),
    ],
    myNomination = null,
    consentRequests,
    mySponsorRequests,
    myState = 'ELIGIBLE',
    myIneligibleReason = null,
    myCastAt = null,
    proxyStatus = 'NONE',
    results = null,
    ...rest
  } = over;
  const election = omit(electionDetailRaw({ status: 'POLLING', isReturningOfficer: false, ...rest }), [
    'rollHash',
    'isOfficer',
  ]);
  return {
    election,
    myRow: { id: 8801, voterKey: 'U3302', state: myState, myIneligibleReason, castAt: myCastAt, proxyStatus },
    hasVoted,
    canVote,
    needsReauth,
    candidates,
    mySponsorRequests: mySponsorRequests ??
      consentRequests ?? [
        {
          candidateId: 301,
          candidateName: 'Kavita Rao',
          seatCategoryKey: 'WOMEN',
          seatCategoryLabel: 'Women',
          role: 'SECONDER',
          consent: 'PENDING',
        },
      ],
    myNomination,
    results,
  };
};
export const governanceHomeRaw = (over: object = {}) => ({
  upcomingMeetings: [
    {
      id: 41,
      title: 'Annual general meeting 2026',
      meetingType: 'AGM',
      scheduledStartAt: '2026-11-30T05:30:00.000Z',
      mode: 'HYBRID',
      myRsvp: 'YES',
    },
  ],
  openPolls: [
    {
      id: 55,
      title: 'CCTV upgrade for the parking level',
      closesAt: '2026-12-08T12:30:00.000Z',
      hasVoted: 0,
    },
  ],
  election: {
    id: 12,
    title: 'Managing committee election 2027',
    status: 'NOMINATIONS_OPEN',
    nextDeadlineAt: TIMELINE.nominationsCloseAt,
    canVote: false,
    hasVoted: false,
  },
  latestResolutions: [
    {
      resolutionNo: 'RES/2026-27/000003',
      text: 'Resolved that the audited accounts for 2025-26 be adopted.',
      status: 'PASSED',
      decidedAt: '2026-11-30T06:40:00.000Z',
    },
  ],
  myActionItems: [],
  ...over,
});
