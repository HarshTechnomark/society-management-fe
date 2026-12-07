import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '@/components/ui/Toast';
import { err, mockApi, navigationMock, ok, resetAll, router, search } from '@/test/helpers';
import { signInAs } from '@/test/residentsHelpers';
import {
  GOVERNANCE_ADMIN,
  GOVERNANCE_MEMBER,
  GOVERNANCE_PREMIUM,
  agendaItemRaw,
  agendaRaw,
  attendeeRaw,
  meetingDetailRaw,
  meetingRaw,
  minutesRaw,
  pageOf,
} from '@/test/governanceFixtures';
import { agendaOpen, moved } from './AgendaTab';
import { attendanceEditable, marksOf, narrow } from './AttendancePanel';
import { MeetingDetailScreen, quorumRuleText, tooSoon } from './MeetingDetailScreen';
import { MeetingEditorScreen } from './MeetingEditorScreen';
import { MeetingsScreen, fyLabel, meetingQuery } from './MeetingsScreen';
import { createBody, emptyMeetingForm, meetingErrors, patchBody, formOfMeeting } from './meetingForm';
import { isoToLocal, localToIso } from './parts';
import { mapAgendaItem, mapAttendee, mapMeetingDetail } from '@/services/governanceMappers';
import { addedMessage } from './InviteesTab';

vi.mock('next/navigation', () => navigationMock());
vi.setConfig({ testTimeout: 30000 });
beforeEach(() => {
  resetAll();
  signInAs(GOVERNANCE_ADMIN, GOVERNANCE_PREMIUM);
});

const wrap = (ui: React.ReactNode) => render(<ToastProvider>{ui}</ToastProvider>);
const lastQuery = (api: ReturnType<typeof mockApi>, path: string) =>
  new URL(
    String(
      api.fn.mock.calls
        .map(c => String(c[0]))
        .filter(u => new URL(u).pathname.endsWith(path))
        .at(-1),
    ),
  );
const draft = (over: object = {}) =>
  meetingDetailRaw({
    id: 42,
    meetingNo: null,
    meetingType: 'COMMITTEE',
    title: 'Committee meeting, December',
    mode: 'IN_PERSON',
    status: 'DRAFT',
    inviteeScope: 'COMMITTEE',
    countBasis: 'MEMBER',
    noticePublishedAt: null,
    noticeId: null,
    noticeDaysRequired: null,
    scheduledStartAt: '2027-01-08T12:30:00.000Z',
    earliestValidDate: '2027-01-11',
    agendaTemplate: 'NONE',
    rsvpCounts: { PENDING: 0, YES: 0, NO: 0, MAYBE: 0 },
    ...over,
  });

