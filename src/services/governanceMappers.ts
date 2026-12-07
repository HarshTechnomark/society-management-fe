/**
 * Module 22 mappers: raw API shapes of meetings, agenda, attendees, resolutions, minutes, action items, polls,
 * elections and the resident `/me` views → the typed shapes of `@/types/governance`.
 *
 * They accept the likely field variants until the BE RESPONSE CONTRACT settles them: nested objects or flat ids and
 * names (`presenter` or `presenterUserId` + `presenterName`), 0/1 switches, JSON columns as objects or strings,
 * `items` or a bare array, `proxyStatus` flat columns or a nested `proxy` block. Fix a field name here, never in a
 * screen.
 */
import type {
  ActionItem,
  AdjournResult,
  AdminPersonPick,
  Agenda,
  AgendaItem,
  Attendee,
  AttendanceResult,
  AttendeesAddResult,
  CandidateRules,
  Candidate,
  CastResult,
  CheckInResult,
  ConsentRequest,
  CountCategory,
  DeclareResult,
  DownloadUrl,
  ElectedSeat,
  Election,
  ElectionCount,
  ElectionDetail,
  ElectionResults,
  ElectionRoll,
  ElectionRollRow,
  EligibilityRules,
  Erratum,
  GovernanceHome,
  HomeElection,
  HomeMeeting,
  HomePoll,
  HomeResolution,
  IdName,
  JoinResult,
  Meeting,
  MeetingCreated,
  MeetingDetail,
  Minutes,
  MyElection,
  MyElectionDetail,
  MyMeeting,
  MyMeetingDetail,
  MyPoll,
  MyPollDetail,
  OptionResult,
  Poll,
  PollDetail,
  PollOption,
  PollResults,
  PollRoll,
  PollRollRow,
  PersonPick,
  ProxyInfo,
  Quorum,
  QuorumRule,
  Resolution,
  RollPreview,
  RollRefreshResult,
  SeatCategory,
  StatusResult,
  TieBreak,
  Turnout,
  VenueQr,
  VoterRules,
  RsvpResult,
  ElectionSponsor,
} from '@/types/governance';
import { arr, bool, num, numOrNull, obj, str, strOrNull } from './visitorsMappers';

type Obj = Record<string, unknown>;
const as = <T extends string>(v: unknown, d: T): T => str(v, d) as T;
const asOrNull = <T extends string>(v: unknown): T | null => strOrNull(v) as T | null;
const has = (v: unknown) => v != null && typeof v === 'object';
/** A JSON column may arrive parsed or as its text. */
export function json(v: unknown): unknown {
  if (typeof v !== 'string') return v;
  try {
    return JSON.parse(v);
  } catch {
    return null;
  }
}
/** `[1,2]`, `"1,2"` or `"[1,2]"` → numbers. */
export const numList = (v: unknown): number[] => {
  const j = json(v);
  const list = Array.isArray(j) ? j : typeof v === 'string' && v ? v.split(',') : [];
  return list.map(x => Number(x)).filter(n => Number.isFinite(n));
};
/** `{ items: [...] }`, `{ rows: [...] }` or a bare array. */
export const listOf = (v: unknown): unknown[] =>
  Array.isArray(v) ? v : arr(obj(v).items ?? obj(v).rows ?? obj(v).data);
/** Today in the society time zone (IST, BR-22-82 keeps the server as judge). */
export const societyToday = (now = Date.now()) => new Date(now + 330 * 60_000).toISOString().slice(0, 10);

/** `{ id, name }` from a nested object, or from a flat id plus a name column. */
export function idName(v: unknown, flatId?: unknown, flatName?: unknown): IdName | null {
  if (has(v)) {
    const o = obj(v);
    return {
      id: num(o.id ?? o.userId ?? o.attendeeId ?? o.voteId),
      name: str(o.name ?? o.fullName ?? o.personName ?? o.displayName),
    };
  }
  if (flatId == null || flatId === '') return null;
  return { id: num(flatId), name: str(flatName) };
}
export function mapDownloadUrl(raw: unknown): DownloadUrl {
  const r = obj(raw);
  return { url: str(r.url ?? r.downloadUrl), expiresAt: strOrNull(r.expiresAt) };
}
export function mapStatusResult<S extends string>(raw: unknown): StatusResult<S> {
  const r = obj(raw);
  return { id: num(r.id), status: str(r.status) as S, version: num(r.version, 1) };
}
export function mapProxy(raw: unknown): ProxyInfo {
  const r = obj(raw);
  const p = has(r.proxy) ? obj(r.proxy) : r;
  const holder = has(p.holder) ? obj(p.holder) : has(r.proxyHolder) ? obj(r.proxyHolder) : {};
  return {
    status: as(p.status ?? p.proxyStatus ?? r.proxyStatus, 'NONE'),
    holderId: numOrNull(
      holder.id ??
        holder.attendeeId ??
        holder.voteId ??
        p.holderId ??
        p.proxyHolderAttendeeId ??
        p.proxyHolderVoterId ??
        p.holderUserId,
    ),
    holderName: strOrNull(holder.name ?? holder.personName ?? p.holderName ?? p.proxyHolderName),
    fileId: numOrNull(p.fileId ?? p.proxyFileId),
    submittedAt: strOrNull(p.submittedAt ?? p.proxySubmittedAt),
    verifiedAt: strOrNull(p.verifiedAt ?? p.proxyVerifiedAt),
    rejectReason: strOrNull(p.rejectReason ?? p.proxyRejectReason),
  };
}
const mapProxyOrNull = (v: unknown): ProxyInfo | null => (has(v) ? mapProxy({ proxy: v }) : null);
export function mapQuorumRule(v: unknown): QuorumRule | null {
  const j = json(v);
  if (!has(j)) return null;
  const o = obj(j);
  return { rule: str(o.rule), fractionBp: numOrNull(o.fractionBp), fixed: numOrNull(o.fixed) };
}

// ---------------------------------------------------------------- meetings (8.2)

