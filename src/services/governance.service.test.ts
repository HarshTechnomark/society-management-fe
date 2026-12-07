import { beforeEach, describe, expect, it } from 'vitest';
import { err, mockApi, ok, resetAll } from '@/test/helpers';
import {
  actionItemRaw,
  agendaRaw,
  attendeeRaw,
  candidateRaw,
  countRaw,
  electionDetailRaw,
  electionRaw,
  electionRollRowRaw,
  governanceHomeRaw,
  meetingDetailRaw,
  meetingRaw,
  minutesRaw,
  myElectionDetailRaw,
  myMeetingDetailRaw,
  myPollDetailRaw,
  pageOf,
  pollDetailRaw,
  pollRaw,
  pollResultsRaw,
  pollRollRowRaw,
  quorumRaw,
  resolutionRaw,
  rollPreviewRaw,
} from '@/test/governanceFixtures';
import { ApiError } from '@/lib/apiClient';
import { electionsService as elections, officerService as officer } from './governance.elections';
import {
  meElectionsService as meElections,
  meGovernanceService as meHome,
  meMeetingsService as meMeetings,
  mePollsService as mePolls,
} from './governance.me';
import {
  actionItemsService as actions,
  agendaService as agenda,
  attendeesService as attendees,
  governancePeopleService as people,
  governanceSettingsService as settings,
  meetingsService as meetings,
  minutesService as minutes,
  resolutionsService as resolutions,
} from './governance.meetings';
import { pollsService as polls } from './governance.polls';
import {
  json,
  mapActionItem,
  mapAdminPersonPick,
  mapAgenda,
  mapAttendee,
  mapCandidate,
  mapElectionCount,
  mapElectionDetail,
  mapGovernanceHome,
  mapMeetingDetail,
  mapMinutes,
  mapMyElectionDetail,
  mapMyMeetingDetail,
  mapMyPollDetail,
  mapPollDetail,
  mapPollResults,
  mapProxy,
  mapQuorum,
  mapResolution,
  numList,
  rollEnvelope,
  societyToday,
} from './governanceMappers';

beforeEach(() => resetAll());

type Api = ReturnType<typeof mockApi>;
const lastUrl = (api: Api) => new URL(String(api.fn.mock.calls.at(-1)?.[0]));
const lastHeaders = (api: Api) =>
  ((api.fn.mock.calls.at(-1)?.[1] as RequestInit).headers ?? {}) as Record<string, string>;
const hasIdem = (api: Api) => Object.keys(lastHeaders(api)).some(h => h.toLowerCase() === 'idempotency-key');