describe('part A helpers', () => {
  it('builds the list query and financial year labels', () => {
    expect(fyLabel(2026)).toBe('2026-27');
    expect(fyLabel(2099)).toBe('2099-00');
    expect(meetingQuery('past', 'AGM', '2026-27', ' agm ', 2)).toEqual({
      status: ['CLOSED', 'ADJOURNED'],
      meetingType: 'AGM',
      financialYear: '2026-27',
      q: 'agm',
      page: 2,
      limit: 20,
      sortBy: 'scheduledStartAt',
      sortOrder: 'desc',
    });
    expect(meetingQuery('all', '', '', '', 1).status).toBeUndefined();
  });

  it('converts society time both ways', () => {
    expect(localToIso('2026-11-30T11:00')).toBe('2026-11-30T05:30:00.000Z');
    expect(localToIso('30/11/2026')).toBeNull();
    expect(isoToLocal('2026-11-30T05:30:00.000Z')).toBe('2026-11-30T11:00');
    expect(isoToLocal(null)).toBe('');
  });

  it('checks the 8.2 fields and builds the create and patch bodies', () => {
    const now = Date.parse('2026-12-07T00:00:00Z');
    const f = {
      ...emptyMeetingForm(),
      meetingType: 'SUB_COMMITTEE' as const,
      title: 'ab',
      start: '2026-12-01T10:00',
    };
    expect(meetingErrors(f, true, now)).toEqual({
      title: 'Enter a title of 3 to 200 characters.',
      start: 'The meeting must be in the future.',
      invitees: 'Add 1 to 100 members to invite.',
    });
    const good = {
      ...f,
      title: 'CCTV sub-committee',
      start: '2026-12-20T18:00',
      end: '2026-12-20T17:00',
      onlineLink: 'http://x',
      invitees: [{ userId: 103, name: 'Anil Shah', detail: null }],
    };
    expect(meetingErrors(good, true, now)).toEqual({
      end: 'The end must be after the start.',
      onlineLink: 'Enter a link that starts with https://.',
    });
    expect(createBody({ ...good, end: '', onlineLink: '', venue: ' Office ' })).toEqual({
      meetingType: 'SUB_COMMITTEE',
      title: 'CCTV sub-committee',
      description: undefined,
      mode: 'IN_PERSON',
      venue: 'Office',
      onlineLink: undefined,
      scheduledStartAt: '2026-12-20T12:30:00.000Z',
      scheduledEndAt: undefined,
      agendaTemplate: undefined,
      inviteeUserIds: [103],
    });
    const m = mapMeetingDetail(meetingDetailRaw());
    const edited = { ...formOfMeeting(m), venue: 'Terrace', start: '2026-12-02T11:00' };
    expect(patchBody(edited, m)).toEqual({
      version: 3,
      venue: 'Terrace',
      scheduledStartAt: '2026-12-02T05:30:00.000Z',
    });
  });

  it('knows the agenda, attendance and notice rules', () => {
    const items = [1, 2, 3].map(i => mapAgendaItem(agendaItemRaw({ id: 500 + i, seq: i })));
    expect(moved(items, 502, -1)).toEqual([502, 501, 503]);
    expect(moved(items, 503, 1)).toEqual([501, 502, 503]);
    expect(agendaOpen({ status: 'PUBLISHED' })).toBe(true);
    expect(agendaOpen({ status: 'IN_PROGRESS' })).toBe(false);
    expect(attendanceEditable({ status: 'CLOSED', minutesStatus: 'DRAFT' })).toBe(true);
    expect(attendanceEditable({ status: 'CLOSED', minutesStatus: 'APPROVED' })).toBe(false);
    expect(marksOf([1, 2], 'PRESENT', 'ONLINE')).toEqual([
      { attendeeId: 1, attendance: 'PRESENT', attendanceMode: 'ONLINE' },
      { attendeeId: 2, attendance: 'PRESENT', attendanceMode: 'ONLINE' },
    ]);
    expect(marksOf([1], 'ABSENT', 'ONLINE')).toEqual([{ attendeeId: 1, attendance: 'ABSENT' }]);
    // README 3.1: the attendee list is not filtered or paged by the API, so the screen narrows it too.
    const people = [
      { attendance: 'PRESENT' as const, rsvp: 'YES' as const, personName: 'Kavita Rao', unitLabel: 'B-302' },
      {
        attendance: 'NOT_MARKED' as const,
        rsvp: 'NO' as const,
        personName: 'Sunil Pawar',
        unitLabel: 'A-101',
      },
    ];
    expect(narrow(people, { attendance: 'PRESENT' }).map(p => p.personName)).toEqual(['Kavita Rao']);
    expect(narrow(people, { rsvp: 'NO', q: 'a-10' }).map(p => p.personName)).toEqual(['Sunil Pawar']);
    expect(narrow(people, { q: 'zz' })).toEqual([]);
    expect(quorumRuleText({ rule: 'LOWER_OF', fractionBp: 3333, fixed: 20 })).toBe(
      'The lower of 33.33 % or 20',
    );
    // US-22-01: AGM on 2026-11-12, earliest 2026-11-14.
    expect(tooSoon({ scheduledStartAt: '2026-11-12T05:30:00.000Z', earliestValidDate: '2026-11-14' })).toBe(
      true,
    );
    expect(tooSoon({ scheduledStartAt: '2026-11-30T05:30:00.000Z', earliestValidDate: '2026-11-14' })).toBe(
      false,
    );
  });
});