export function mapMeeting(raw: unknown): Meeting {
  const r = obj(raw);
  return {
    id: num(r.id),
    meetingNo: strOrNull(r.meetingNo),
    meetingType: as(r.meetingType ?? r.type, 'COMMITTEE'),
    title: str(r.title),
    mode: as(r.mode, 'IN_PERSON'),
    venue: strOrNull(r.venue),
    scheduledStartAt: str(r.scheduledStartAt ?? r.startAt),
    scheduledEndAt: strOrNull(r.scheduledEndAt ?? r.endAt),
    status: as(r.status, 'DRAFT'),
    inviteeScope: as(r.inviteeScope, 'COMMITTEE'),
    countBasis: as(r.countBasis, 'MEMBER'),
    financialYear: str(r.financialYear),
    minutesStatus: as(r.minutesStatus ?? obj(r.minutes).status, 'NOT_STARTED'),
    parentMeetingId: numOrNull(r.parentMeetingId ?? obj(r.parent).id),
    agendaCount: numOrNull(r.agendaCount ?? r.agendaItemCount),
    inviteeCount: numOrNull(r.inviteeCount ?? r.attendeeCount),
    version: num(r.version, 1),
  };
}
export function mapMeetingDetail(raw: unknown): MeetingDetail {
  const r = obj(raw);
  return {
    ...mapMeeting(raw),
    description: strOrNull(r.description),
    onlineLink: strOrNull(r.onlineLink),
    agendaTemplate: as(r.agendaTemplate, 'NONE'),
    agendaRevision: num(r.agendaRevision),
    quorumRule: mapQuorumRule(r.quorumRule),
    noticeDaysRequired: numOrNull(r.noticeDaysRequired),
    shortNoticeReason: strOrNull(r.shortNoticeReason),
    noticePublishedAt: strOrNull(r.noticePublishedAt),
    noticeId: numOrNull(r.noticeId),
    noticeDocumentId: numOrNull(r.noticeDocumentId),
    startedAt: strOrNull(r.startedAt),
    closedAt: strOrNull(r.closedAt),
    adjournedAt: strOrNull(r.adjournedAt),
    cancelledAt: strOrNull(r.cancelledAt),
    adjournReason: strOrNull(r.adjournReason),
    cancelReason: strOrNull(r.cancelReason),
    eligibleCount: numOrNull(r.eligibleCount),
    quorumRequired: numOrNull(r.quorumRequired),
    quorumReachedAt: strOrNull(r.quorumReachedAt),
    minutesDueBy: strOrNull(r.minutesDueBy ?? obj(r.minutes).dueBy),
    childMeetingId: numOrNull(r.childMeetingId ?? obj(r.child).id ?? obj(r.continuation).id),
    earliestValidDate: strOrNull(r.earliestValidDate ?? r.earliestDate),
    rsvpCounts: {
      PENDING: num(obj(r.rsvpCounts).PENDING),
      YES: num(obj(r.rsvpCounts).YES),
      NO: num(obj(r.rsvpCounts).NO),
      MAYBE: num(obj(r.rsvpCounts).MAYBE),
    },
    createdBy: idName(r.createdBy, null),
    createdAt: strOrNull(r.createdAt),
    updatedAt: strOrNull(r.updatedAt),
  };
}
export function mapMeetingCreated(raw: unknown): MeetingCreated {
  const m = mapMeeting(raw);
  return {
    id: m.id,
    meetingNo: m.meetingNo,
    status: m.status,
    meetingType: m.meetingType,
    inviteeScope: m.inviteeScope,
    countBasis: m.countBasis,
    financialYear: m.financialYear,
    version: m.version,
  };
}
export function mapAdjourn(raw: unknown): AdjournResult {
  const r = obj(raw);
  const m = has(r.meeting) ? obj(r.meeting) : r;
  return {
    id: num(m.id),
    status: as(m.status, 'ADJOURNED'),
    version: num(m.version, 1),
    childMeetingId: numOrNull(
      r.childMeetingId ??
        obj(r.child).id ??
        obj(r.childMeeting).id ??
        obj(r.continuation).id ??
        m.childMeetingId ??
        obj(m.child).id,
    ),
  };
}

// ---------------------------------------------------------------- agenda, attendees, quorum (8.3)

export function mapAgendaItem(raw: unknown): AgendaItem {
  const r = obj(raw);
  return {
    id: num(r.id),
    meetingId: num(r.meetingId),
    kind: as(r.kind, 'AGENDA'),
    seq: num(r.seq),
    title: str(r.title),
    description: strOrNull(r.description),
    presenter: idName(r.presenter, r.presenterUserId, r.presenterName),
    notes: strOrNull(r.notes),
    outcome: as(r.outcome, 'PENDING'),
    requiresResolution: bool(r.requiresResolution),
    resolutionKind: asOrNull(r.resolutionKind),
    draftResolutionText: strOrNull(r.draftResolutionText),
    addedAfterPublish: bool(r.addedAfterPublish),
    attachmentFileIds: numList(r.attachmentFileIds ?? arr(r.attachments).map(a => obj(a).id)),
    attachments: arr(r.attachments).map(a => {
      const o = obj(a);
      return {
        id: num(o.id ?? o.fileId),
        name: strOrNull(o.name ?? o.originalName),
        contentType: strOrNull(o.contentType ?? o.mimeType),
      };
    }),
    durationMinutes: numOrNull(r.durationMinutes),
    resolutionId: numOrNull(r.resolutionId ?? obj(r.resolution).id),
    pollId: numOrNull(r.pollId ?? obj(r.poll).id),
    version: num(r.version, 1),
  };
}
export function mapAgenda(raw: unknown): Agenda {
  const r = obj(raw);
  // `{ items, actionItems }`, or one list with `kind`.
  const all = Array.isArray(raw) ? raw : listOf(r.items ?? r.agenda ?? r.agendaItems);
  const actions = r.actionItems != null ? listOf(r.actionItems) : [];
  const agenda = all.filter(x => str(obj(x).kind, 'AGENDA') === 'AGENDA');
  const flatActions = all.filter(x => str(obj(x).kind) === 'ACTION');
  return {
    items: agenda.map(mapAgendaItem).sort((a, b) => a.seq - b.seq),
    actionItems: [...actions, ...flatActions].map(x => mapActionItem(x)),
    agendaRevision: num(r.agendaRevision),
  };
}