describe('governance mappers', () => {
  it('reads JSON columns as objects or text, and id lists in every shape', () => {
    expect(json('{"a":1}')).toEqual({ a: 1 });
    expect(json('nope')).toBeNull();
    expect(numList('[1,2]')).toEqual([1, 2]);
    expect(numList('3,4')).toEqual([3, 4]);
    expect(numList([5])).toEqual([5]);
    expect(numList(null)).toEqual([]);
    expect(societyToday(Date.parse('2026-12-06T20:00:00Z'))).toBe('2026-12-07');
  });

  it('maps a meeting detail with the quorum rule snapshot', () => {
    const m = mapMeetingDetail(meetingDetailRaw());
    expect(m).toMatchObject({
      id: 41,
      meetingNo: 'MTG/2026-27/000001',
      meetingType: 'AGM',
      status: 'PUBLISHED',
      countBasis: 'UNIT',
      quorumRule: { rule: 'LOWER_OF', fractionBp: 3333, fixed: 20 },
      noticeDocumentId: 3301,
      minutesStatus: 'NOT_STARTED',
      agendaCount: 7,
      childMeetingId: null,
    });
    expect(mapMeetingDetail(meetingDetailRaw({ quorumRule: '{"rule":"MAJORITY"}' })).quorumRule).toEqual({
      rule: 'MAJORITY',
      fractionBp: null,
      fixed: null,
    });
  });

  it('splits agenda and action items, sorted by seq, and accepts one list with `kind`', () => {
    const a = mapAgenda(agendaRaw());
    expect(a.items.map(i => i.seq)).toEqual([1, 2]);
    expect(a.items[0]).toMatchObject({
      requiresResolution: true,
      presenter: { id: 102, name: 'Meera Joshi' },
      attachmentFileIds: [7001],
      addedAfterPublish: false,
    });
    expect(a.actionItems[0]).toMatchObject({
      id: 610,
      status: 'OPEN',
      owner: { id: 103, name: 'Anil Shah' },
    });
    const flat = mapAgenda([agendaRaw().items[0], actionItemRaw()]);
    expect(flat.items).toHaveLength(1);
    expect(flat.actionItems).toHaveLength(1);
  });

  it('maps attendees with flat or nested proxy columns', () => {
    expect(mapAttendee(attendeeRaw())).toMatchObject({
      unitLabel: 'B-302',
      hasVote: true,
      countsForQuorum: true,
      attendanceSource: 'QR',
      proxy: { status: 'NONE', holderId: null },
    });
    expect(
      mapProxy({ proxy: { status: 'VERIFIED', holder: { id: 9, name: 'R. Mehta' }, fileId: 12 } }),
    ).toMatchObject({ status: 'VERIFIED', holderId: 9, holderName: 'R. Mehta', fileId: 12 });
    expect(mapProxy({ proxyStatus: 'PENDING_VERIFICATION', proxyHolderVoterId: 7 })).toMatchObject({
      status: 'PENDING_VERIFICATION',
      holderId: 7,
    });
  });

  it('works out `reached` when the quorum answer leaves it out (US-22-02)', () => {
    expect(mapQuorum(quorumRaw())).toMatchObject({ quorumRequired: 20, presentCount: 19, reached: false });
    expect(mapQuorum({ quorumRequired: 20, presentCount: 20 }).reached).toBe(true);
  });

  it('maps a resolution with nested meeting and flat proposer names', () => {
    expect(mapResolution(resolutionRaw())).toMatchObject({
      meetingNo: 'MTG/2026-27/000001',
      proposer: { id: 801, name: 'Kavita Rao' },
      seconder: { id: 802, name: 'Rahul Mehta' },
      votesFor: 31,
      status: 'PASSED',
      isLocked: false,
    });
  });

  it('maps minutes with errata as JSON text and the approver', () => {
    const m = mapMinutes(minutesRaw());
    expect(m).toMatchObject({ status: 'APPROVED', documentId: 3310, approvalRequestId: 9001, version: 9 });
    expect(m.approvedBy).toEqual({ id: 101, name: 'Rajesh Kulkarni' });
    expect(m.errata).toEqual([
      {
        at: '2026-12-06T10:00:00.000Z',
        by: { id: 101, name: 'Rajesh Kulkarni' },
        text: 'Item 3: read 41 for.',
      },
    ]);
  });

  it('works out an overdue action item from the society date', () => {
    expect(mapActionItem(actionItemRaw(), '2026-11-13').isOverdue).toBe(true);
    expect(mapActionItem(actionItemRaw(), '2026-11-12').isOverdue).toBe(false);
    expect(mapActionItem(actionItemRaw({ actionStatus: 'DONE' }), '2026-12-01').isOverdue).toBe(false);
    expect(mapActionItem(actionItemRaw({ isOverdue: true }), '2026-01-01').isOverdue).toBe(true);
  });

  it('maps a poll detail: options by seq, eligibility from text, SINGLE forces 1 choice', () => {
    const p = mapPollDetail(pollDetailRaw({ minChoices: 2, maxChoices: 3 }));
    expect(p.options.map(o => o.label)).toEqual(['Yes, upgrade the CCTV', 'No', 'Abstain']);
    expect(p.options[2].isAbstain).toBe(true);
    expect(p).toMatchObject({
      isAnonymous: true,
      eligibilityRules: { duesCleared: true, maxDuesPaise: 0 },
      minParticipationBp: 5000,
      minChoices: 1,
      maxChoices: 1,
      buildingIds: [],
    });
  });

  it('works out result percents when the API sends counts only', () => {
    const r = mapPollResults(pollResultsRaw());
    expect(r.options.map(o => o.percent)).toEqual([73.17, 19.51, 7.32]);
    expect(r.options[2].isAbstain).toBe(true);
    expect(r.outcome).toBe('PASSED');
  });

  it('maps an election detail: categories from text, rules, officer and declared winners per category', () => {
    const e = mapElectionDetail(
      electionDetailRaw({
        resultSummary: { GENERAL: [{ candidateId: 310, userId: 5, name: 'Amit Desai' }] },
      }),
    );
    expect(e.seatCategories).toEqual([
      { key: 'GENERAL', label: 'General', seats: 7 },
      { key: 'WOMEN', label: 'Women', seats: 2 },
    ]);
    expect(e.returningOfficer).toEqual({ id: 150, name: 'Adv. S. Kelkar' });
    expect(e.candidateRules.minOwnershipMonths).toBe(12);
    expect(e.resultSummary).toEqual([
      {
        seatCategoryKey: 'GENERAL',
        candidateId: 310,
        userId: 5,
        name: 'Amit Desai',
        voteCount: null,
        rank: null,
      },
    ]);
    expect(e.nominationsOpenAt).toBe('2027-01-05T04:30:00.000Z');
    const d = mapElectionDetail(
      electionDetailRaw({
        isOfficer: undefined,
        isReturningOfficer: true,
        integrityStatus: 'OK',
        tieBreaks: [
          {
            categoryKey: 'GENERAL',
            witnessName: 'Mr. D. Pawar',
            candidateIds: [316, 317],
            order: [317, 316],
            at: '2027-01-17T13:10:00.000Z',
            by: { id: 150, name: 'Adv. S. Kelkar' },
          },
        ],
      }),
    );
    expect(d).toMatchObject({ isOfficer: true, integrityStatus: 'OK' });
    expect(d.tieBreaks).toEqual([
      {
        categoryKey: 'GENERAL',
        witnessName: 'Mr. D. Pawar',
        drawnAt: '2027-01-17T13:10:00.000Z',
        by: { id: 150, name: 'Adv. S. Kelkar' },
        candidateIds: [316, 317],
        order: [317, 316],
      },
    ]);
  });

  it('marks the tie that straddles the last seat (US-22-09)', () => {
    const c = mapElectionCount(countRaw());
    expect(c.categories[0].tiePending).toBe(true);
    expect(c.categories[1].tiePending).toBe(false);
    expect(c.hasTies).toBe(true);
  });

  it('maps the resident views: own attendee, own roll state, never a choice on an anonymous poll', () => {
    const m = mapMyMeetingDetail(myMeetingDetailRaw());
    expect(m).toMatchObject({
      myRsvp: 'YES',
      myAttendeeId: 801,
      proxyAllowed: true,
      minutesAvailable: false,
    });
    expect(m.agenda).toHaveLength(1);
    const p = mapMyPollDetail(myPollDetailRaw({ myChoiceOptionIds: [901] }));
    expect(p.myChoiceOptionIds).toBeNull();
    expect(
      mapMyPollDetail(myPollDetailRaw({ isAnonymous: 0, myChoiceOptionIds: [901] })).myChoiceOptionIds,
    ).toEqual([901]);
    const e = mapMyElectionDetail(myElectionDetailRaw());
    expect(e.contestedCategoryKeys).toEqual(['WOMEN']);
    expect(e.consentRequests[0]).toMatchObject({
      role: 'SECONDER',
      consent: 'PENDING',
      seatCategoryLabel: 'Women',
    });
    expect(e).toMatchObject({ id: 12, status: 'POLLING', canVote: true, myState: 'ELIGIBLE', totalSeats: 9 });
    expect(e.nextDeadlineAt).toBe(e.pollingClosesAt);
    expect(mapMyElectionDetail(myElectionDetailRaw({ myIneligibleReason: 'DUES' })).myIneligibleReason).toBe(
      'DUES',
    );
  });

  it('keeps home blocks apart when one fails', () => {
    const h = mapGovernanceHome(
      governanceHomeRaw({ openPolls: { error: { code: 'FEATURE_NOT_IN_PLAN' } }, election: null }),
    );
    expect(h.upcomingMeetings?.[0]).toMatchObject({ id: 41, myRsvp: 'YES' });
    expect(h.openPolls).toBeNull();
    expect(h.blockErrors).toEqual({ openPolls: 'FEATURE_NOT_IN_PLAN' });
    expect(h.election).toBeNull();
    expect(mapGovernanceHome(governanceHomeRaw()).election).toMatchObject({ id: 12, canVote: false });
  });

  it('reads a roll from either envelope shape', () => {
    expect(rollEnvelope({ data: [1], turnout: { eligible: 2, voted: 1 }, pagination: { page: 1 } })).toEqual({
      items: [1],
      turnout: { eligible: 2, voted: 1 },
      pagination: { page: 1 },
    });
    expect(rollEnvelope({ data: { items: [1], turnout: { eligible: 3 } }, pagination: { page: 2 } })).toEqual(
      {
        items: [1],
        turnout: { eligible: 3 },
        pagination: { page: 2 },
      },
    );
  });
});