describe('Meetings list', () => {
  it('lists meetings and filters by status chip and type', async () => {
    const api = mockApi({
      'GET /meetings': ok(
        [
          meetingRaw(),
          meetingRaw({ id: 43, status: 'CLOSED', minutesStatus: 'IN_APPROVAL', title: 'Committee, Nov' }),
        ],
        'OK',
        pageOf(2),
      ),
    });
    wrap(<MeetingsScreen />);
    expect(await screen.findByText('Annual general meeting 2026')).toBeInTheDocument();
    expect(screen.getByText('Awaiting approval')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'New meeting' })).toHaveAttribute(
      'href',
      '/admin/governance/meetings/new',
    );
    await userEvent.click(screen.getByRole('button', { name: 'Held' }));
    await waitFor(() =>
      expect(lastQuery(api, '/meetings').searchParams.get('status')).toBe('CLOSED,ADJOURNED'),
    );
    await userEvent.selectOptions(screen.getByLabelText('Type'), 'AGM');
    await waitFor(() => expect(lastQuery(api, '/meetings').searchParams.get('meetingType')).toBe('AGM'));
  });

  it('shows the empty and error states with the reference', async () => {
    mockApi({ 'GET /meetings': [ok([], 'OK', pageOf(0)), err(500, 'INTERNAL')] });
    signInAs(
      GOVERNANCE_MEMBER.filter(k => k.endsWith('.view')),
      GOVERNANCE_PREMIUM,
    );
    const a = wrap(<MeetingsScreen />);
    expect(await screen.findByText('No meetings yet')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'New meeting' })).not.toBeInTheDocument();
    a.unmount();
    wrap(<MeetingsScreen />);
    expect(await screen.findByText(/req_test/)).toBeInTheDocument();
  });
});