export function mapAttendee(raw: unknown): Attendee {
  const r = obj(raw);
  const unit = obj(r.unit);
  const user = obj(r.user);
  return {
    id: num(r.id),
    userId: num(r.userId ?? user.id),
    unitId: numOrNull(r.unitId ?? unit.id),
    unitLabel: strOrNull(r.unitLabel ?? unit.label ?? unit.unitLabel ?? unit.unitNo),
    personName: str(r.personName ?? r.name ?? user.name),
    capacity: as(r.capacity, 'OWNER'),
    hasVote: r.hasVote == null ? true : bool(r.hasVote),
    rsvp: as(r.rsvp, 'PENDING'),
    rsvpAt: strOrNull(r.rsvpAt),
    attendance: as(r.attendance, 'NOT_MARKED'),
    attendanceMode: asOrNull(r.attendanceMode),
    attendanceSource: asOrNull(r.attendanceSource),
    checkedInAt: strOrNull(r.checkedInAt),
    countsForQuorum: bool(r.countsForQuorum),
    proxy: mapProxy(r),
    version: num(r.version, 1),
  };
}
export function mapQuorum(raw: unknown): Quorum {
  const r = obj(raw);
  const required = num(r.quorumRequired ?? r.required);
  const present = num(r.presentCount ?? r.present);
  return {
    countBasis: as(r.countBasis, 'MEMBER'),
    eligibleCount: num(r.eligibleCount ?? r.eligible),
    quorumRequired: required,
    presentCount: present,
    reached: r.reached == null ? required > 0 && present >= required : bool(r.reached),
    reachedAt: strOrNull(r.reachedAt ?? r.quorumReachedAt),
  };
}
/** `{ attendees: AttendeeView[] (changed rows), quorum }`. */
export function mapAttendanceResult(raw: unknown): AttendanceResult {
  const r = obj(raw);
  const attendees = arr(r.attendees ?? r.items).map(mapAttendee);
  return {
    updated: r.updated != null || r.count != null ? num(r.updated ?? r.count) : attendees.length,
    attendees,
    quorum: has(r.quorum) ? mapQuorum(r.quorum) : null,
  };
}
/** `{ added: AttendeeView[], skipped: [{ userId, reason }] }` (a bare list counts as all added). */
export function mapAttendeesAdd(raw: unknown): AttendeesAddResult {
  const r = obj(raw);
  return {
    added: (Array.isArray(raw) ? raw : arr(r.added)).map(mapAttendee),
    skipped: arr(r.skipped).map(x => ({ userId: num(obj(x).userId), reason: str(obj(x).reason) })),
  };
}
export function mapVenueQr(raw: unknown): VenueQr {
  const r = obj(raw);
  return { token: str(r.token), validUntil: str(r.validUntil ?? r.expiresAt), url: str(r.url) };
}

// ---------------------------------------------------------------- resolutions (8.4)

export function mapResolution(raw: unknown): Resolution {
  const r = obj(raw);
  const meeting = obj(r.meeting);
  const link = obj(r.link ?? r.linkedEntity);
  return {
    id: num(r.id),
    meetingId: num(r.meetingId ?? meeting.id),
    meetingNo: strOrNull(r.meetingNo ?? meeting.meetingNo),
    meetingTitle: strOrNull(r.meetingTitle ?? meeting.title),
    agendaItemId: numOrNull(r.agendaItemId),
    resolutionNo: str(r.resolutionNo),
    resolutionKind: as(r.resolutionKind ?? r.kind, 'ORDINARY'),
    text: str(r.text),
    proposer: idName(r.proposer, r.proposerAttendeeId, r.proposerName),
    seconder: idName(r.seconder, r.seconderAttendeeId, r.seconderName),
    voteSource: as(r.voteSource, 'MANUAL'),
    pollId: numOrNull(r.pollId),
    votesFor: num(r.votesFor),
    votesAgainst: num(r.votesAgainst),
    votesAbstain: num(r.votesAbstain),
    votingPresent: num(r.votingPresent),
    castingVote: asOrNull(r.castingVote),
    status: as(r.status, 'PASSED'),
    withdrawReason: strOrNull(r.withdrawReason),
    decidedAt: str(r.decidedAt),
    linkedEntityType: asOrNull(r.linkedEntityType ?? link.type),
    linkedEntityId: numOrNull(r.linkedEntityId ?? link.id),
    amountPaise: numOrNull(r.amountPaise),
    isLocked: bool(r.isLocked),
    version: num(r.version, 1),
  };
}

// ---------------------------------------------------------------- minutes and action items (8.5)

export function mapErratum(raw: unknown): Erratum {
  const r = obj(raw);
  return { at: str(r.at ?? r.createdAt), by: idName(r.by, r.byUserId ?? r.by, r.byName), text: str(r.text) };
}
export function mapMinutes(raw: unknown): Minutes {
  const r = obj(raw);
  return {
    status: as(r.status ?? r.minutesStatus, 'NOT_STARTED'),
    text: strOrNull(r.text ?? r.minutesText),
    approvedAt: strOrNull(r.approvedAt ?? r.minutesApprovedAt),
    approvedBy: idName(r.approvedBy, r.minutesApprovedBy ?? r.approvedById, r.approvedByName),
    contentHash: strOrNull(r.contentHash ?? r.minutesContentHash),
    errata: arr(json(r.errata ?? r.minutesErrata)).map(mapErratum),
    documentId: numOrNull(r.documentId ?? r.minutesDocumentId),
    dueBy: strOrNull(r.dueBy ?? r.minutesDueBy),
    approvalRequestId: numOrNull(r.approvalRequestId ?? r.minutesApprovalRequestId),
    returnComment: strOrNull(r.returnComment),
    version: num(r.version, 1),
  };
}
export function mapActionItem(raw: unknown, today = societyToday()): ActionItem {
  const r = obj(raw);
  const meeting = obj(r.meeting);
  const status = as<ActionItem['status']>(r.status ?? r.actionStatus, 'OPEN');
  const dueDate = str(r.dueDate);
  const open = status === 'OPEN' || status === 'IN_PROGRESS';
  return {
    id: num(r.id),
    meetingId: num(r.meetingId ?? meeting.id),
    meetingNo: strOrNull(r.meetingNo ?? meeting.meetingNo),
    meetingTitle: strOrNull(r.meetingTitle ?? meeting.title),
    parentItemId: numOrNull(r.parentItemId),
    title: str(r.title),
    owner: idName(r.owner, r.ownerUserId, r.ownerName),
    dueDate,
    status,
    completedAt: strOrNull(r.completedAt),
    completionNote: strOrNull(r.completionNote),
    cancelReason: strOrNull(r.cancelReason),
    escalatedAt: strOrNull(r.escalatedAt),
    isOverdue:
      (r.isOverdue ?? r.overdue) != null
        ? bool(r.isOverdue ?? r.overdue)
        : open && !!dueDate && dueDate < today,
    version: num(r.version, 1),
  };
}

