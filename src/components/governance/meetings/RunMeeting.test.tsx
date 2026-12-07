import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '@/components/ui/Toast';
import { err, mockApi, navigationMock, ok, resetAll, router } from '@/test/helpers';
import { signInAs } from '@/test/residentsHelpers';
import {
  GOVERNANCE_ADMIN,
  GOVERNANCE_PREMIUM,
  agendaRaw,
  attendeeRaw,
  meetingDetailRaw,
  pageOf,
  quorumRaw,
  resolutionRaw,
} from '@/test/governanceFixtures';
import {
  castingAllowed,
  count,
  rupeesToPaise,
  settingOf,
  votesProblem,
} from '../resolutions/resolutionRules';
import { resolutionBody, resolutionErrors, type ResolutionForm } from './RecordResolutionDrawer';
import { RunMeetingScreen, startsFrom } from './RunMeetingScreen';

vi.mock('next/navigation', () => navigationMock());
vi.mock('qrcode', () => ({
  default: { toDataURL: vi.fn().mockResolvedValue('data:image/png;base64,AAAA') },
}));
vi.setConfig({ testTimeout: 30000 });
beforeEach(() => {
  resetAll();
  signInAs(GOVERNANCE_ADMIN, GOVERNANCE_PREMIUM);
});

const wrap = (ui: React.ReactNode) => render(<ToastProvider>{ui}</ToastProvider>);
const live = (over: object = {}) =>
  meetingDetailRaw({
    status: 'IN_PROGRESS',
    startedAt: '2026-11-30T05:31:00.000Z',
    quorumRequired: 20,
    version: 5,
    ...over,
  });
const settingsRaw = [
  {
    key: 'governance.specialMajority',
    namespace: 'governance',
    type: 'STRING',
    value: 'TWO_THIRDS',
    default: 'TWO_THIRDS',
    isDefault: true,
    version: 1,
    canEdit: true,
    requiresStepUp: false,
    requiresReason: false,
    editVia: 'SETTINGS',
  },
  {
    key: 'governance.chairCastingVote',
    namespace: 'governance',
    type: 'BOOL',
    value: true,
    default: true,
    isDefault: true,
    version: 1,
    canEdit: true,
    requiresStepUp: false,
    requiresReason: false,
    editVia: 'SETTINGS',
  },
];
const kavita = attendeeRaw();
const rahul = attendeeRaw({
  id: 802,
  userId: 202,
  unitId: 3303,
  unitLabel: 'B-303',
  personName: 'Rahul Mehta',
});
const pending = attendeeRaw({
  id: 803,
  userId: 203,
  unitId: 1101,
  unitLabel: 'A-101',
  personName: 'Sunil Pawar',
  attendance: 'NOT_MARKED',
  attendanceMode: null,
  attendanceSource: null,
  checkedInAt: null,
  countsForQuorum: 0,
  proxyStatus: 'PENDING_VERIFICATION',
  proxyHolderAttendeeId: 801,
  proxyHolderName: 'Kavita Rao',
});
const routes = (over: Parameters<typeof mockApi>[0] = {}) =>
  mockApi({
    'GET /meetings/41': ok(live()),
    'GET /meetings/41/quorum': ok(quorumRaw()),
    'GET /meetings/41/qr': ok({
      token: 'tok',
      validUntil: new Date(Date.now() + 60_000).toISOString(),
      url: 'https://app.example/m/41?t=tok',
    }),
    'GET /meetings/41/agenda': ok(agendaRaw()),
    'GET /meetings/41/attendees': ok([kavita, rahul, pending], 'OK', pageOf(3)),
    'GET /meetings/41/resolutions': ok([]),
    'GET /society/settings': ok(settingsRaw),
    ...over,
  });

