import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '@/components/ui/Toast';
import { err, mockApi, navigationMock, ok, resetAll, router } from '@/test/helpers';
import { signInAs } from '@/test/residentsHelpers';
import {
  GOVERNANCE_ADMIN,
  GOVERNANCE_PREMIUM,
  pageOf,
  pollDetailRaw,
  pollRaw,
  pollResultsRaw,
  pollRollRowRaw,
  rollPreviewRaw,
} from '@/test/governanceFixtures';
import { PollDetailScreen, resultsCallable, turnoutPoll } from './PollDetailScreen';
import { PollEditorScreen } from './PollEditorScreen';
import { PollsScreen, pollQuery } from './PollsScreen';
import {
  emptyPollForm,
  fromIstInput,
  optionRow,
  pollBody,
  pollErrors,
  toIstInput,
  type PollForm,
} from './pollForm';

const saveBlob = vi.fn();
vi.mock('@/components/billing/format', async orig => ({
  ...(await orig<typeof import('@/components/billing/format')>()),
  saveBlob: (...a: unknown[]) => saveBlob(...a),
}));
vi.mock('next/navigation', () => navigationMock());
// Long user-event flows; the default 5 s is too short when the whole suite runs in parallel.
vi.setConfig({ testTimeout: 30000 });
beforeEach(() => {
  resetAll();
  saveBlob.mockReset();
  turnoutPoll.ms = 5000;
});

type Routes = Parameters<typeof mockApi>[0];
const wrap = (ui: React.ReactNode) => render(<ToastProvider>{ui}</ToastProvider>);
const admin = () => signInAs(GOVERNANCE_ADMIN, GOVERNANCE_PREMIUM);
const NOW = Date.parse('2026-12-07T06:00:00.000Z');

/** The CCTV poll of US-22-06 as a filled form. */
const cctvForm = (over: Partial<PollForm> = {}): PollForm => ({
  ...emptyPollForm(new Date(NOW)),
  title: 'CCTV upgrade for the parking level',
  options: [
    optionRow('Yes, upgrade the CCTV', { isPassOption: true }),
    optionRow('No'),
    optionRow('Abstain', { isAbstain: true }),
  ],
  passRule: 'SIMPLE_MAJORITY',
  isAnonymous: true,
  duesCleared: true,
  maxDues: '0',
  minParticipation: '50',
  opensAt: '2026-12-08T10:00',
  closesAt: '2026-12-15T18:00',
  ...over,
});