// ---------------------------------------------------------------- polls (8.6)

export function mapPollOption(raw: unknown): PollOption {
  const r = obj(raw);
  return {
    id: num(r.id),
    seq: num(r.seq),
    label: str(r.label),
    isAbstain: bool(r.isAbstain),
    isPassOption: bool(r.isPassOption),
  };
}
export function mapEligibilityRules(v: unknown): EligibilityRules | null {
  const j = json(v);
  if (!has(j)) return null;
  const o = obj(j);
  return { duesCleared: bool(o.duesCleared), maxDuesPaise: num(o.maxDuesPaise) };
}
export function mapPoll(raw: unknown): Poll {
  const r = obj(raw);
  return {
    id: num(r.id),
    title: str(r.title),
    pollKind: as(r.pollKind, 'INFORMAL'),
    choiceType: as(r.choiceType, 'SINGLE'),
    audience: as(r.audience, 'OWNERS'),
    voteBasis: as(r.voteBasis, 'UNIT'),
    isAnonymous: bool(r.isAnonymous),
    resultVisibility: as(r.resultVisibility, 'AFTER_CLOSE'),
    passRule: as(r.passRule, 'NONE'),
    status: as(r.status, 'DRAFT'),
    opensAt: strOrNull(r.opensAt),
    closesAt: strOrNull(r.closesAt),
    eligibleCount: num(r.eligibleCount ?? obj(r.turnout).eligible),
    ballotsCast: num(r.ballotsCast ?? obj(r.turnout).voted),
    outcome: asOrNull(r.outcome),
    meetingId: numOrNull(r.meetingId),
    agendaItemId: numOrNull(r.agendaItemId),
    version: num(r.version, 1),
  };
}
export function mapPollDetail(raw: unknown): PollDetail {
  const r = obj(raw);
  const single = str(r.choiceType, 'SINGLE') === 'SINGLE';
  return {
    ...mapPoll(raw),
    description: strOrNull(r.description),
    minChoices: single ? 1 : num(r.minChoices, 1),
    maxChoices: single ? 1 : num(r.maxChoices, 1),
    buildingIds: numList(r.buildingIds),
    allowVoteChange: bool(r.allowVoteChange),
    resultsPublishedAt: strOrNull(r.resultsPublishedAt),
    eligibilityRules: mapEligibilityRules(r.eligibilityRules),
    minParticipationBp: numOrNull(r.minParticipationBp),
    proxyAllowed: bool(r.proxyAllowed),
    options: arr(r.options)
      .map(mapPollOption)
      .sort((a, b) => a.seq - b.seq),
    openedAt: strOrNull(r.openedAt),
    closedAt: strOrNull(r.closedAt),
    cancelledAt: strOrNull(r.cancelledAt),
    cancelReason: strOrNull(r.cancelReason),
    rollFrozenAt: strOrNull(r.rollFrozenAt),
    rollHash: strOrNull(r.rollHash),
    resultHash: strOrNull(r.resultHash),
    fewBallots: bool(r.fewBallots),
    integrityStatus: asOrNull(r.integrityStatus),
    createdAt: strOrNull(r.createdAt),
  };
}
export function mapRollPreview(raw: unknown): RollPreview {
  const r = obj(raw);
  const i = obj(r.ineligible);
  return {
    eligible: num(r.eligible ?? r.eligibleCount),
    ineligible: {
      DUES: num(i.DUES ?? i.dues),
      NO_LOGIN: num(i.NO_LOGIN ?? i.noLogin),
      OWNERSHIP_ENDED: num(i.OWNERSHIP_ENDED),
    },
  };
}
export function mapTurnout(raw: unknown): Turnout {
  const r = obj(raw);
  return { eligible: num(r.eligible ?? r.eligibleCount), voted: num(r.voted ?? r.ballotsCast) };
}
export function mapPollRollRow(raw: unknown): PollRollRow {
  const r = obj(raw);
  const unit = obj(r.unit);
  return {
    id: num(r.id ?? r.voteId),
    voterKey: str(r.voterKey),
    unitLabel: strOrNull(r.unitLabel ?? unit.label ?? unit.unitLabel),
    personName: strOrNull(r.personName ?? r.name ?? obj(r.user).name),
    state: as(r.state, 'ELIGIBLE'),
    eligibleAs: as(r.eligibleAs, 'OWNER'),
    ineligibleReason: asOrNull(r.ineligibleReason),
    castAt: strOrNull(r.castAt),
    castChannel: asOrNull(r.castChannel),
    proxy: mapProxy(r),
  };
}
type Page = PollRoll['pagination'];
/**
 * A roll answer as the whole envelope: `data[]` with `turnout` and `pagination` beside it, or `data` holding
 * `{ items, turnout }` → one raw `{ items, turnout, pagination }`.
 */
export function rollEnvelope(env: Record<string, unknown>): Obj {
  const data = env.data;
  const meta = obj(env.meta);
  if (Array.isArray(data))
    return {
      items: data,
      turnout: env.turnout ?? meta.turnout,
      pagination: env.pagination ?? meta.pagination,
    };
  const d = obj(data);
  return { ...d, pagination: d.pagination ?? env.pagination ?? meta.pagination };
}
export function mapPollRoll(raw: unknown, pagination?: Page): PollRoll {
  const r = obj(raw);
  const rows = listOf(Array.isArray(raw) ? raw : (r.items ?? r.rows ?? r.roll));
  return {
    items: rows.map(mapPollRollRow),
    turnout: has(r.turnout) ? mapTurnout(r.turnout) : mapTurnout({ eligible: 0, voted: 0 }),
    pagination: (has(r.pagination) ? (r.pagination as Page) : undefined) ?? pagination,
  };
}
export function mapOptionResult(raw: unknown, ballots = 0): OptionResult {
  const r = obj(raw);
  const count = num(r.voteCount ?? r.votes ?? r.count);
  return {
    id: num(r.id ?? r.optionId),
    label: str(r.label),
    voteCount: count,
    percent:
      r.percent != null ? Number(r.percent) : ballots > 0 ? Math.round((count * 10000) / ballots) / 100 : 0,
    isAbstain: bool(r.isAbstain),
    isPassOption: bool(r.isPassOption),
  };
}
export function mapPollResults(raw: unknown): PollResults {
  const r = obj(raw);
  const ballots = num(r.ballotsCast);
  return {
    status: as(r.status, 'CLOSED'),
    outcome: asOrNull(r.outcome),
    ballotsCast: ballots,
    eligibleCount: num(r.eligibleCount),
    options: arr(r.options ?? r.tally).map(o => mapOptionResult(o, ballots)),
    fewBallots: bool(r.fewBallots),
    resultHash: strOrNull(r.resultHash),
    resultsPublishedAt: strOrNull(r.resultsPublishedAt),
  };
}