describe('BE draft shapes (tmp/22-prep-be governance.types.ts)', () => {
  it('reads nested holders, consents, overdue, tally `contested` and the earliest valid date', () => {
    expect(
      mapAttendee(
        attendeeRaw({
          unitLabel: undefined,
          unitId: undefined,
          unit: { id: 3302, label: 'B-302' },
          proxyStatus: undefined,
          proxy: { status: 'VERIFIED', holder: { attendeeId: 802, personName: 'Rahul Mehta' } },
        }),
      ),
    ).toMatchObject({
      unitId: 3302,
      unitLabel: 'B-302',
      proxy: { holderId: 802, holderName: 'Rahul Mehta' },
    });
    const c = mapCandidate(
      candidateRaw({
        proposer: { voteId: 8802, name: 'Rahul Mehta', consent: 'CONSENTED' },
        seconder: { voteId: 8803, name: null, consent: 'DECLINED' },
        proposerConsent: undefined,
        seconderConsent: undefined,
        unit: { id: 3302, label: 'B-302' },
      }),
    );
    expect(c).toMatchObject({
      proposer: { id: 8802, name: 'Rahul Mehta' },
      proposerConsent: 'CONSENTED',
      seconderConsent: 'DECLINED',
    });
    expect(mapActionItem(actionItemRaw({ overdue: true }), '2026-01-01').isOverdue).toBe(true);
    const tally = mapElectionCount({
      categories: [
        { key: 'GENERAL', label: 'General', seats: 7, contested: true, candidates: [], tiePending: false },
      ],
    });
    expect(tally.categories[0]).toMatchObject({ categoryKey: 'GENERAL', contested: true, tiePending: false });
    const m = mapMeetingDetail(
      meetingDetailRaw({
        earliestValidDate: '2026-11-14',
        child: { id: 43, status: 'DRAFT' },
        rsvpCounts: { YES: 40, NO: 3 },
        attachments: [],
      }),
    );
    expect(m).toMatchObject({ earliestValidDate: '2026-11-14', childMeetingId: 43 });
    expect(m.rsvpCounts).toEqual({ PENDING: 0, YES: 40, NO: 3, MAYBE: 0 });
  });

  it('flattens `GET /me/polls/:id` as `{ poll, myRow, hasVoted, canVote, results }`', () => {
    const { options, ...poll } = pollDetailRaw({ isAnonymous: 0, status: 'OPEN' }) as Record<string, unknown>;
    const p = mapMyPollDetail({
      poll: { ...poll, options },
      myRow: {
        id: 7001,
        voterKey: 'U3302',
        state: 'INELIGIBLE',
        ineligibleReasonLabel: 'Outstanding dues',
        castAt: null,
        proxyStatus: 'NONE',
      },
      hasVoted: false,
      myChoiceOptionIds: null,
      canVote: false,
      results: null,
    });
    expect(p).toMatchObject({
      id: 55,
      status: 'OPEN',
      myState: 'INELIGIBLE',
      myIneligibleLabel: 'Outstanding dues',
      canVote: false,
      hasVoted: false,
    });
    expect(p.options).toHaveLength(3);
  });

  it('nulls the home blocks named in `errors[]`', () => {
    const h = mapGovernanceHome(governanceHomeRaw({ openPolls: [], errors: ['openPolls'] }));
    expect(h.openPolls).toBeNull();
    expect(h.blockErrors).toEqual({ openPolls: 'ERROR' });
    expect(h.upcomingMeetings).toHaveLength(1);
  });
});