describe('part B helpers', () => {
  it('converts society time both ways', () => {
    expect(fromIstInput('2026-12-08T10:00')).toBe('2026-12-08T04:30:00.000Z');
    expect(toIstInput('2026-12-08T04:30:00.000Z')).toBe('2026-12-08T10:00');
    expect(fromIstInput('2026-12-08')).toBeNull();
  });

  it('checks BR-22-41 to BR-22-44 and the window with API field keys', () => {
    expect(pollErrors(cctvForm(), { now: NOW })).toEqual({});
    const dup = cctvForm({ options: [optionRow('Yes'), optionRow(' yes ')], passRule: 'NONE' });
    expect(pollErrors(dup, { now: NOW })['options.1.label']).toBe('Same as option 1.');
    expect(pollErrors(cctvForm({ options: [optionRow('Only one')] }), { now: NOW }).options).toMatch(
      /2 to 20/,
    );
    const noPass = cctvForm({ options: [optionRow('Yes'), optionRow('No')] });
    expect(pollErrors(noPass, { now: NOW }).options).toMatch(/exactly one option/);
    expect(pollErrors(cctvForm({ choiceType: 'MULTIPLE' }), { now: NOW }).passRule).toMatch(/single choice/);
    expect(
      pollErrors(cctvForm({ pollKind: 'FORMAL', resultVisibility: 'LIVE' }), { now: NOW }).resultVisibility,
    ).toBeDefined();
    expect(pollErrors(cctvForm({ allowVoteChange: true }), { now: NOW }).allowVoteChange).toBeDefined();
    expect(pollErrors(cctvForm({ closesAt: '2026-12-08T10:30' }), { now: NOW }).closesAt).toMatch(/1 hour/);
    expect(pollErrors(cctvForm({ closesAt: '2027-02-20T10:00' }), { now: NOW }).closesAt).toMatch(/60 days/);
    expect(pollErrors(cctvForm({ opensAt: '2026-12-01T10:00' }), { now: NOW }).opensAt).toMatch(/past/);
    expect(
      pollErrors(cctvForm({ audience: 'RESIDENTS' }), { now: NOW, tenantsMayVote: false }).audience,
    ).toBeDefined();
    expect(pollErrors(cctvForm({ minParticipation: '120' }), { now: NOW }).minParticipationBp).toBeDefined();
    const multi = cctvForm({ passRule: 'NONE', choiceType: 'MULTIPLE', minChoices: '3', maxChoices: '2' });
    expect(pollErrors(multi, { now: NOW }).minChoices).toBeDefined();
  });

  it('builds the 8.6 body (US-22-06) and drops the plan-only dues rule', () => {
    const body = pollBody(cctvForm(), { withEligibility: true });
    expect(body).toEqual({
      title: 'CCTV upgrade for the parking level',
      pollKind: 'INFORMAL',
      choiceType: 'SINGLE',
      minChoices: 1,
      maxChoices: 1,
      options: [
        { label: 'Yes, upgrade the CCTV', isAbstain: false, isPassOption: true },
        { label: 'No', isAbstain: false, isPassOption: false },
        { label: 'Abstain', isAbstain: true, isPassOption: false },
      ],
      audience: 'OWNERS',
      voteBasis: 'UNIT',
      isAnonymous: true,
      allowVoteChange: false,
      resultVisibility: 'AFTER_CLOSE',
      passRule: 'SIMPLE_MAJORITY',
      minParticipationBp: 5000,
      eligibilityRules: { duesCleared: true, maxDuesPaise: 0 },
      opensAt: '2026-12-08T04:30:00.000Z',
      closesAt: '2026-12-15T12:30:00.000Z',
    });
    expect(pollBody(cctvForm(), { withEligibility: false }).eligibilityRules).toBeUndefined();
    // An emptied minimum turnout: left out on create, cleared with null on PATCH.
    expect(pollBody(cctvForm({ minParticipation: '' }), { withEligibility: true })).not.toHaveProperty(
      'minParticipationBp',
    );
    expect(
      pollBody(cctvForm({ minParticipation: '' }), { withEligibility: true, editing: true })
        .minParticipationBp,
    ).toBeNull();
    const committee = pollBody(cctvForm({ audience: 'COMMITTEE', buildingIds: [3] }), {
      withEligibility: true,
    });
    expect(committee).toMatchObject({ voteBasis: 'MEMBER' });
    expect(committee.buildingIds).toBeUndefined();
    expect(pollQuery('closed', 'FORMAL', ' cctv ', 2)).toEqual({
      status: ['CLOSED', 'CLOSED_INVALID'],
      pollKind: 'FORMAL',
      q: 'cctv',
      page: 2,
      limit: 20,
    });
  });

  it('asks for results only when the visibility rule allows (BR-22-47)', () => {
    expect(resultsCallable({ status: 'OPEN', resultVisibility: 'AFTER_CLOSE' })).toBe(false);
    expect(resultsCallable({ status: 'OPEN', resultVisibility: 'LIVE' })).toBe(true);
    expect(resultsCallable({ status: 'CLOSED_INVALID', resultVisibility: 'ADMIN_ONLY' })).toBe(true);
    expect(resultsCallable({ status: 'CANCELLED', resultVisibility: 'LIVE' })).toBe(false);
  });
});