// ---------------------------------------------------------------- elections (8.7)

export function mapSeatCategories(v: unknown): SeatCategory[] {
  return arr(json(v)).map(x => {
    const o = obj(x);
    return { key: str(o.key), label: str(o.label, str(o.key)), seats: num(o.seats) };
  });
}
export function mapVoterRules(v: unknown): VoterRules {
  const o = obj(json(v));
  return {
    audience: as(o.audience, 'OWNERS'),
    voteBasis: as(o.voteBasis, 'UNIT'),
    duesCleared: bool(o.duesCleared),
    maxDuesPaise: num(o.maxDuesPaise),
  };
}
export function mapCandidateRules(v: unknown): CandidateRules {
  const o = obj(json(v));
  return {
    ownersOnly: o.ownersOnly == null ? true : bool(o.ownersOnly),
    duesCleared: bool(o.duesCleared),
    maxDuesPaise: num(o.maxDuesPaise),
    minOwnershipMonths: num(o.minOwnershipMonths),
    onePerFlat: bool(o.onePerFlat),
    residingOnly: bool(o.residingOnly),
  };
}
const timeline = (r: Obj) => {
  const t = has(r.timeline) ? obj(r.timeline) : r;
  return {
    nominationsOpenAt: str(t.nominationsOpenAt),
    nominationsCloseAt: str(t.nominationsCloseAt),
    scrutinyEndsAt: str(t.scrutinyEndsAt),
    withdrawalDeadlineAt: str(t.withdrawalDeadlineAt),
    pollingOpensAt: str(t.pollingOpensAt),
    pollingClosesAt: str(t.pollingClosesAt),
  };
};
export function mapElection(raw: unknown): Election {
  const r = obj(raw);
  return {
    id: num(r.id),
    title: str(r.title),
    status: as(r.status, 'DRAFT'),
    totalSeats: num(r.totalSeats),
    returningOfficer: idName(r.returningOfficer, r.returningOfficerUserId, r.returningOfficerName),
    eligibleCount: num(r.eligibleCount),
    ballotsCast: num(r.ballotsCast),
    isUnopposed: bool(r.isUnopposed),
    resultsDeclaredAt: strOrNull(r.resultsDeclaredAt),
    version: num(r.version, 1),
    ...timeline(r),
  };
}
export function mapTieBreaks(v: unknown): TieBreak[] {
  const j = json(v);
  const list = Array.isArray(j) ? j : has(j) ? (obj(j).draws != null ? arr(obj(j).draws) : [j]) : [];
  return list.map(x => {
    const o = obj(x);
    return {
      categoryKey: str(o.categoryKey ?? o.seatCategoryKey),
      witnessName: str(o.witnessName ?? o.witness),
      drawnAt: strOrNull(o.drawnAt ?? o.at),
      by: idName(o.by, o.byUserId, o.byName),
      candidateIds: numList(o.candidateIds),
      order: numList(o.order ?? o.result ?? o.candidateIds),
    };
  });
}
export function mapElectedSeat(raw: unknown): ElectedSeat {
  const r = obj(raw);
  return {
    seatCategoryKey: str(r.seatCategoryKey ?? r.categoryKey),
    candidateId: num(r.candidateId ?? r.id),
    userId: num(r.userId),
    name: str(r.name ?? r.candidateName),
    voteCount: numOrNull(r.voteCount),
    rank: numOrNull(r.rank ?? r.finalRank),
  };
}
/** `resultSummary` is a list, or `{ <category>: [winners] }`. */
function mapResultSummary(v: unknown): ElectedSeat[] {
  const j = json(v);
  if (Array.isArray(j)) return j.map(mapElectedSeat);
  if (!has(j)) return [];
  const o = obj(j);
  if (o.elected != null) return arr(o.elected).map(mapElectedSeat);
  return Object.entries(o).flatMap(([key, list]) =>
    arr(list).map(x => mapElectedSeat({ seatCategoryKey: key, ...obj(x) })),
  );
}
export function mapElectionDetail(raw: unknown): ElectionDetail {
  const r = obj(raw);
  const voterRules = mapVoterRules(r.voterRules);
  return {
    ...mapElection(raw),
    description: strOrNull(r.description),
    seatCategories: mapSeatCategories(r.seatCategories),
    voterRules,
    candidateRules: mapCandidateRules(r.candidateRules),
    voteBasis: as(r.voteBasis ?? voterRules.voteBasis, 'UNIT'),
    proxyAllowed: bool(r.proxyAllowed),
    termStartDate: strOrNull(r.termStartDate),
    termEndDate: strOrNull(r.termEndDate),
    announcedAt: strOrNull(r.announcedAt),
    rollFrozenAt: strOrNull(r.rollFrozenAt),
    rollHash: strOrNull(r.rollHash),
    blankBallots: num(r.blankBallots),
    countFinalisedAt: strOrNull(r.countFinalisedAt),
    resultHash: strOrNull(r.resultHash),
    tieBreaks: mapTieBreaks(r.tieBreaks ?? r.tieBreakJson),
    resultSummary: mapResultSummary(r.resultSummary),
    committeeTermId: numOrNull(r.committeeTermId),
    noticeId: numOrNull(r.noticeId),
    cancelReason: strOrNull(r.cancelReason),
    cancelledAt: strOrNull(r.cancelledAt),
    isOfficer: bool(r.isOfficer ?? r.isReturningOfficer),
    integrityStatus: asOrNull(r.integrityStatus),
  };
}
export function mapElectionRollRow(raw: unknown): ElectionRollRow {
  const r = obj(raw);
  const unit = obj(r.unit);
  return {
    id: num(r.id ?? r.voteId),
    voterKey: str(r.voterKey),
    unitId: num(r.unitId ?? unit.id),
    unitLabel: strOrNull(r.unitLabel ?? unit.label ?? unit.unitLabel),
    personName: strOrNull(r.personName ?? r.name ?? obj(r.user).name),
    eligibleAs: as(r.eligibleAs, 'OWNER'),
    state: as(r.state, 'ELIGIBLE'),
    ineligibleReason: asOrNull(r.ineligibleReason),
    rollNote: strOrNull(r.rollNote),
    castAt: strOrNull(r.castAt),
    castChannel: asOrNull(r.castChannel),
    proxy: mapProxy(r),
    version: num(r.version, 1),
  };
}
export function mapElectionRoll(raw: unknown, pagination?: Page): ElectionRoll {
  const r = obj(raw);
  const rows = listOf(Array.isArray(raw) ? raw : (r.items ?? r.rows ?? r.roll));
  return {
    items: rows.map(mapElectionRollRow),
    turnout: has(r.turnout) ? mapTurnout(r.turnout) : mapTurnout({ eligible: 0, voted: 0 }),
    pagination: (has(r.pagination) ? (r.pagination as Page) : undefined) ?? pagination,
  };
}
/** `POST …/officer/roll/refresh`: counts and the new hash, not roll rows. */
export function mapRollRefresh(raw: unknown): RollRefreshResult {
  const r = obj(raw);
  const i = r.ineligible;
  return {
    eligible: num(r.eligible),
    ineligible: has(i) ? Object.values(obj(i)).reduce<number>((n, v) => n + num(v), 0) : num(i),
    added: num(r.added),
    removed: num(r.removed),
    rollHash: strOrNull(r.rollHash),
  };
}
export function mapCandidate(raw: unknown): Candidate {
  const r = obj(raw);
  const unit = obj(r.unit);
  return {
    id: num(r.id),
    electionId: num(r.electionId),
    userId: num(r.userId ?? obj(r.user).id),
    unitId: num(r.unitId ?? unit.id),
    unitLabel: strOrNull(r.unitLabel ?? unit.label ?? unit.unitLabel),
    candidateName: str(r.candidateName ?? r.name),
    seatCategoryKey: str(r.seatCategoryKey ?? r.categoryKey, 'GENERAL'),
    status: as(r.status, 'SUBMITTED'),
    proposer: idName(r.proposer, r.proposerUserId ?? r.proposerVoteId, r.proposerName),
    seconder: idName(r.seconder, r.seconderUserId ?? r.seconderVoteId, r.seconderName),
    proposerConsent: as(r.proposerConsent ?? obj(r.proposer).consent, 'PENDING'),
    seconderConsent: as(r.seconderConsent ?? obj(r.seconder).consent, 'PENDING'),
    filedBy: as(r.filedBy, 'SELF'),
    formFileId: numOrNull(r.formFileId),
    manifesto: strOrNull(r.manifesto),
    photoFileId: numOrNull(r.photoFileId),
    rejectReason: strOrNull(r.rejectReason),
    eligibilityCheck: has(r.eligibilityCheck) ? obj(r.eligibilityCheck) : null,
    scrutinisedAt: strOrNull(r.scrutinisedAt),
    withdrawnAt: strOrNull(r.withdrawnAt),
    voteCount: numOrNull(r.voteCount),
    finalRank: numOrNull(r.finalRank ?? r.rank),
    tieFlag: bool(r.tieFlag),
    drawOrder: numOrNull(r.drawOrder),
    version: num(r.version, 1),
  };
}
export function mapCountCategory(raw: unknown): CountCategory {
  const r = obj(raw);
  const candidates = arr(r.candidates ?? r.ranked).map(x => {
    const o = obj(x);
    return {
      candidateId: num(o.candidateId ?? o.id),
      name: str(o.name ?? o.candidateName),
      voteCount: num(o.voteCount),
      rank: num(o.rank ?? o.finalRank),
      tieFlag: bool(o.tieFlag),
    };
  });
  return {
    categoryKey: str(r.categoryKey ?? r.seatCategoryKey ?? r.key),
    label: str(r.label, str(r.categoryKey ?? r.key)),
    seats: num(r.seats),
    candidates,
    contested: r.contested != null ? bool(r.contested) : candidates.length > num(r.seats),
    tiePending: r.tiePending != null ? bool(r.tiePending) : bool(r.hasTie) || candidates.some(c => c.tieFlag),
  };
}
export function mapElectionCount(raw: unknown): ElectionCount {
  const r = obj(raw);
  const categories = arr(r.categories ?? r.tally).map(mapCountCategory);
  return {
    ballotsCast: num(r.ballotsCast),
    blankBallots: num(r.blankBallots),
    eligibleCount: num(r.eligibleCount),
    categories,
    hasTies: r.hasTies != null ? bool(r.hasTies) : categories.some(c => c.tiePending),
    countFinalisedAt: strOrNull(r.countFinalisedAt),
  };
}
export function mapElectionResults(raw: unknown): ElectionResults {
  const r = obj(raw);
  const count = mapElectionCount(raw);
  return {
    status: as(r.status, 'RESULTS_DECLARED'),
    ballotsCast: count.ballotsCast,
    blankBallots: count.blankBallots,
    eligibleCount: count.eligibleCount,
    categories: count.categories,
    // `elected` rows carry rank but no count: take the count from the tally.
    elected: mapResultSummary(r.elected ?? r.resultSummary).map(e => ({
      ...e,
      voteCount:
        e.voteCount ??
        count.categories.flatMap(c => c.candidates).find(c => c.candidateId === e.candidateId)?.voteCount ??
        null,
    })),
    resultHash: strOrNull(r.resultHash),
    resultsDeclaredAt: strOrNull(r.resultsDeclaredAt),
    committeeTermId: numOrNull(r.committeeTermId),
  };
}
export function mapDeclare(raw: unknown): DeclareResult {
  const r = obj(raw);
  const e = has(r.election) ? obj(r.election) : r;
  return {
    id: num(e.id),
    status: as(e.status, 'RESULTS_DECLARED'),
    version: num(e.version, 1),
    committeeTermId: numOrNull(r.committeeTermId ?? e.committeeTermId ?? r.termId),
  };
}