describe('meetings services (part A)', () => {
  it('lists with comma filters and creates a draft with an Idempotency-Key', async () => {
    const api = mockApi({
      'GET /meetings': ok([meetingRaw()], 'OK', pageOf(1)),
      'POST /meetings': ok(meetingRaw({ id: 42, meetingNo: null, status: 'DRAFT', version: 1 })),
    });
    const r = await meetings.list({ status: ['DRAFT', 'PUBLISHED'], q: '', meetingType: 'AGM' });
    expect(r.items[0].id).toBe(41);
    expect(r.pagination?.total).toBe(1);
    expect(lastUrl(api).searchParams.get('status')).toBe('DRAFT,PUBLISHED');
    expect(lastUrl(api).searchParams.has('q')).toBe(false);
    const c = await meetings.create({
      meetingType: 'AGM',
      title: 'AGM',
      mode: 'IN_PERSON',
      scheduledStartAt: '2026-11-30T05:30:00.000Z',
    });
    expect(c).toMatchObject({ id: 42, meetingNo: null, status: 'DRAFT' });
    expect(hasIdem(api)).toBe(true);
  });

  it('runs the meeting actions on their paths', async () => {
    const api = mockApi({
      'POST /meetings/41/publish': ok(meetingDetailRaw()),
      'POST /meetings/41/cancel': ok({ id: 41, status: 'CANCELLED', version: 4 }),
      'POST /meetings/41/start': ok(meetingDetailRaw({ status: 'IN_PROGRESS' })),
      'POST /meetings/41/adjourn': ok(
        meetingDetailRaw({ status: 'ADJOURNED', version: 5, child: { id: 43, status: 'DRAFT' } }),
      ),
      'POST /meetings/41/close': ok(meetingDetailRaw({ status: 'CLOSED' })),
      'DELETE /meetings/41': ok(null),
      'PATCH /meetings/41': ok(meetingDetailRaw({ title: 'AGM 2026' })),
    });
    await meetings.publish(41, { version: 3, shortNoticeReason: 'Urgent lift repair decision' });
    expect(api.last('POST', '/meetings/41/publish')?.body).toEqual({
      version: 3,
      shortNoticeReason: 'Urgent lift repair decision',
    });
    expect(await meetings.cancel(41, { version: 3, reason: 'Venue unavailable' })).toEqual({
      id: 41,
      status: 'CANCELLED',
      version: 4,
    });
    expect((await meetings.start(41, { version: 3 })).status).toBe('IN_PROGRESS');
    expect(
      await meetings.adjourn(41, {
        version: 4,
        reason: 'No quorum at 11:00',
        newStartAt: '2026-12-07T05:30:00Z',
      }),
    ).toEqual({ id: 41, status: 'ADJOURNED', version: 5, childMeetingId: 43 });
    expect((await meetings.close(41, { version: 5 })).status).toBe('CLOSED');
    expect((await meetings.update(41, { version: 5, title: 'AGM 2026' })).title).toBe('AGM 2026');
    await meetings.remove(41, { version: 1 });
    expect(api.last('DELETE', '/meetings/41')?.body).toEqual({ version: 1 });
  });

  it('surfaces the earliest valid date of a short notice', async () => {
    mockApi({
      'POST /meetings/41/publish': err(422, 'NOTICE_PERIOD_TOO_SHORT', [
        { field: 'scheduledStartAt', message: 'too soon', earliestDate: '2026-11-14' },
      ]),
    });
    const e = await meetings.publish(41, { version: 3 }).catch(x => x);
    expect(e).toBeInstanceOf(ApiError);
    expect((e as ApiError).errors?.[0]).toMatchObject({ earliestDate: '2026-11-14' });
  });

  it('agenda, attendance, quorum, QR and proxy verify', async () => {
    const api = mockApi({
      'GET /meetings/41/agenda': ok(agendaRaw()),
      'POST /meetings/41/agenda': ok(agendaRaw().items[1]),
      'PATCH /meetings/41/agenda/501': ok(agendaRaw().items[1]),
      'POST /meetings/41/agenda/reorder': ok(agendaRaw()),
      'POST /meetings/41/agenda/apply-template': ok(agendaRaw()),
      'DELETE /meetings/41/agenda/502': ok(null),
      'GET /meetings/41/attendees': ok([attendeeRaw()], 'OK', pageOf(1)),
      'POST /meetings/41/attendees': ok({
        added: [attendeeRaw({ capacity: 'INVITEE', hasVote: 0 })],
        skipped: [{ userId: 301, reason: 'ALREADY_INVITED' }],
      }),
      'DELETE /meetings/41/attendees/801': ok(null),
      'POST /meetings/41/attendance': ok({
        attendees: [attendeeRaw(), attendeeRaw({ id: 802 })],
        quorum: quorumRaw({ presentCount: 20, reached: true }),
      }),
      'GET /meetings/41/quorum': ok(quorumRaw()),
      'GET /meetings/41/qr': ok({ token: 'tok', validUntil: '2026-11-30T05:36:00Z', url: 'https://x/q' }),
      'POST /meetings/41/attendees/801/proxy/verify': ok(attendeeRaw({ proxyStatus: 'VERIFIED' })),
    });
    expect((await agenda.get(41)).items).toHaveLength(2);
    await agenda.add(41, { title: 'Any other business' });
    expect(hasIdem(api)).toBe(true);
    await agenda.update(41, 501, { version: 1, outcome: 'RESOLVED', notes: 'Adopted.' });
    await agenda.reorder(41, [502, 501]);
    expect(api.last('POST', '/meetings/41/agenda/reorder')?.body).toEqual({ itemIds: [502, 501] });
    await agenda.applyTemplate(41);
    await agenda.remove(41, 502);
    expect((await attendees.list(41)).items[0].personName).toBe('Kavita Rao');
    const added = await attendees.add(41, { userIds: [300, 301] });
    expect(hasIdem(api)).toBe(true);
    expect(added.added[0].hasVote).toBe(false);
    expect(added.skipped).toEqual([{ userId: 301, reason: 'ALREADY_INVITED' }]);
    await attendees.remove(41, 801);
    const marked = await attendees.mark(41, [
      { attendeeId: 801, attendance: 'PRESENT', attendanceMode: 'IN_PERSON' },
    ]);
    expect(marked).toMatchObject({ updated: 2, quorum: { reached: true } });
    expect(api.last('POST', '/meetings/41/attendance')?.body).toEqual({
      marks: [{ attendeeId: 801, attendance: 'PRESENT', attendanceMode: 'IN_PERSON' }],
    });
    expect((await attendees.quorum(41)).quorumRequired).toBe(20);
    expect(await attendees.qr(41)).toEqual({
      token: 'tok',
      validUntil: '2026-11-30T05:36:00Z',
      url: 'https://x/q',
    });
    expect((await attendees.verifyProxy(41, 801, { decision: 'APPROVE' })).proxy.status).toBe('VERIFIED');
  });

  it('resolutions, minutes, action items and settings', async () => {
    const api = mockApi({
      'GET /resolutions': ok([resolutionRaw()], 'OK', pageOf(1)),
      'GET /meetings/41/resolutions': ok([resolutionRaw()]),
      'POST /meetings/41/resolutions': ok(resolutionRaw()),
      'PATCH /resolutions/71': ok(resolutionRaw({ votesFor: 32 })),
      'POST /resolutions/71/withdraw': ok({ id: 71, status: 'WITHDRAWN', version: 2 }),
      'POST /resolutions/71/link': ok(resolutionRaw({ linkedEntityType: 'EXPENSE', linkedEntityId: 88 })),
      'GET /meetings/41/minutes': ok(minutesRaw({ status: 'DRAFT' })),
      'POST /meetings/41/minutes/generate-draft': ok(minutesRaw({ status: 'DRAFT' })),
      'PUT /meetings/41/minutes': ok(minutesRaw({ status: 'DRAFT' })),
      'POST /meetings/41/minutes/submit': ok(minutesRaw({ status: 'IN_APPROVAL' })),
      'POST /meetings/41/minutes/errata': ok(minutesRaw()),
      'GET /meetings/41/minutes/download-url': ok({ url: 'https://files/x.pdf', expiresAt: null }),
      'GET /action-items': ok([actionItemRaw()], 'OK', pageOf(1)),
      'POST /meetings/41/action-items': ok(actionItemRaw()),
      'PATCH /action-items/610': ok(actionItemRaw({ actionStatus: 'IN_PROGRESS' })),
      'POST /action-items/610/complete': ok(
        actionItemRaw({ actionStatus: 'DONE', completionNote: 'Done', version: 3 }),
      ),
      'POST /action-items/610/cancel': ok(actionItemRaw({ actionStatus: 'CANCELLED', version: 3 })),
      'POST /action-items/610/reopen': ok(actionItemRaw({ actionStatus: 'OPEN', version: 4 })),
      'GET /society/settings': ok({ items: [{ key: 'governance.noticeDaysAgm', value: 14, version: 1 }] }),
      'PATCH /society/settings': ok([{ key: 'governance.noticeDaysAgm', value: 21, version: 2 }]),
    });
    await resolutions.list({ status: 'PASSED', financialYear: '2026-27' });
    expect(lastUrl(api).searchParams.get('financialYear')).toBe('2026-27');
    expect(await resolutions.ofMeeting(41)).toHaveLength(1);
    await resolutions.record(41, { resolutionKind: 'ORDINARY', text: 'Resolved that…', votesFor: 31 });
    expect(hasIdem(api)).toBe(true);
    expect((await resolutions.update(71, { version: 1, votesFor: 32 })).votesFor).toBe(32);
    expect((await resolutions.withdraw(71, { version: 1, reason: 'Wrong text recorded' })).status).toBe(
      'WITHDRAWN',
    );
    expect(
      (await resolutions.link(71, { linkedEntityType: 'EXPENSE', linkedEntityId: 88 })).linkedEntityId,
    ).toBe(88);
    expect((await minutes.get(41)).status).toBe('DRAFT');
    await minutes.generateDraft(41, true);
    expect(api.last('POST', '/meetings/41/minutes/generate-draft')?.body).toEqual({ replace: true });
    await minutes.save(41, { version: 9, minutesText: '# Minutes' });
    expect((await minutes.submit(41, { version: 9 })).status).toBe('IN_APPROVAL');
    await minutes.addErratum(41, 'Item 3: read 41 for.');
    expect(api.last('POST', '/meetings/41/minutes/errata')?.body).toEqual({ text: 'Item 3: read 41 for.' });
    expect((await minutes.downloadUrl(41)).url).toBe('https://files/x.pdf');
    await actions.list({ overdue: true, ownerUserId: 103 });
    expect(lastUrl(api).searchParams.get('overdue')).toBe('true');
    await actions.create(41, { title: 'Quotes', ownerUserId: 103, dueDate: '2026-11-12' });
    expect(hasIdem(api)).toBe(true);
    expect((await actions.update(610, { version: 1, status: 'IN_PROGRESS' })).status).toBe('IN_PROGRESS');
    expect(await actions.complete(610, { version: 2, completionNote: 'Done' })).toMatchObject({
      status: 'DONE',
      completionNote: 'Done',
      title: 'Get three CCTV quotations',
    });
    expect((await actions.cancel(610, { reason: 'Not needed any more' })).status).toBe('CANCELLED');
    expect((await actions.reopen(610)).status).toBe('OPEN');
    expect(await settings.get()).toHaveLength(1);
    expect(lastUrl(api).searchParams.get('namespace')).toBe('governance');
    await settings.save([{ key: 'governance.noticeDaysAgm', value: 21, version: 1 }]);
    expect(api.last('PATCH', '/society/settings')?.body).toEqual({
      changes: [{ key: 'governance.noticeDaysAgm', value: 21, version: 1 }],
    });
    await settings.save([{ key: 'governance.noticeDaysAgm', value: 21, version: 1 }], 'Bye-laws amended');
    expect(api.last('PATCH', '/society/settings')?.body).toEqual({
      changes: [{ key: 'governance.noticeDaysAgm', value: 21, version: 1 }],
      reason: 'Bye-laws amended',
    });
  });

  it('filters and pages the unpaged attendee list on the client (README 3.1)', async () => {
    const api = mockApi({
      'GET /meetings/41/attendees': ok([
        attendeeRaw(),
        attendeeRaw({
          id: 802,
          personName: 'Rahul Mehta',
          unitLabel: 'A-202',
          rsvp: 'NO',
          attendance: 'ABSENT',
        }),
        attendeeRaw({
          id: 803,
          personName: 'Sunil Patil',
          unitLabel: 'B-101',
          rsvp: 'YES',
          attendance: 'NOT_MARKED',
        }),
      ]),
    });
    const yes = await attendees.list(41, { rsvp: 'YES', limit: 1, page: 2 });
    expect(yes.items.map(a => a.id)).toEqual([803]);
    expect(yes.pagination).toEqual({ page: 2, limit: 1, total: 2, totalPages: 2 });
    expect([...lastUrl(api).searchParams.keys()]).toEqual([]);
    expect((await attendees.list(41, { q: 'a-2' })).items.map(a => a.id)).toEqual([802]);
    expect((await attendees.list(41, { attendance: 'PRESENT' })).items.map(a => a.id)).toEqual([801]);
  });

  it('paper-nomination sponsors (GET /elections/:id/sponsors, 22.4)', async () => {
    const api = mockApi({
      'GET /elections/12/sponsors': ok([
        { userId: 202, name: 'Rahul Mehta', unitId: 3202, unitLabel: 'A-202', voteId: 9002 },
        { userId: 203, name: 'Sunil Patil', unitLabel: 'B-101', voteId: 9003 },
      ]),
    });
    expect(await elections.sponsors(12, { q: 'Ra', limit: 8 })).toEqual([
      { userId: 202, name: 'Rahul Mehta', unitId: 3202, unitLabel: 'A-202', voteId: 9002 },
      { userId: 203, name: 'Sunil Patil', unitId: null, unitLabel: 'B-101', voteId: 9003 },
    ]);
    expect(Object.fromEntries(lastUrl(api).searchParams)).toEqual({ q: 'Ra', limit: '8' });
  });

  it('admin people picker (GET /governance/people, 22.1 D25)', async () => {
    const api = mockApi({
      'GET /governance/people': ok(
        [
          {
            userId: 202,
            name: 'Rahul Mehta',
            unitLabel: 'A-202',
            roleKey: 'SECRETARY',
            roleName: 'Secretary',
          },
          { userId: 203, name: 'Sunil Patil', unitLabel: null, roleKey: null, roleName: null },
        ],
        'OK',
        pageOf(2),
      ),
    });
    const r = await people.search({ purpose: 'MEETING_INVITEE', q: 'Ra', meetingId: 41, limit: 8 });
    expect(r.items[0]).toEqual({
      userId: 202,
      name: 'Rahul Mehta',
      unitLabel: 'A-202',
      unitId: null,
      roleKey: 'SECRETARY',
      roleName: 'Secretary',
    });
    expect(r.pagination?.total).toBe(2);
    expect(Object.fromEntries(lastUrl(api).searchParams)).toEqual({
      purpose: 'MEETING_INVITEE',
      q: 'Ra',
      meetingId: '41',
      limit: '8',
    });
    await people.search({ purpose: 'ELECTION_SPONSOR', refId: 12, q: '', page: 2 });
    expect(Object.fromEntries(lastUrl(api).searchParams)).toEqual({
      purpose: 'ELECTION_SPONSOR',
      refId: '12',
      page: '2',
    });
    expect(mapAdminPersonPick({ id: '7', personName: 'Kavita Rao', unitId: '3404' })).toEqual({
      userId: 7,
      name: 'Kavita Rao',
      unitLabel: null,
      unitId: 3404,
      roleKey: null,
      roleName: null,
    });
  });
});