describe('Meeting editor', () => {
  it('creates a draft and opens it', async () => {
    const api = mockApi({
      'POST /meetings': ok({
        id: 42,
        meetingNo: null,
        status: 'DRAFT',
        meetingType: 'AGM',
        inviteeScope: 'ALL_MEMBERS',
        countBasis: 'UNIT',
        financialYear: '2026-27',
        version: 1,
      }),
    });
    wrap(<MeetingEditorScreen />);
    await userEvent.selectOptions(screen.getByLabelText(/Meeting type/), 'AGM');
    await userEvent.selectOptions(screen.getByLabelText(/^Mode/), 'HYBRID');
    await userEvent.type(screen.getByLabelText(/^Title/), 'AGM 2027');
    await userEvent.type(screen.getByLabelText(/^Venue/), 'Clubhouse hall');
    await userEvent.type(screen.getByLabelText(/^Online link/), 'https://meet.example.com/agm');
    await userEvent.type(screen.getByLabelText(/^Starts at/), '2027-03-10T11:00');
    await userEvent.selectOptions(screen.getByLabelText(/^Agenda/), 'AGM_STANDARD');
    await userEvent.click(screen.getByRole('button', { name: 'Save draft' }));
    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/admin/governance/meetings/42'));
    expect(api.last('POST', '/meetings')?.body).toMatchObject({
      meetingType: 'AGM',
      mode: 'HYBRID',
      title: 'AGM 2027',
      venue: 'Clubhouse hall',
      onlineLink: 'https://meet.example.com/agm',
      scheduledStartAt: '2027-03-10T05:30:00.000Z',
      agendaTemplate: 'AGM_STANDARD',
    });
  });

  it('warns on a reschedule of a published meeting and shows server field errors', async () => {
    const api = mockApi({
      'GET /meetings/41': ok(
        meetingDetailRaw({ scheduledStartAt: '2027-11-30T05:30:00.000Z', scheduledEndAt: null }),
      ),
      'PATCH /meetings/41': err(422, 'NOTICE_PERIOD_TOO_SHORT', [
        { field: 'scheduledStartAt', message: 'Too soon', earliestDate: '2027-12-01' },
      ]),
    });
    wrap(<MeetingEditorScreen meetingId={41} />);
    const start = await screen.findByLabelText(/^Starts at/);
    await userEvent.clear(start);
    await userEvent.type(start, '2027-11-20T11:00');
    expect(screen.getByText(/A new date is checked against the notice period/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(await screen.findByText(/The earliest valid date is 2027-12-01/)).toBeInTheDocument();
    expect(api.last('PATCH', '/meetings/41')?.body).toEqual({
      version: 3,
      scheduledStartAt: '2027-11-20T05:30:00.000Z',
    });
  });

  it('says a closed meeting can no longer change', async () => {
    mockApi({ 'GET /meetings/41': ok(meetingDetailRaw({ status: 'CLOSED' })) });
    wrap(<MeetingEditorScreen meetingId={41} />);
    expect(await screen.findByText(/can no longer be changed/)).toBeInTheDocument();
  });
});

describe('Meeting detail', () => {
  it('issues the notice with a short-notice reason after 422 NOTICE_PERIOD_TOO_SHORT', async () => {
    const replies = [
      err(422, 'NOTICE_PERIOD_TOO_SHORT', [
        { field: 'scheduledStartAt', message: 'x', earliestDate: '2027-01-11' },
      ]),
      ok(draft({ status: 'PUBLISHED', meetingNo: 'MTG/2026-27/000004' })),
    ];
    const api = mockApi({
      'GET /meetings/42': ok(draft({ earliestValidDate: null })),
      'GET /meetings/42/agenda': ok(agendaRaw({ actionItems: [] })),
      'POST /meetings/42/publish': replies,
    });
    wrap(<MeetingDetailScreen meetingId={42} />);
    await userEvent.click(await screen.findByRole('button', { name: 'Issue notice' }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Issue notice' }));
    expect(await within(dialog).findByText(/The earliest valid date is 2027-01-11/)).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Issue notice' }));
    expect(within(dialog).getByText(/10 to 300 characters/)).toBeInTheDocument();
    await userEvent.type(
      within(dialog).getByLabelText(/Reason for short notice/),
      'Lift breakdown needs a quick decision',
    );
    await userEvent.click(within(dialog).getByRole('button', { name: 'Issue notice' }));
    expect(await screen.findByText('Notice issued as MTG/2026-27/000004.')).toBeInTheDocument();
    expect(api.last('POST', '/meetings/42/publish')?.body).toEqual({
      version: 3,
      shortNoticeReason: 'Lift breakdown needs a quick decision',
    });
  });

  it('shows the earliest date up front and refuses short notice for an AGM', async () => {
    mockApi({
      'GET /meetings/42': ok(
        draft({
          meetingType: 'AGM',
          scheduledStartAt: '2026-11-12T05:30:00.000Z',
          earliestValidDate: '2026-11-14',
        }),
      ),
      'GET /meetings/42/agenda': ok(agendaRaw()),
    });
    wrap(<MeetingDetailScreen meetingId={42} />);
    await userEvent.click(await screen.findByRole('button', { name: 'Issue notice' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(/earliest valid date is/)).toHaveTextContent('14 Nov 2026');
    expect(within(dialog).getByText(/Short notice is not allowed for a general meeting/)).toBeInTheDocument();
    expect(within(dialog).queryByLabelText(/Reason for short notice/)).not.toBeInTheDocument();
  });

  it('builds the agenda: adds an item, reorders and applies the AGM template', async () => {
    const api = mockApi({
      'GET /meetings/42': ok(draft()),
      'GET /meetings/42/agenda': ok(agendaRaw({ actionItems: [] })),
      'POST /meetings/42/agenda': ok(agendaItemRaw({ id: 503, seq: 3 })),
      'POST /meetings/42/agenda/reorder': ok(agendaRaw()),
    });
    wrap(<MeetingDetailScreen meetingId={42} />);
    expect(await screen.findByText('1. Adopt the audited accounts for 2025-26')).toBeInTheDocument();
    await userEvent.click(
      screen.getByRole('button', { name: 'Move Adopt the audited accounts for 2025-26 down' }),
    );
    await waitFor(() =>
      expect(api.last('POST', '/meetings/42/agenda/reorder')?.body).toEqual({ itemIds: [502, 501] }),
    );
    await userEvent.click(screen.getByRole('button', { name: 'Add item' }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.type(within(dialog).getByLabelText(/^Title/), 'Lift AMC renewal');
    await userEvent.click(within(dialog).getByLabelText('This item needs a resolution'));
    await userEvent.click(within(dialog).getByRole('button', { name: 'Add item' }));
    expect(await within(dialog).findByText('Write the draft resolution.')).toBeInTheDocument();
    await userEvent.type(
      within(dialog).getByLabelText(/^Draft resolution/),
      'Resolved that the lift AMC be renewed.',
    );
    await userEvent.click(within(dialog).getByRole('button', { name: 'Add item' }));
    await waitFor(() =>
      expect(api.last('POST', '/meetings/42/agenda')?.body).toEqual({
        title: 'Lift AMC renewal',
        presenterUserId: null,
        requiresResolution: true,
        resolutionKind: 'ORDINARY',
        draftResolutionText: 'Resolved that the lift AMC be renewed.',
        attachmentFileIds: [],
      }),
    );
  });

  it('offers the standard agenda on an empty AGM agenda', async () => {
    const api = mockApi({
      'GET /meetings/42': ok(draft({ meetingType: 'AGM' })),
      'GET /meetings/42/agenda': [ok(agendaRaw({ items: [], actionItems: [] })), ok(agendaRaw())],
      'POST /meetings/42/agenda/apply-template': ok(agendaRaw()),
    });
    wrap(<MeetingDetailScreen meetingId={42} />);
    await userEvent.click(await screen.findByRole('button', { name: 'Use the standard AGM agenda' }));
    await waitFor(() => expect(api.last('POST', '/meetings/42/agenda/apply-template')).toBeTruthy());
    expect(await screen.findByText(/Check it against your bye-laws/)).toBeInTheDocument();
  });

  it('cancels a published meeting with a reason and hides actions without permission', async () => {
    const api = mockApi({
      'GET /meetings/41': ok(meetingDetailRaw()),
      'GET /meetings/41/agenda': ok(agendaRaw()),
      'POST /meetings/41/cancel': ok({ id: 41, status: 'CANCELLED', version: 4 }),
    });
    wrap(<MeetingDetailScreen meetingId={41} />);
    await userEvent.click(await screen.findByRole('button', { name: 'Cancel meeting' }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.type(within(dialog).getByRole('textbox'), 'Clubhouse under repair');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Cancel meeting' }));
    await waitFor(() =>
      expect(api.last('POST', '/meetings/41/cancel')?.body).toEqual({
        version: 3,
        reason: 'Clubhouse under repair',
      }),
    );
    expect(screen.getByRole('link', { name: 'Run meeting' })).toHaveAttribute(
      'href',
      '/admin/governance/meetings/41/run',
    );
  });

  it('shows a member only what they may do', async () => {
    signInAs(GOVERNANCE_MEMBER, GOVERNANCE_PREMIUM);
    mockApi({
      'GET /meetings/42': ok(draft({ inviteeCount: 0, noticeDaysRequired: 1 })),
      'GET /meetings/42/agenda': ok(agendaRaw()),
    });
    wrap(<MeetingDetailScreen meetingId={42} />);
    expect(await screen.findByRole('button', { name: 'Add item' })).toBeInTheDocument();
    // browser test bugs 13 and 16
    expect(
      screen.getByText('The committee (the list is fixed when the notice is issued)'),
    ).toBeInTheDocument();
    expect(screen.getByText('1 clear day')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Issue notice' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Delete draft' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Move/ })).not.toBeInTheDocument();
  });

  it('shows a not-found card on 404', async () => {
    mockApi({ 'GET /meetings/9': err(404, 'MEETING_NOT_FOUND') });
    wrap(<MeetingDetailScreen meetingId={9} />);
    expect(await screen.findByText('Meeting not found')).toBeInTheDocument();
  });

  it('writes, saves and submits the minutes from ?tab=minutes', async () => {
    search.current = new URLSearchParams('tab=minutes');
    const closed = meetingDetailRaw({ status: 'CLOSED', minutesStatus: 'NOT_STARTED', version: 7 });
    const empty = minutesRaw({
      status: 'NOT_STARTED',
      text: null,
      approvedAt: null,
      approvedBy: null,
      contentHash: null,
      errata: '[]',
      documentId: null,
      version: 7,
    });
    const drafted = minutesRaw({
      status: 'DRAFT',
      text: '# Minutes\n\nPresent: 44 flats.',
      approvedAt: null,
      approvedBy: null,
      contentHash: null,
      errata: '[]',
      documentId: null,
      version: 8,
    });
    const api = mockApi({
      'GET /meetings/41': ok(closed),
      'GET /meetings/41/minutes': [
        ok(empty),
        ok(drafted),
        ok({ ...drafted, version: 9 }),
        ok({ ...drafted, status: 'IN_APPROVAL', version: 10 }),
      ],
      'POST /meetings/41/minutes/generate-draft': ok(drafted),
      'PUT /meetings/41/minutes': ok({ ...drafted, version: 9 }),
      'POST /meetings/41/minutes/submit': ok({ ...drafted, status: 'IN_APPROVAL' }),
    });
    wrap(<MeetingDetailScreen meetingId={41} />);
    await userEvent.click(await screen.findByRole('button', { name: 'Generate draft' }));
    await waitFor(() => expect(api.last('POST', '/meetings/41/minutes/generate-draft')?.body).toEqual({}));
    const box = await screen.findByRole('textbox', { name: /^Minutes/ });
    await waitFor(() => expect(box).toHaveValue('# Minutes\n\nPresent: 44 flats.'));
    await userEvent.type(box, ' Chair: R. Kulkarni.');
    expect(screen.getByRole('button', { name: 'Send for approval' })).toBeDisabled();
    await userEvent.click(screen.getByRole('button', { name: 'Save draft' }));
    await waitFor(() =>
      expect(api.last('PUT', '/meetings/41/minutes')?.body).toEqual({
        version: 8,
        minutesText: '# Minutes\n\nPresent: 44 flats. Chair: R. Kulkarni.',
      }),
    );
    await waitFor(() => expect(screen.getByRole('button', { name: 'Send for approval' })).toBeEnabled());
    await userEvent.click(screen.getByRole('button', { name: 'Send for approval' }));
    await waitFor(() =>
      expect(api.last('POST', '/meetings/41/minutes/submit')?.body).toEqual({ version: 9 }),
    );
    expect(await screen.findByText(/Waiting for approval/)).toBeInTheDocument();
  });

  it('shows approved minutes with errata, adds an erratum and opens the PDF', async () => {
    search.current = new URLSearchParams('tab=minutes');
    const api = mockApi({
      'GET /meetings/41': ok(meetingDetailRaw({ status: 'CLOSED', minutesStatus: 'APPROVED' })),
      'GET /meetings/41/minutes': ok(minutesRaw()),
      'POST /meetings/41/minutes/errata': ok(minutesRaw()),
      'GET /meetings/41/minutes/download-url': ok({ url: 'https://files.example/m.pdf', expiresAt: null }),
    });
    wrap(<MeetingDetailScreen meetingId={41} />);
    expect(await screen.findByText('Item 3: read 41 for.')).toBeInTheDocument();
    // Markdown is rendered, not shown raw (browser test bug 4)
    const text = screen.getByRole('article', { name: 'Minutes text' });
    expect(within(text).getByRole('heading', { name: 'Minutes of the AGM' })).toBeInTheDocument();
    expect(within(text).queryByText(/^#/)).toBeNull();
    expect(screen.getByText(/Fingerprint/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Generate draft' })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Download PDF' }));
    expect(await screen.findByRole('link', { name: 'Open the PDF' })).toHaveAttribute(
      'href',
      'https://files.example/m.pdf',
    );
    await userEvent.click(screen.getByRole('button', { name: 'Add erratum' }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.type(within(dialog).getByLabelText('Correction'), 'Item 4: auditor is M/s Rao & Co.');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Add erratum' }));
    await waitFor(() =>
      expect(api.last('POST', '/meetings/41/minutes/errata')?.body).toEqual({
        text: 'Item 4: auditor is M/s Rao & Co.',
      }),
    );
  });
});

describe('invitees added (8.3)', () => {
  it('names the people the server skipped and why', () => {
    const picked = [
      { userId: 300, name: 'CA Mehul Shah', detail: null },
      { userId: 301, name: 'Rahul Mehta', detail: 'A-202' },
    ];
    expect(addedMessage({ added: [], skipped: [] }, picked)).toBe('0 invitees added.');
    expect(
      addedMessage(
        {
          added: [mapAttendee(attendeeRaw({ userId: 300 }))],
          skipped: [{ userId: 301, reason: 'ALREADY_INVITED' }],
        },
        picked,
      ),
    ).toBe('1 invitee added. Not added: Rahul Mehta (already invited).');
  });
});