// ---------------------------------------------------------------- resident (`/me`)

/** Own roll row fields, flat or nested in `myRoll` / `me`. */
const mine = (r: Obj) =>
  has(r.myRow) ? obj(r.myRow) : has(r.myRoll) ? obj(r.myRoll) : has(r.me) ? obj(r.me) : {};
/** `GET /me/polls/:id` may nest the poll as `{ poll, myRow, hasVoted, … }`: flatten it. */
const flatPoll = (raw: unknown): Obj => {
  const r = obj(raw);
  return has(r.poll) ? { ...obj(r.poll), ...r, poll: undefined } : r;
};

export function mapMyMeeting(raw: unknown): MyMeeting {
  const r = obj(raw);
  const me = has(r.myAttendee) ? obj(r.myAttendee) : mine(r);
  const m = mapMeeting(raw);
  return {
    id: m.id,
    meetingNo: m.meetingNo,
    meetingType: m.meetingType,
    title: m.title,
    mode: m.mode,
    venue: m.venue,
    scheduledStartAt: m.scheduledStartAt,
    scheduledEndAt: m.scheduledEndAt,
    status: m.status,
    myRsvp: as(r.myRsvp ?? me.rsvp, 'PENDING'),
    myAttendance: as(r.myAttendance ?? me.attendance, 'NOT_MARKED'),
    minutesAvailable: r.minutesAvailable != null ? bool(r.minutesAvailable) : m.minutesStatus === 'APPROVED',
  };
}
/**
 * `GET /me/meetings/:id` = `{ meeting, agenda, me, notice, minutes, resolutions }` (README 3.1): the meeting fields are
 * lifted to the top; a flat meeting row is read as is.
 */