describe('polls services (part B)', () => {
  it('creates, previews, publishes, closes, cancels and exports', async () => {
    const api = mockApi({
      'GET /polls': ok([pollRaw()], 'OK', pageOf(1)),
      'GET /polls/55': ok(pollDetailRaw()),
      'POST /polls': ok(pollDetailRaw({ status: 'DRAFT' })),
      'PATCH /polls/55': ok(pollDetailRaw({ status: 'DRAFT' })),
      'DELETE /polls/55': ok(null),
      'POST /polls/55/roll-preview': ok(rollPreviewRaw()),
      'POST /polls/55/publish': ok(pollDetailRaw()),
      'POST /polls/55/close': ok(pollDetailRaw({ status: 'CLOSED' })),
      'POST /polls/55/cancel': ok({ id: 55, status: 'CANCELLED', version: 3 }),
      'GET /polls/55/results': ok(pollResultsRaw()),
      'POST /polls/55/results/publish': ok(pollResultsRaw({ resultsPublishedAt: '2026-12-09T00:00:00Z' })),
      'POST /polls/55/roll/7001/proxy/verify': ok(pollRollRowRaw({ proxyStatus: 'REJECTED' })),
    });
    expect((await polls.list({ status: 'OPEN' })).items[0].ballotsCast).toBe(41);
    expect((await polls.detail(55)).options).toHaveLength(3);
    await polls.create({
      title: 'CCTV',
      choiceType: 'SINGLE',
      options: [{ label: 'Yes', isPassOption: true }, { label: 'No' }],
      audience: 'OWNERS',
      opensAt: '2026-12-01T04:30:00Z',
      closesAt: '2026-12-08T12:30:00Z',
    });
    expect(hasIdem(api)).toBe(true);
    await polls.update(55, { version: 1, title: 'CCTV upgrade' });
    await polls.remove(55);
    expect(await polls.rollPreview(55)).toEqual({
      eligible: 64,
      ineligible: { DUES: 6, NO_LOGIN: 2, OWNERSHIP_ENDED: 0 },
    });
    await polls.publish(55, { version: 1 });
    expect((await polls.close(55, { version: 2, reason: 'All voted' })).status).toBe('CLOSED');
    expect((await polls.cancel(55, { reason: 'Quote withdrawn by vendor' })).status).toBe('CANCELLED');
    expect((await polls.results(55)).ballotsCast).toBe(41);
    expect((await polls.publishResults(55)).resultsPublishedAt).toBe('2026-12-09T00:00:00Z');
    expect(
      (await polls.verifyProxy(55, 7001, { decision: 'REJECT', reason: 'Form not signed' })).proxy.status,
    ).toBe('REJECTED');
  });

  it('reads the roll with turnout beside `data` and keeps results hidden as an error', async () => {
    mockApi({
      'GET /polls/55/roll': ok([pollRollRowRaw()], 'OK', {
        ...pageOf(1),
        turnout: { eligible: 64, voted: 41 },
      }),
      'GET /polls/55/results': err(403, 'POLL_RESULTS_HIDDEN'),
    });
    const roll = await polls.roll(55, { state: 'VOTED' });
    expect(roll.turnout).toEqual({ eligible: 64, voted: 41 });
    expect(roll.items[0]).toMatchObject({ voterKey: 'U3302', state: 'VOTED', castChannel: 'SELF' });
    expect(roll.pagination?.total).toBe(1);
    expect(Object.keys(roll.items[0])).not.toContain('choiceOptionIds');
    await expect(polls.results(55)).rejects.toMatchObject({ code: 'POLL_RESULTS_HIDDEN' });
  });
});