describe('resolution helpers', () => {
  const base: ResolutionForm = {
    agendaItemId: 501,
    kind: 'ORDINARY',
    text: 'Resolved that the accounts be adopted.',
    proposer: 801,
    seconder: 802,
    source: 'MANUAL',
    votesFor: '31',
    votesAgainst: '9',
    votesAbstain: '4',
    castingVote: 'FOR',
  };
  it('checks counts against those present and builds the body (US-22-03)', () => {
    expect(count('')).toBe(0);
    expect(count('3.5')).toBeNull();
    expect(votesProblem(31, 9, 4, 44)).toBeNull();
    expect(votesProblem(31, 9, 5, 44)).toBe('The counts add up to 45, but only 44 can vote.');
    expect(resolutionErrors(base, 44, null)).toEqual({});
    expect(resolutionErrors({ ...base, seconder: 801, votesFor: 'x' }, 44, null)).toEqual({
      seconderAttendeeId: 'The seconder must be someone else.',
      votesFor: 'Enter a whole number.',
    });
    expect(resolutionErrors({ ...base, source: 'POLL' }, 44, null)).toEqual({
      voteSource: 'This agenda item has no poll.',
    });
    expect(resolutionBody(base, null, false)).toEqual({
      agendaItemId: 501,
      resolutionKind: 'ORDINARY',
      text: 'Resolved that the accounts be adopted.',
      proposerAttendeeId: 801,
      seconderAttendeeId: 802,
      voteSource: 'MANUAL',
      votesFor: 31,
      votesAgainst: 9,
      votesAbstain: 4,
      castingVote: undefined,
    });
    expect(resolutionBody({ ...base, source: 'POLL' }, 55, false)).toMatchObject({
      voteSource: 'POLL',
      pollId: 55,
    });
    expect(resolutionBody({ ...base, source: 'POLL' }, 55, false)).not.toHaveProperty('votesFor');
  });
  it('allows a casting vote only on an ordinary committee tie (BR-22-28)', () => {
    expect(castingAllowed('COMMITTEE', 'ORDINARY', 4, 4, true)).toBe(true);
    expect(castingAllowed('AGM', 'ORDINARY', 4, 4, true)).toBe(false);
    expect(castingAllowed('COMMITTEE', 'SPECIAL', 4, 4, true)).toBe(false);
    expect(castingAllowed('COMMITTEE', 'ORDINARY', 5, 4, true)).toBe(false);
    expect(castingAllowed('COMMITTEE', 'ORDINARY', 4, 4, false)).toBe(false);
    expect(rupeesToPaise('45,000.50')).toBe(4500050);
    expect(rupeesToPaise('')).toBeUndefined();
    expect(rupeesToPaise('1.234')).toBeNull();
    expect(settingOf(null, 'specialMajority', 'TWO_THIRDS')).toBe('TWO_THIRDS');
    expect(startsFrom('2026-11-30T05:30:00.000Z')).toBe('2026-11-30T05:00:00.000Z');
  });
});