const flatMeeting = (raw: unknown): Obj => {
  const r = obj(raw);
  return has(r.meeting) ? { ...obj(r.meeting), ...r, meeting: undefined } : r;
};
export function mapMyMeetingDetail(input: unknown): MyMeetingDetail {
  const raw = flatMeeting(input);
  const r = obj(raw);
  const me = has(r.myAttendee) ? obj(r.myAttendee) : mine(r);
  const minutes = obj(r.minutes);
  const notice = obj(r.notice);
  const minutesStatus = str(minutes.status ?? r.minutesStatus);
  return {
    ...mapMyMeeting({ ...r, minutesStatus: minutesStatus || undefined }),
    description: strOrNull(r.description),
    onlineLink: strOrNull(r.onlineLink),
    noticeDocumentId: numOrNull(r.noticeDocumentId ?? notice.documentId),
    noticeDownloadUrl: strOrNull(notice.downloadUrl),
    agenda: mapAgenda(r.agenda ?? []).items,
    resolutions: arr(r.resolutions).map(x => ({
      ...mapResolution(x),
      hasCounts: obj(x).votesFor != null && obj(x).votesAgainst != null,
    })),
    minutesText: strOrNull(r.minutesText ?? minutes.text),
    minutesDocumentId: numOrNull(r.minutesDocumentId ?? minutes.documentId),
    minutesDownloadUrl: strOrNull(minutes.downloadUrl),
    myAttendeeId: numOrNull(r.myAttendeeId ?? me.id),
    myProxy: has(r.myProxy)
      ? mapProxy({ proxy: r.myProxy })
      : has(me.proxy) || me.proxyStatus
        ? mapProxy(me)
        : null,
    proxyAllowed: bool(r.proxyAllowed),
    proxyDeadlineAt: strOrNull(r.proxyDeadlineAt),
  };
}
export function mapElectionSponsor(raw: unknown): ElectionSponsor {
  return { ...mapPersonPick(raw), unitId: numOrNull(obj(raw).unitId), voteId: numOrNull(obj(raw).voteId) };
}
/** `{ rsvp, rsvpAt }` (a meeting row with `myRsvp` is read too). */
export function mapRsvp(raw: unknown): RsvpResult {
  const r = obj(raw);
  return { rsvp: as(r.rsvp ?? r.myRsvp, 'PENDING'), rsvpAt: strOrNull(r.rsvpAt) };
}
export function mapCheckIn(raw: unknown): CheckInResult {
  const r = obj(raw);
  return {
    attendance: as(r.attendance, 'PRESENT'),
    attendanceMode: asOrNull(r.attendanceMode),
    checkedInAt: strOrNull(r.checkedInAt),
    alreadyCheckedIn: bool(r.alreadyCheckedIn),
  };
}
export function mapJoin(raw: unknown): JoinResult {
  return { onlineLink: str(obj(raw).onlineLink ?? obj(raw).url) };
}

export function mapMyPoll(raw: unknown): MyPoll {
  raw = flatPoll(raw);
  const r = obj(raw);
  const p = mapPoll(raw);
  const me = mine(r);
  return {
    id: p.id,
    title: p.title,
    pollKind: p.pollKind,
    choiceType: p.choiceType,
    status: p.status,
    opensAt: p.opensAt,
    closesAt: p.closesAt,
    hasVoted: r.hasVoted != null ? bool(r.hasVoted) : str(me.state ?? r.myState) === 'VOTED',
    isAnonymous: p.isAnonymous,
    resultVisibility: p.resultVisibility,
  };
}
export function mapMyPollDetail(raw: unknown): MyPollDetail {
  raw = flatPoll(raw);
  const r = obj(raw);
  const d = mapPollDetail(raw);
  const me = mine(r);
  const choice = r.myChoiceOptionIds ?? me.choiceOptionIds;
  return {
    ...mapMyPoll(raw),
    description: d.description,
    closedAt: d.closedAt,
    minChoices: d.minChoices,
    maxChoices: d.maxChoices,
    options: d.options,
    allowVoteChange: d.allowVoteChange,
    myState: asOrNull(r.myState ?? me.state),
    myIneligibleReason: asOrNull(r.myIneligibleReason ?? me.myIneligibleReason ?? me.ineligibleReason),
    myIneligibleLabel: strOrNull(r.myIneligibleLabel ?? me.ineligibleReasonLabel),
    myCastAt: strOrNull(r.myCastAt ?? me.castAt),
    canVote:
      r.canVote != null ? bool(r.canVote) : d.status === 'OPEN' && str(r.myState ?? me.state) === 'ELIGIBLE',
    myChoiceOptionIds: choice == null || d.isAnonymous ? null : numList(choice),
    needsReauth: bool(r.needsReauth ?? r.reauthRequired),
    proxyAllowed: d.proxyAllowed,
    myProxy: mapProxyOrNull(r.myProxy) ?? (me.proxyStatus ? mapProxy(me) : null),
    results: has(r.results) ? mapPollResults(r.results) : null,
  };
}
export function mapCast(raw: unknown): CastResult {
  const r = obj(raw);
  return { cast: r.cast == null ? true : bool(r.cast), castAt: strOrNull(r.castAt) };
}