describe('Polls list', () => {
  it('lists polls with status, formal badge, turnout and filters', async () => {
    admin();
    const api = mockApi({
      'GET /polls': ok(
        [
          pollRaw(),
          pollRaw({ id: 56, title: 'Lift AMC renewal', pollKind: 'FORMAL', status: 'DRAFT', isAnonymous: 0 }),
          pollRaw({ id: 57, title: 'Diwali budget', status: 'CLOSED', outcome: 'PASSED' }),
        ],
        'OK',
        pageOf(3),
      ),
    });
    wrap(<PollsScreen />);
    const table = await screen.findByRole('table', { name: 'Polls' });
    const rows = within(table).getAllByRole('row');
    expect(rows[1]).toHaveTextContent('CCTV upgrade for the parking level');
    expect(rows[1]).toHaveTextContent('Open');
    expect(rows[1]).toHaveTextContent('Anonymous');
    expect(rows[1]).toHaveTextContent('41 of 64 (64.1 %)');
    expect(within(rows[1]!).getByRole('link', { name: /CCTV/ })).toHaveAttribute(
      'href',
      '/admin/governance/polls/55',
    );
    expect(rows[2]).toHaveTextContent('Formal');
    expect(rows[2]).toHaveTextContent('Draft');
    expect(rows[3]).toHaveTextContent('Passed');
    expect(screen.getByRole('link', { name: 'New poll' })).toHaveAttribute(
      'href',
      '/admin/governance/polls/new',
    );
    await userEvent.click(screen.getByRole('button', { name: 'Closed' }));
    await waitFor(() => {
      const u = new URL(String(api.fn.mock.calls.at(-1)![0]));
      expect(u.searchParams.get('status')).toBe('CLOSED,CLOSED_INVALID');
    });
    await userEvent.selectOptions(screen.getByLabelText('Kind'), 'FORMAL');
    await waitFor(() =>
      expect(new URL(String(api.fn.mock.calls.at(-1)![0])).searchParams.get('pollKind')).toBe('FORMAL'),
    );
  });

  it('shows the empty state and no New button without the create key', async () => {
    signInAs(['governance.polls.view'], GOVERNANCE_PREMIUM);
    mockApi({ 'GET /polls': ok([], 'OK', pageOf(0)) });
    wrap(<PollsScreen />);
    expect(await screen.findByText('No polls yet')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'New poll' })).toBeNull();
  });

  it('shows the error with its request id', async () => {
    admin();
    mockApi({ 'GET /polls': err(500, 'INTERNAL') });
    wrap(<PollsScreen />);
    expect(await screen.findByText(/req_test/)).toBeInTheDocument();
  });
});

const settingsRoute: Routes = {
  'GET /society/settings': ok([
    { key: 'governance.tenantsMayVote', namespace: 'governance', value: false },
    { key: 'governance.maxDuesPaise', namespace: 'governance', value: 150000 },
  ]),
};