describe('elections services (part C)', () => {
  it('runs the admin election flow', async () => {
    const api = mockApi({
      'GET /elections': ok([electionRaw()], 'OK', pageOf(1)),
      'GET /elections/12': ok(electionDetailRaw()),
      'POST /elections': ok(electionDetailRaw({ status: 'DRAFT' })),
      'PATCH /elections/12': ok(electionDetailRaw()),
      'DELETE /elections/12': ok(null),
      'POST /elections/12/announce': ok(electionDetailRaw({ status: 'ANNOUNCED' })),
      'POST /elections/12/cancel': ok({ id: 12, status: 'CANCELLED', version: 5 }),
      'GET /elections/12/roll': ok(
        { items: [electionRollRowRaw()], turnout: { eligible: 70, voted: 0 } },
        'OK',
        pageOf(1),
      ),
      'GET /elections/12/candidates': ok({ items: [candidateRaw()] }),
      'GET /elections/12/results': ok({ ...countRaw(), status: 'RESULTS_DECLARED', elected: [] }),
      'POST /elections/12/nominations': ok(candidateRaw({ filedBy: 'ADMIN', formFileId: 55 })),
    });
    expect((await elections.list()).items[0].returningOfficer?.name).toBe('Adv. S. Kelkar');
    expect((await elections.detail(12)).seatCategories).toHaveLength(2);
    await elections.create({
      title: 'Election',
      totalSeats: 9,
      seatCategories: [{ key: 'GENERAL', label: 'General', seats: 9 }],
      returningOfficerUserId: 150,
      nominationsOpenAt: '2027-01-05T04:30:00Z',
      nominationsCloseAt: '2027-01-10T12:30:00Z',
      scrutinyEndsAt: '2027-01-12T12:30:00Z',
      withdrawalDeadlineAt: '2027-01-14T12:30:00Z',
      pollingOpensAt: '2027-01-17T03:30:00Z',
      pollingClosesAt: '2027-01-17T12:30:00Z',
    });
    expect(hasIdem(api)).toBe(true);
    await elections.update(12, { version: 4, title: 'Election 2027' });
    await elections.remove(12);
    expect((await elections.announce(12, { version: 4 })).status).toBe('ANNOUNCED');
    expect((await elections.cancel(12, { reason: 'Court stay order received' })).status).toBe('CANCELLED');
    const roll = await elections.roll(12);
    expect(roll.turnout.eligible).toBe(70);
    expect(roll.pagination?.total).toBe(1);
    expect((await elections.candidates(12))[0].seconderConsent).toBe('PENDING');
    expect((await elections.results(12)).categories).toHaveLength(2);
    const paper = await elections.fileNomination(12, {
      candidateUserId: 201,
      unitId: 3302,
      seatCategoryKey: 'WOMEN',
      proposerUserId: 202,
      seconderUserId: 203,
      formFileId: 55,
    });
    expect(paper.filedBy).toBe('ADMIN');
    expect(hasIdem(api)).toBe(true);
  });

  it('runs the officer desk calls', async () => {
    const api = mockApi({
      'POST /elections/12/officer/roll/refresh': ok({
        eligible: 71,
        ineligible: { DUES: 2, NO_LOGIN: 1 },
        added: 1,
        removed: 0,
        rollHash: 'f'.repeat(64),
      }),
      'POST /elections/12/officer/roll': ok(electionRollRowRaw({ id: 8810, unitId: 3404 })),
      'POST /elections/12/officer/roll/8801': ok(
        electionRollRowRaw({ state: 'REMOVED', ineligibleReason: 'OFFICER_REMOVED' }),
      ),
      'POST /elections/12/officer/scrutinise/301': err(409, 'NOMINATION_CONSENT_PENDING'),
      'POST /elections/12/officer/proxy/8801/verify': ok(electionRollRowRaw({ proxyStatus: 'VERIFIED' })),
      'POST /elections/12/officer/count': ok(countRaw()),
      'POST /elections/12/officer/tie-break': ok(countRaw({ categories: [] })),
      'POST /elections/12/officer/declare': ok({
        election: { id: 12, status: 'RESULTS_DECLARED', version: 9 },
        committeeTermId: 77,
      }),
    });
    expect(await officer.refreshRoll(12)).toEqual({
      eligible: 71,
      ineligible: 3,
      added: 1,
      removed: 0,
      rollHash: 'f'.repeat(64),
    });
    expect((await officer.addToRoll(12, { unitId: 3404, reason: 'New owner registered' })).id).toBe(8810);
    expect(api.last('POST', '/elections/12/officer/roll')?.body).toEqual({
      unitId: 3404,
      reason: 'New owner registered',
    });
    expect(
      (await officer.editRoll(12, 8801, { action: 'REMOVE', reason: 'Flat sold on 2026-12-01' }))
        .ineligibleReason,
    ).toBe('OFFICER_REMOVED');
    await expect(officer.scrutinise(12, 301, { decision: 'ACCEPT' })).rejects.toMatchObject({
      code: 'NOMINATION_CONSENT_PENDING',
    });
    expect((await officer.verifyProxy(12, 8801, { decision: 'APPROVE' })).proxy.status).toBe('VERIFIED');
    expect((await officer.count(12)).hasTies).toBe(true);
    await officer.tieBreak(12, { categoryKey: 'GENERAL', witnessName: 'Mr. D. Pawar' });
    expect(api.last('POST', '/elections/12/officer/tie-break')?.body).toEqual({
      categoryKey: 'GENERAL',
      witnessName: 'Mr. D. Pawar',
    });
    expect(await officer.declare(12)).toEqual({
      id: 12,
      status: 'RESULTS_DECLARED',
      version: 9,
      committeeTermId: 77,
    });
  });
});