describe('Run meeting', () => {
  it('starts a published meeting and shows MEETING_TOO_EARLY in words', async () => {
    const api = mockApi({
      'GET /meetings/41': ok(meetingDetailRaw()),
      'POST /meetings/41/start': err(422, 'MEETING_TOO_EARLY'),
    });
    wrap(<RunMeetingScreen meetingId={41} />);
    expect(await screen.findByText(/can start from/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Start meeting' }));
    expect(
      await screen.findByText('A meeting can start at most 30 minutes before its time.'),
    ).toBeInTheDocument();
    expect(api.last('POST', '/meetings/41/start')?.body).toEqual({ version: 3 });
  });

  it('shows the live quorum meter, the venue QR and polls the quorum (US-22-02)', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const api = routes({
        'GET /meetings/41/quorum': [ok(quorumRaw()), ok(quorumRaw({ presentCount: 20, reached: true }))],
      });
      wrap(<RunMeetingScreen meetingId={41} />);
      expect(await screen.findByText('No quorum yet')).toBeInTheDocument();
      expect(screen.getByTestId('quorum-present')).toHaveTextContent('19');
      expect(await screen.findByAltText('Check-in QR code for this meeting')).toBeInTheDocument();
      expect(screen.queryByText(/tok/)).not.toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Adjourn' })).toBeInTheDocument();
      await act(async () => {
        await vi.advanceTimersByTimeAsync(3100);
      });
      expect(await screen.findByText('Quorum present')).toBeInTheDocument();
      expect(api.calls.filter(c => c.path === '/meetings/41/quorum').length).toBeGreaterThanOrEqual(2);
      expect(screen.queryByRole('button', { name: 'Adjourn' })).not.toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it('marks attendance in bulk and verifies or rejects a proxy', async () => {
    const api = routes({
      'POST /meetings/41/attendance': ok({
        updated: 2,
        quorum: quorumRaw({ presentCount: 20, reached: true }),
      }),
      'POST /meetings/41/attendees/803/proxy/verify': ok(pending),
    });
    wrap(<RunMeetingScreen meetingId={41} />);
    const toolbar = await screen.findByRole('toolbar', { name: 'Mark attendance' });
    await userEvent.click(screen.getByLabelText('Select Sunil Pawar'));
    await userEvent.click(screen.getByLabelText('Select Rahul Mehta'));
    await userEvent.selectOptions(screen.getByLabelText('Present as'), 'ONLINE');
    await userEvent.click(within(toolbar).getByRole('button', { name: 'Present' }));
    await waitFor(() =>
      expect(api.last('POST', '/meetings/41/attendance')?.body).toEqual({
        marks: [
          { attendeeId: 803, attendance: 'PRESENT', attendanceMode: 'ONLINE' },
          { attendeeId: 802, attendance: 'PRESENT', attendanceMode: 'ONLINE' },
        ],
      }),
    );
    expect(await screen.findByText('2 people marked present.')).toBeInTheDocument();
    expect(screen.getByText('Held by Kavita Rao')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Reject' }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.type(within(dialog).getByRole('textbox'), 'Form is not signed');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Reject proxy' }));
    await waitFor(() =>
      expect(api.last('POST', '/meetings/41/attendees/803/proxy/verify')?.body).toEqual({
        decision: 'REJECT',
        reason: 'Form is not signed',
      }),
    );
    await userEvent.click(screen.getByRole('button', { name: 'Verify' }));
    await waitFor(() =>
      expect(api.last('POST', '/meetings/41/attendees/803/proxy/verify')?.body).toEqual({
        decision: 'APPROVE',
      }),
    );
  });

  it('records a resolution with the result preview (US-22-03)', async () => {
    const api = routes({
      'GET /meetings/41/quorum': ok(quorumRaw({ presentCount: 45, reached: true })),
      'POST /meetings/41/resolutions': ok(resolutionRaw()),
    });
    wrap(<RunMeetingScreen meetingId={41} />);
    const agenda = await screen.findByRole('list', { name: 'Agenda' });
    await userEvent.click(await within(agenda).findByRole('button', { name: 'Record resolution' }));
    const drawer = await screen.findByRole('dialog', { name: 'Record a resolution' });
    expect(within(drawer).getByLabelText(/^Resolution text/)).toHaveValue(
      'Resolved that the audited accounts for 2025-26 be adopted.',
    );
    await userEvent.selectOptions(within(drawer).getByLabelText('Proposed by'), '801');
    await userEvent.selectOptions(within(drawer).getByLabelText('Seconded by'), '802');
    await userEvent.type(within(drawer).getByLabelText('For'), '31');
    await userEvent.type(within(drawer).getByLabelText('Against'), '9');
    await userEvent.type(within(drawer).getByLabelText('Abstain'), '4');
    expect(within(drawer).getByTestId('resolution-preview')).toHaveTextContent('Passed');
    // counts over the 45 present: no result line (browser test bug 14)
    await userEvent.clear(within(drawer).getByLabelText('Abstain'));
    await userEvent.type(within(drawer).getByLabelText('Abstain'), '9');
    expect(within(drawer).queryByTestId('resolution-preview')).toBeNull();
    await userEvent.clear(within(drawer).getByLabelText('Abstain'));
    await userEvent.type(within(drawer).getByLabelText('Abstain'), '4');
    expect(within(drawer).queryByLabelText(/casting vote/)).not.toBeInTheDocument();
    await userEvent.selectOptions(within(drawer).getByLabelText(/^Kind/), 'SPECIAL');
    await userEvent.clear(within(drawer).getByLabelText('For'));
    await userEvent.type(within(drawer).getByLabelText('For'), '29');
    await userEvent.clear(within(drawer).getByLabelText('Against'));
    await userEvent.type(within(drawer).getByLabelText('Against'), '16');
    await userEvent.clear(within(drawer).getByLabelText('Abstain'));
    expect(within(drawer).getByTestId('resolution-preview')).toHaveTextContent('Failed');
    await userEvent.selectOptions(within(drawer).getByLabelText(/^Kind/), 'ORDINARY');
    await userEvent.click(within(drawer).getByRole('button', { name: 'Record resolution' }));
    await waitFor(() =>
      expect(api.last('POST', '/meetings/41/resolutions')?.body).toEqual({
        agendaItemId: 501,
        resolutionKind: 'ORDINARY',
        text: 'Resolved that the audited accounts for 2025-26 be adopted.',
        proposerAttendeeId: 801,
        seconderAttendeeId: 802,
        voteSource: 'MANUAL',
        votesFor: 29,
        votesAgainst: 16,
        votesAbstain: 0,
      }),
    );
    expect(await screen.findByText('RES/2026-27/000003: passed.')).toBeInTheDocument();
  });

  it('offers the casting vote on a committee tie and blocks recording without quorum', async () => {
    const api = routes({
      'GET /meetings/41': ok(live({ meetingType: 'COMMITTEE', countBasis: 'MEMBER' })),
      'GET /meetings/41/quorum': ok(
        quorumRaw({
          countBasis: 'MEMBER',
          eligibleCount: 9,
          quorumRequired: 5,
          presentCount: 6,
          reached: true,
        }),
      ),
      'POST /meetings/41/resolutions': err(422, 'QUORUM_NOT_REACHED'),
    });
    wrap(<RunMeetingScreen meetingId={41} />);
    await userEvent.click((await screen.findAllByRole('button', { name: 'Record resolution' })).at(-1)!);
    const drawer = await screen.findByRole('dialog', { name: 'Record a resolution' });
    await userEvent.type(
      within(drawer).getByLabelText(/^Resolution text/),
      'Resolved that the gym timings change.',
    );
    await userEvent.type(within(drawer).getByLabelText('For'), '3');
    await userEvent.type(within(drawer).getByLabelText('Against'), '3');
    expect(within(drawer).getByTestId('resolution-preview')).toHaveTextContent('Failed');
    await userEvent.selectOptions(within(drawer).getByLabelText(/casting vote/), 'FOR');
    expect(within(drawer).getByTestId('resolution-preview')).toHaveTextContent('Passed');
    await userEvent.click(within(drawer).getByRole('button', { name: 'Record resolution' }));
    expect(
      await within(drawer).findByText('Quorum is not present, so a resolution cannot be recorded.'),
    ).toBeInTheDocument();
    expect(api.last('POST', '/meetings/41/resolutions')?.body).toMatchObject({
      castingVote: 'FOR',
      votesFor: 3,
      votesAgainst: 3,
    });
  });

  it('saves agenda notes and outcome, adjourns to a new draft and closes', async () => {
    const api = routes({
      'PATCH /meetings/41/agenda/502': ok({}),
      'POST /meetings/41/adjourn': ok({ id: 41, status: 'ADJOURNED', version: 6, childMeetingId: 77 }),
      'POST /meetings/41/close': err(422, 'AGENDA_ITEMS_PENDING', [
        { field: 'agendaItemIds', message: 'Lift repair quotes: no resolution recorded', agendaItemId: 501 },
      ]),
    });
    wrap(<RunMeetingScreen meetingId={41} />);
    const notes = await screen.findByLabelText('Notes for item 2');
    await userEvent.type(notes, 'Two quotes received.');
    await userEvent.selectOptions(screen.getByLabelText('Outcome of item 2'), 'DEFERRED');
    const row = notes.closest('li')!;
    await userEvent.click(within(row).getByRole('button', { name: 'Save notes' }));
    await waitFor(() =>
      expect(api.last('PATCH', '/meetings/41/agenda/502')?.body).toEqual({
        version: 1,
        notes: 'Two quotes received.',
        outcome: 'DEFERRED',
      }),
    );
    await userEvent.click(screen.getByRole('button', { name: 'Close meeting' }));
    const close = await screen.findByRole('dialog');
    expect(within(close).getByText(/1 item\(s\) still need/)).toBeInTheDocument();
    await userEvent.click(within(close).getByRole('button', { name: 'Close meeting' }));
    expect(
      await screen.findByText(
        'Some agenda items still need an outcome or a resolution. Lift repair quotes: no resolution recorded.',
      ),
    ).toBeInTheDocument();
    expect(router.push).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole('button', { name: 'Adjourn' }));
    const adj = await screen.findByRole('dialog');
    await userEvent.type(within(adj).getByLabelText(/^Reason/), 'Only 19 of 20 flats present');
    await userEvent.type(within(adj).getByLabelText(/^New date and time/), '2027-12-07T11:00');
    await userEvent.click(within(adj).getByRole('button', { name: 'Adjourn' }));
    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/admin/governance/meetings/77'));
    expect(api.last('POST', '/meetings/41/adjourn')?.body).toEqual({
      version: 5,
      reason: 'Only 19 of 20 flats present',
      newStartAt: '2027-12-07T05:30:00.000Z',
    });
  });

  it('says a closed meeting has nothing to run', async () => {
    mockApi({ 'GET /meetings/41': ok(meetingDetailRaw({ status: 'CLOSED' })) });
    wrap(<RunMeetingScreen meetingId={41} />);
    expect(await screen.findByText(/so there is nothing to run/)).toBeInTheDocument();
  });
});