describe('Poll editor', () => {
  it('creates a draft with a pass option, an abstain option and the dues rule', async () => {
    admin();
    const api = mockApi({
      ...settingsRoute,
      'POST /polls': ok(pollDetailRaw({ id: 60, status: 'DRAFT', version: 1 })),
    });
    wrap(<PollEditorScreen />);
    await userEvent.type(await screen.findByLabelText(/^Title/), 'CCTV upgrade');
    await userEvent.type(screen.getByRole('textbox', { name: /^Option 1/ }), 'Yes');
    await userEvent.type(screen.getByRole('textbox', { name: /^Option 2/ }), 'No');
    await userEvent.click(screen.getByRole('button', { name: 'Add an abstain option' }));
    expect(screen.getByRole('textbox', { name: /^Option 3/ })).toHaveValue('Abstain');
    await userEvent.selectOptions(screen.getByLabelText('Pass rule'), 'TWO_THIRDS');
    expect(screen.getByLabelText('Choice')).toBeDisabled();

    // Without a pass option the client stops before any call.
    await userEvent.click(screen.getByRole('button', { name: 'Create draft' }));
    expect(await screen.findByTestId('validation-summary')).toHaveTextContent(/exactly one option/);
    expect(api.last('POST', '/polls')).toBeUndefined();

    await userEvent.click(screen.getByRole('radio', { name: 'Option 1 is the pass option' }));
    expect(screen.getByRole('radio', { name: 'Option 3 is the pass option' })).toBeDisabled();
    await userEvent.selectOptions(screen.getByLabelText('Ballot'), 'ANONYMOUS');
    expect(screen.queryByRole('switch', { name: /change their vote/ })).toBeNull();
    // Tenants may not vote here (setting), so "Owners and tenants" is refused on the client.
    await userEvent.selectOptions(screen.getByLabelText('Audience'), 'RESIDENTS');
    await userEvent.click(screen.getByRole('switch', { name: 'Only flats with dues cleared' }));
    expect(screen.getByLabelText('Dues allowed (₹)')).toHaveValue('1500');
    await userEvent.click(screen.getByRole('button', { name: 'Create draft' }));
    expect(await screen.findByTestId('validation-summary')).toHaveTextContent(/Tenants may not vote/);
    await userEvent.selectOptions(screen.getByLabelText('Audience'), 'OWNERS');
    fireEvent.change(screen.getByLabelText(/^Opens/), { target: { value: '2027-01-10T09:00' } });
    fireEvent.change(screen.getByLabelText(/^Closes/), { target: { value: '2027-01-17T21:00' } });

    await userEvent.click(screen.getByRole('button', { name: 'Create draft' }));
    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/admin/governance/polls/60'));
    const body = api.last('POST', '/polls')?.body as Record<string, unknown>;
    expect(body).toMatchObject({
      title: 'CCTV upgrade',
      choiceType: 'SINGLE',
      passRule: 'TWO_THIRDS',
      isAnonymous: true,
      allowVoteChange: false,
      audience: 'OWNERS',
      eligibilityRules: { duesCleared: true, maxDuesPaise: 150000 },
      opensAt: '2027-01-10T03:30:00.000Z',
      closesAt: '2027-01-17T15:30:00.000Z',
      options: [
        { label: 'Yes', isAbstain: false, isPassOption: true },
        { label: 'No', isAbstain: false, isPassOption: false },
        { label: 'Abstain', isAbstain: true, isPassOption: false },
      ],
    });
  });

  it('locks LIVE results and vote change for a FORMAL poll, and hides FORMAL without the plan key', async () => {
    admin();
    mockApi(settingsRoute);
    const a = wrap(<PollEditorScreen />);
    await userEvent.selectOptions(await screen.findByLabelText('Kind'), 'FORMAL');
    const vis = screen.getByLabelText('Results visible');
    expect(within(vis).queryByRole('option', { name: 'Live while open' })).toBeNull();
    expect(screen.queryByRole('switch', { name: /change their vote/ })).toBeNull();
    a.unmount();
    signInAs(
      GOVERNANCE_ADMIN,
      GOVERNANCE_PREMIUM.filter(k => k !== 'governance.sealed_formal_voting'),
    );
    wrap(<PollEditorScreen />);
    expect(await screen.findByLabelText('Kind')).toBeDisabled();
    expect(screen.getByText('Formal sealed polls are not part of your plan.')).toBeInTheDocument();
  });

  it('saves a draft with PATCH and version and shows server field errors', async () => {
    admin();
    const draft = pollDetailRaw({
      status: 'DRAFT',
      version: 3,
      opensAt: '2027-01-10T03:30:00.000Z',
      closesAt: '2027-01-17T15:30:00.000Z',
    });
    const api = mockApi({
      ...settingsRoute,
      'GET /polls/55': ok(draft),
      'PATCH /polls/55': [
        err(422, 'POLL_WINDOW_INVALID'),
        err(400, 'VALIDATION_FAILED', [{ field: 'options.1.label', message: 'Too long' }]),
      ],
    });
    wrap(<PollEditorScreen pollId={55} />);
    expect(await screen.findByLabelText(/^Title/)).toHaveValue('CCTV upgrade for the parking level');
    // Options come in seq order with the abstain and pass flags.
    expect(screen.getByRole('textbox', { name: /^Option 1/ })).toHaveValue('Yes, upgrade the CCTV');
    expect(screen.getByRole('textbox', { name: /^Option 3/ })).toHaveValue('Abstain');
    expect(screen.getByLabelText(/^Opens/)).toHaveValue('2027-01-10T09:00');
    await userEvent.click(screen.getByRole('button', { name: 'Save draft' }));
    expect(await screen.findByTestId('validation-summary')).toHaveTextContent(
      'The poll must close 1 hour to 60 days after it opens.',
    );
    expect(api.last('PATCH', '/polls/55')?.body).toMatchObject({ version: 3, minParticipationBp: 5000 });
    await userEvent.click(screen.getByRole('button', { name: 'Save draft' }));
    expect(await screen.findByText('Too long')).toBeInTheDocument();
  });

  it('refuses to edit a published poll', async () => {
    admin();
    mockApi({ ...settingsRoute, 'GET /polls/55': ok(pollDetailRaw({ pollKind: 'FORMAL' })) });
    wrap(<PollEditorScreen pollId={55} />);
    expect(await screen.findByText(/can no longer be edited \(a formal poll is locked/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open it' })).toHaveAttribute(
      'href',
      '/admin/governance/polls/55',
    );
  });
});

describe('Poll detail', () => {
  it('previews the roll (counts only) and publishes a draft', async () => {
    admin();
    const draft = pollDetailRaw({
      status: 'DRAFT',
      version: 1,
      eligibleCount: 0,
      ballotsCast: 0,
      rollFrozenAt: null,
      rollHash: null,
    });
    const api = mockApi({
      'GET /polls/55': [
        ok(draft),
        ok(pollDetailRaw({ status: 'SCHEDULED', version: 2, rollHash: null, rollFrozenAt: null })),
      ],
      'POST /polls/55/roll-preview': ok(rollPreviewRaw()),
      'POST /polls/55/publish': ok(pollDetailRaw({ status: 'SCHEDULED', version: 2 })),
    });
    wrap(<PollDetailScreen pollId={55} />);
    await userEvent.click(await screen.findByRole('button', { name: 'Check voters' }));
    const preview = await screen.findByTestId('roll-preview');
    expect(preview).toHaveTextContent('64 eligible');
    expect(preview).toHaveTextContent('6 not eligible: outstanding dues');
    expect(preview).toHaveTextContent('2 not eligible: no app login');
    expect(screen.getByRole('link', { name: 'Edit' })).toHaveAttribute(
      'href',
      '/admin/governance/polls/55/edit',
    );
    expect(screen.queryByText('Results')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Publish' }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Publish' }));
    await waitFor(() => expect(api.last('POST', '/polls/55/publish')?.body).toEqual({ version: 1 }));
    expect(await screen.findByText('Scheduled')).toBeInTheDocument();
  });

  it('deletes a draft', async () => {
    admin();
    const api = mockApi({
      'GET /polls/55': ok(pollDetailRaw({ status: 'DRAFT', version: 4 })),
      'DELETE /polls/55': ok(null),
    });
    wrap(<PollDetailScreen pollId={55} />);
    await userEvent.click(await screen.findByRole('button', { name: 'Delete draft' }));
    await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/admin/governance/polls'));
    expect(api.last('DELETE', '/polls/55')?.body).toEqual({ version: 4 });
  });

  it('shows live turnout and the roll while OPEN, never peeks, verifies a proxy and closes', async () => {
    admin();
    turnoutPoll.ms = 50;
    const open = pollDetailRaw({ proxyAllowed: 1 });
    const api = mockApi({
      'GET /polls/55': [ok(open), ok(open), ok(pollDetailRaw({ proxyAllowed: 1, ballotsCast: 42 }))],
      'GET /polls/55/roll': ok(
        [
          pollRollRowRaw(),
          pollRollRowRaw({
            id: 7002,
            voterKey: 'U3401',
            unitLabel: 'B-401',
            state: 'ELIGIBLE',
            castAt: null,
            castChannel: null,
            proxyStatus: 'PENDING_VERIFICATION',
            proxyHolderName: 'Rahul Mehta',
          }),
          pollRollRowRaw({
            id: 7003,
            voterKey: 'U3402',
            unitLabel: 'B-402',
            state: 'INELIGIBLE',
            ineligibleReason: 'DUES',
            castAt: null,
          }),
        ],
        'OK',
        { ...pageOf(3), turnout: { eligible: 64, voted: 41 } },
      ),
      'POST /polls/55/roll/7002/proxy/verify': ok(pollRollRowRaw({ id: 7002, proxyStatus: 'VERIFIED' })),
      'POST /polls/55/close': ok(pollDetailRaw({ status: 'CLOSED', version: 3 })),
    });
    wrap(<PollDetailScreen pollId={55} />);
    expect(await screen.findByTestId('poll-turnout')).toHaveTextContent('41 of 64');
    await waitFor(() => expect(screen.getByTestId('poll-turnout')).toHaveTextContent('42 of 64'));
    expect(screen.getByText(/Results are not available yet/)).toBeInTheDocument();
    expect(api.calls.some(c => c.path === '/polls/55/results')).toBe(false);

    const roll = await screen.findByRole('table', { name: 'Voter roll' });
    const rows = within(roll).getAllByRole('row');
    expect(rows[1]).toHaveTextContent('B-302');
    expect(rows[1]).toHaveTextContent('Voted');
    expect(rows[3]).toHaveTextContent('Not eligible: outstanding dues');
    expect(roll).not.toHaveTextContent(/Yes, upgrade/);
    await userEvent.click(within(rows[2]!).getByRole('button', { name: 'Approve proxy of B-401' }));
    await waitFor(() =>
      expect(api.last('POST', '/polls/55/roll/7002/proxy/verify')?.body).toEqual({ decision: 'APPROVE' }),
    );

    await userEvent.click(screen.getByRole('button', { name: 'Close now' }));
    await userEvent.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: 'Close poll' }),
    );
    await waitFor(() => expect(api.last('POST', '/polls/55/close')?.body).toEqual({ version: 2 }));
  });

  it('closes a FORMAL poll early only when everyone voted, with a reason', async () => {
    admin();
    const notAll = pollDetailRaw({ pollKind: 'FORMAL' });
    const a = (() => {
      mockApi({ 'GET /polls/55': ok(notAll), 'GET /polls/55/roll': ok([], 'OK', pageOf(0)) });
      return wrap(<PollDetailScreen pollId={55} />);
    })();
    expect(await screen.findByRole('button', { name: 'Close now' })).toBeDisabled();
    expect(screen.getByText(/can close early only when every eligible voter has voted/)).toBeInTheDocument();
    a.unmount();
    const all = pollDetailRaw({ pollKind: 'FORMAL', ballotsCast: 64 });
    const api = mockApi({
      'GET /polls/55': ok(all),
      'GET /polls/55/roll': ok([], 'OK', pageOf(0)),
      'POST /polls/55/close': ok(pollDetailRaw({ pollKind: 'FORMAL', status: 'CLOSED', version: 3 })),
    });
    wrap(<PollDetailScreen pollId={55} />);
    await userEvent.click(await screen.findByRole('button', { name: 'Close now' }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.type(within(dialog).getByLabelText(/^Reason/), 'Everyone on the roll has voted.');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Close poll' }));
    await waitFor(() =>
      expect(api.last('POST', '/polls/55/close')?.body).toEqual({
        version: 2,
        reason: 'Everyone on the roll has voted.',
      }),
    );
  });

  it('cancels with a reason and shows a stale version', async () => {
    admin();
    const api = mockApi({
      'GET /polls/55': ok(pollDetailRaw({ status: 'SCHEDULED', rollFrozenAt: null, rollHash: null })),
      'POST /polls/55/cancel': [err(409, 'STALE_VERSION'), ok({ id: 55, status: 'CANCELLED', version: 3 })],
    });
    wrap(<PollDetailScreen pollId={55} />);
    await userEvent.click(await screen.findByRole('button', { name: 'Cancel poll' }));
    let dialog = await screen.findByRole('dialog');
    await userEvent.type(within(dialog).getByLabelText(/^Reason/), 'Quote withdrawn by vendor');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Cancel poll' }));
    expect(await screen.findByText(/Someone else changed this poll/)).toBeInTheDocument();
    expect(api.last('POST', '/polls/55/cancel')?.body).toEqual({ reason: 'Quote withdrawn by vendor' });
    await userEvent.click(screen.getByRole('button', { name: 'Cancel poll' }));
    dialog = await screen.findByRole('dialog');
    await userEvent.type(within(dialog).getByLabelText(/^Reason/), 'Quote withdrawn by vendor');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Cancel poll' }));
    await waitFor(() => expect(api.calls.filter(c => c.path === '/polls/55/cancel')).toHaveLength(2));
  });

  it('shows sealed results, the hashes, the integrity status and exports named ballots', async () => {
    admin();
    const closed = pollDetailRaw({
      status: 'CLOSED',
      outcome: 'PASSED',
      isAnonymous: 0,
      resultHash: 'c'.repeat(64),
      closedAt: '2026-12-08T12:30:00.000Z',
      integrityStatus: 'OK',
    });
    const api = mockApi({
      'GET /polls/55': ok(closed),
      'GET /polls/55/roll': ok([pollRollRowRaw()], 'OK', pageOf(1)),
      'GET /polls/55/results': ok(pollResultsRaw({ fewBallots: 1 })),
    });
    const base = api.fn;
    vi.stubGlobal('fetch', async (url: string, init?: RequestInit) =>
      url.includes('/polls/55/export')
        ? ({
            ok: true,
            status: 200,
            headers: new Headers(),
            blob: async () => new Blob(['unit,choice']),
          } as unknown as Response)
        : base(url, init),
    );
    wrap(<PollDetailScreen pollId={55} />);
    const list = await screen.findByRole('list', { name: 'Results by option' });
    const items = within(list).getAllByRole('listitem');
    expect(items[0]).toHaveTextContent('Yes, upgrade the CCTV');
    expect(items[0]).toHaveTextContent('(pass option)');
    expect(items[0]).toHaveTextContent('30 · 73.17 %');
    expect(items[2]).toHaveTextContent('(abstain)');
    expect(screen.getByText(/Passed \(simple majority\)/)).toBeInTheDocument();
    expect(screen.getByText(/individual choices may be guessable/)).toBeInTheDocument();
    expect(screen.getByText('c'.repeat(64))).toBeInTheDocument();
    expect(screen.getByText('b'.repeat(64))).toBeInTheDocument();
    expect(screen.getByText('Integrity verified')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Close now' })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Export named ballots (CSV)' }));
    await waitFor(() => expect(saveBlob).toHaveBeenCalledWith(expect.any(Blob), 'poll-55-named-ballots.csv'));
  });

  it('hides the named export for an anonymous poll and flags an integrity mismatch', async () => {
    admin();
    mockApi({
      'GET /polls/55': ok(
        pollDetailRaw({ status: 'CLOSED', resultHash: 'c'.repeat(64), integrityStatus: 'MISMATCH' }),
      ),
      'GET /polls/55/roll': ok([], 'OK', pageOf(0)),
      'GET /polls/55/results': ok(pollResultsRaw()),
    });
    wrap(<PollDetailScreen pollId={55} />);
    expect(await screen.findByText(/integrity check found/)).toBeInTheDocument();
    await screen.findByRole('list', { name: 'Results by option' });
    expect(screen.queryByRole('button', { name: /Export named ballots/ })).toBeNull();
  });

  it('publishes ADMIN_ONLY results, explains an invalid poll and treats 403 POLL_RESULTS_HIDDEN as not yet', async () => {
    admin();
    const adminOnly = pollDetailRaw({
      status: 'CLOSED',
      resultVisibility: 'ADMIN_ONLY',
      resultHash: 'c'.repeat(64),
    });
    const api = mockApi({
      'GET /polls/55': [ok(adminOnly), ok({ ...adminOnly, resultsPublishedAt: '2026-12-09T05:00:00.000Z' })],
      'GET /polls/55/roll': ok([], 'OK', pageOf(0)),
      'GET /polls/55/results': ok(pollResultsRaw()),
      'POST /polls/55/results/publish': ok(pollResultsRaw()),
    });
    const a = wrap(<PollDetailScreen pollId={55} />);
    expect(
      await screen.findByText('Only admins can see these results until you publish them.'),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Publish results to residents' }));
    expect(await screen.findByText(/Published to residents on/)).toBeInTheDocument();
    expect(api.last('POST', '/polls/55/results/publish')).toBeDefined();
    a.unmount();

    const b = (() => {
      mockApi({
        'GET /polls/55': ok(pollDetailRaw({ status: 'CLOSED_INVALID', ballotsCast: 20 })),
        'GET /polls/55/roll': ok([], 'OK', pageOf(0)),
        'GET /polls/55/results': ok(pollResultsRaw({ status: 'CLOSED_INVALID', outcome: null })),
      });
      return wrap(<PollDetailScreen pollId={55} />);
    })();
    expect(
      await screen.findByText(/Minimum turnout not reached, so the poll has no outcome/),
    ).toBeInTheDocument();
    expect(screen.getByText(/Minimum turnout 50 %: not reached yet/)).toBeInTheDocument();
    b.unmount();

    mockApi({
      'GET /polls/55': ok(pollDetailRaw({ resultVisibility: 'LIVE' })),
      'GET /polls/55/roll': ok([], 'OK', pageOf(0)),
      'GET /polls/55/results': err(403, 'POLL_RESULTS_HIDDEN'),
    });
    wrap(<PollDetailScreen pollId={55} />);
    expect(await screen.findByText('Results are not available yet.')).toBeInTheDocument();
  });

  it('shows not found for another society or an unknown id', async () => {
    admin();
    mockApi({ 'GET /polls/999': err(404, 'POLL_NOT_FOUND') });
    wrap(<PollDetailScreen pollId={999} />);
    expect(await screen.findByText('Poll not found')).toBeInTheDocument();
  });

  it('shows a read-only poll to a viewer without action keys', async () => {
    signInAs(['governance.polls.view'], GOVERNANCE_PREMIUM);
    mockApi({
      'GET /polls/55': ok(pollDetailRaw({ proxyAllowed: 1 })),
      'GET /polls/55/roll': ok(
        [
          pollRollRowRaw({
            id: 7002,
            unitLabel: 'B-401',
            state: 'ELIGIBLE',
            castAt: null,
            proxyStatus: 'PENDING_VERIFICATION',
          }),
        ],
        'OK',
        pageOf(1),
      ),
    });
    wrap(<PollDetailScreen pollId={55} />);
    await screen.findByRole('table', { name: 'Voter roll' });
    expect(screen.getByText('Proxy to verify')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Approve proxy/ })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Close now' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Cancel poll' })).toBeNull();
  });
});