describe('resident services (part D)', () => {
  it('meetings: RSVP, check-in, join, proxy', async () => {
    const api = mockApi({
      'GET /me/meetings': ok([meetingRaw({ myRsvp: 'YES' })], 'OK', pageOf(1)),
      'GET /me/meetings/41': ok(myMeetingDetailRaw()),
      'PUT /me/meetings/41/rsvp': ok({ rsvp: 'NO', rsvpAt: '2026-11-02T10:00:00.000Z' }),
      'POST /me/meetings/41/check-in': ok({
        attendance: 'PRESENT',
        attendanceMode: 'IN_PERSON',
        checkedInAt: '2026-11-30T05:35:00Z',
        alreadyCheckedIn: true,
      }),
      'POST /me/meetings/41/join': ok({ onlineLink: 'https://meet.example.com/sky-agm' }),
      'POST /me/meetings/41/proxy': ok({ proxyStatus: 'PENDING_VERIFICATION', proxyHolderAttendeeId: 802 }),
      'DELETE /me/meetings/41/proxy': ok(null),
    });
    expect((await meMeetings.list()).items[0].myRsvp).toBe('YES');
    expect(await meMeetings.detail(41)).toMatchObject({
      id: 41,
      title: 'Annual general meeting 2026',
      myAttendeeId: 801,
      myRsvp: 'YES',
      proxyAllowed: true,
      noticeDocumentId: 3301,
      agenda: [{ id: 501 }],
    });
    expect(await meMeetings.rsvp(41, { rsvp: 'NO' })).toEqual({
      rsvp: 'NO',
      rsvpAt: '2026-11-02T10:00:00.000Z',
    });
    expect(api.last('PUT', '/me/meetings/41/rsvp')?.body).toEqual({ rsvp: 'NO' });
    expect(await meMeetings.checkIn(41, 'tok')).toMatchObject({
      attendance: 'PRESENT',
      alreadyCheckedIn: true,
    });
    expect(hasIdem(api)).toBe(true);
    expect(api.last('POST', '/me/meetings/41/check-in')?.body).toEqual({ token: 'tok' });
    expect((await meMeetings.join(41)).onlineLink).toBe('https://meet.example.com/sky-agm');
    expect((await meMeetings.appointProxy(41, { holderUserId: 202 })).status).toBe('PENDING_VERIFICATION');
    expect(hasIdem(api)).toBe(true);
    await meMeetings.withdrawProxy(41);
  });

  it('casts poll and election ballots without an Idempotency-Key and never reads back a choice', async () => {
    const api = mockApi({
      'GET /me/polls': ok([pollRaw({ hasVoted: 1 })], 'OK', pageOf(1)),
      'GET /me/polls/55': ok(myPollDetailRaw()),
      'POST /me/polls/55/votes': ok({ cast: true, castAt: '2026-12-02T08:14:00Z' }),
      'POST /me/polls/55/proxy': ok({ proxyStatus: 'PENDING_VERIFICATION' }),
      'DELETE /me/polls/55/proxy': ok(null),
      'GET /me/elections': ok([electionRaw({ canVote: 1 })], 'OK', pageOf(1)),
      'GET /me/elections/12': ok(myElectionDetailRaw()),
      'POST /me/elections/12/votes': ok({ cast: true, castAt: '2027-01-17T05:02:00Z' }),
      'POST /me/elections/12/nominations': ok(candidateRaw()),
      'POST /me/elections/12/nominations/301/consent': ok(candidateRaw({ seconderConsent: 'CONSENTED' })),
      'POST /me/elections/12/nominations/301/withdraw': ok(candidateRaw({ status: 'WITHDRAWN' })),
      'POST /me/elections/12/proxy': ok({ proxyStatus: 'PENDING_VERIFICATION' }),
      'DELETE /me/elections/12/proxy': ok(null),
    });
    expect((await mePolls.list()).items[0].hasVoted).toBe(true);
    expect((await mePolls.detail(55)).myState).toBe('ELIGIBLE');
    expect(await mePolls.vote(55, { optionIds: [901] })).toEqual({
      cast: true,
      castAt: '2026-12-02T08:14:00Z',
    });
    expect(hasIdem(api)).toBe(false);
    await mePolls.appointProxy(55, { holderUserId: 202 });
    expect(hasIdem(api)).toBe(true);
    await mePolls.withdrawProxy(55);
    expect((await meElections.list()).items[0].canVote).toBe(true);
    expect((await meElections.detail(12)).candidates).toHaveLength(4);
    const cast = await meElections.vote(12, {
      choices: [{ seatCategoryKey: 'WOMEN', candidateIds: [301, 302] }],
    });
    expect(cast.cast).toBe(true);
    expect(hasIdem(api)).toBe(false);
    await meElections.nominate(12, {
      unitId: 3302,
      seatCategoryKey: 'WOMEN',
      proposerUserId: 202,
      seconderUserId: 203,
    });
    expect(hasIdem(api)).toBe(true);
    expect((await meElections.consent(12, 301, { decision: 'CONSENT' })).seconderConsent).toBe('CONSENTED');
    expect((await meElections.withdraw(12, 301)).status).toBe('WITHDRAWN');
    await meElections.appointProxy(12, { holderUserId: 202 });
    expect(hasIdem(api)).toBe(true);
    await meElections.withdrawProxy(12);
  });

  it('home, my action items and the people picker', async () => {
    const api = mockApi({
      'GET /me/governance/home': ok(governanceHomeRaw()),
      'GET /me/action-items': ok([actionItemRaw()], 'OK', pageOf(1)),
      'GET /me/governance/people': ok([{ userId: 202, name: 'Rahul Mehta', unitLabel: 'A-202' }]),
    });
    expect(await meHome.people({ purpose: 'ELECTION_SPONSOR', refId: 12, q: 'Ra', limit: 8 })).toEqual([
      { userId: 202, name: 'Rahul Mehta', unitLabel: 'A-202' },
    ]);
    expect(Object.fromEntries(lastUrl(api).searchParams)).toEqual({
      purpose: 'ELECTION_SPONSOR',
      refId: '12',
      q: 'Ra',
      limit: '8',
    });
    expect((await meHome.home()).openPolls?.[0].hasVoted).toBe(false);
    expect((await meHome.actionItems()).items[0].title).toBe('Get three CCTV quotations');
  });
});