/** The timeline field that ends the current stage (the list and detail rows carry no `nextDeadlineAt`). */
const STAGE_END: Record<string, string> = {
  ANNOUNCED: 'nominationsOpenAt',
  NOMINATIONS_OPEN: 'nominationsCloseAt',
  SCRUTINY: 'scrutinyEndsAt',
  WITHDRAWAL: 'pollingOpensAt',
  POLLING: 'pollingClosesAt',
};
export function mapMyElection(raw: unknown): MyElection {
  const r = obj(raw);
  const me = mine(r);
  const status = as<MyElection['status']>(r.status, 'ANNOUNCED');
  const end = STAGE_END[status];
  return {
    id: num(r.id),
    title: str(r.title),
    status,
    nextDeadlineAt: strOrNull(r.nextDeadlineAt) ?? (end ? strOrNull(r[end]) : null),
    canVote: bool(r.canVote),
    hasVoted: r.hasVoted != null ? bool(r.hasVoted) : str(me.state ?? r.myState) === 'VOTED',
  };
}
export function mapConsentRequest(raw: unknown): ConsentRequest {
  const r = obj(raw);
  return {
    candidateId: num(r.candidateId ?? r.id),
    candidateName: str(r.candidateName ?? r.name),
    seatCategoryKey: str(r.seatCategoryKey, 'GENERAL'),
    seatCategoryLabel: strOrNull(r.seatCategoryLabel),
    role: as(r.role, 'PROPOSER'),
    consent: as(r.consent ?? r.status, 'PENDING'),
  };
}
/** `GET /me/elections/:id` = `{ election, myRow, hasVoted, canVote, needsReauth, candidates, mySponsorRequests, … }`. */
const flatElection = (raw: unknown): Obj => {
  const r = obj(raw);
  return has(r.election) ? { ...obj(r.election), ...r, election: undefined } : r;
};
export function mapMyElectionDetail(input: unknown): MyElectionDetail {
  const raw = flatElection(input);
  const r = obj(raw);
  const me = mine(r);
  const candidates = arr(r.candidates).map(mapCandidate);
  const seatCategories = mapSeatCategories(r.seatCategories);
  const contested =
    r.contestedCategoryKeys != null
      ? arr(r.contestedCategoryKeys).map(x => str(x))
      : seatCategories
          .filter(
            c =>
              candidates.filter(x => x.seatCategoryKey === c.key && x.status === 'ACCEPTED').length > c.seats,
          )
          .map(c => c.key);
  return {
    ...mapMyElection(raw),
    ...timeline(r),
    description: strOrNull(r.description),
    seatCategories,
    totalSeats: num(r.totalSeats),
    candidates,
    myNomination: has(r.myNomination) ? mapCandidate(r.myNomination) : null,
    consentRequests: arr(r.mySponsorRequests ?? r.consentRequests).map(mapConsentRequest),
    myState: asOrNull(r.myState ?? me.state),
    myIneligibleReason: asOrNull(r.myIneligibleReason ?? me.myIneligibleReason ?? me.ineligibleReason),
    myCastAt: strOrNull(r.myCastAt ?? me.castAt),
    contestedCategoryKeys: contested,
    needsReauth: bool(r.needsReauth ?? r.reauthRequired),
    proxyAllowed: bool(r.proxyAllowed),
    myProxy: mapProxyOrNull(r.myProxy) ?? (me.proxyStatus ? mapProxy(me) : null),
    results: has(r.results) ? mapElectionResults(r.results) : null,
  };
}

export function mapPersonPick(raw: unknown): PersonPick {
  const r = obj(raw);
  return {
    userId: num(r.userId ?? r.id),
    name: str(r.name ?? r.personName),
    unitLabel: strOrNull(r.unitLabel),
  };
}

/** `GET /governance/people` row (`{ userId, name, unitLabel, roleKey, roleName }`; `unitId` when the BE sends it). */
export function mapAdminPersonPick(raw: unknown): AdminPersonPick {
  const r = obj(raw);
  return {
    ...mapPersonPick(raw),
    unitId: r.unitId == null ? null : num(r.unitId),
    roleKey: strOrNull(r.roleKey),
    roleName: strOrNull(r.roleName),
  };
}

function block<T>(v: unknown, map: (x: unknown) => T): T[] | null {
  if (v == null) return null;
  if (has(v) && !Array.isArray(v) && obj(v).error != null) return null;
  return listOf(v).map(map);
}
export function mapGovernanceHome(raw: unknown): GovernanceHome {
  const r = obj(raw);
  const errors: Record<string, string> = {};
  for (const k of ['upcomingMeetings', 'openPolls', 'election', 'latestResolutions', 'myActionItems']) {
    const v = r[k];
    if (has(v) && !Array.isArray(v) && obj(v).error != null)
      errors[k] = str(obj(obj(v).error).code ?? obj(v).error);
  }
  if (Array.isArray(r.errors)) for (const k of r.errors) errors[str(k)] = 'ERROR';
  else for (const [k, v] of Object.entries(obj(r.errors ?? r.blockErrors))) errors[k] = str(obj(v).code ?? v);
  const el = r.election;
  return {
    upcomingMeetings: errors.upcomingMeetings
      ? null
      : block(r.upcomingMeetings, (x): HomeMeeting => {
          const o = obj(x);
          return {
            id: num(o.id),
            title: str(o.title),
            meetingType: as(o.meetingType, 'COMMITTEE'),
            scheduledStartAt: str(o.scheduledStartAt),
            mode: as(o.mode, 'IN_PERSON'),
            myRsvp: as(o.myRsvp, 'PENDING'),
          };
        }),
    openPolls: errors.openPolls
      ? null
      : block(r.openPolls, (x): HomePoll => {
          const o = obj(x);
          return {
            id: num(o.id),
            title: str(o.title),
            closesAt: strOrNull(o.closesAt),
            hasVoted: bool(o.hasVoted),
          };
        }),
    election:
      has(el) && !errors.election && obj(el).id != null ? (mapMyElection(el) satisfies HomeElection) : null,
    latestResolutions: errors.latestResolutions
      ? null
      : block(r.latestResolutions, (x): HomeResolution => {
          const o = obj(x);
          return {
            resolutionNo: str(o.resolutionNo),
            text: str(o.text),
            status: as(o.status, 'PASSED'),
            decidedAt: str(o.decidedAt),
          };
        }),
    myActionItems: errors.myActionItems ? null : block(r.myActionItems, x => mapActionItem(x)),
    blockErrors: errors,
  };
}
