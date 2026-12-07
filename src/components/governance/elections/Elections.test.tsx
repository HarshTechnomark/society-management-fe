import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '@/components/ui/Toast';
import { member } from '@/test/accessFixtures';
import { err, mockApi, navigationMock, ok, resetAll, router } from '@/test/helpers';
import { signInAs } from '@/test/residentsHelpers';
import {
  GOVERNANCE_ADMIN,
  GOVERNANCE_PREMIUM,
  electionDetailRaw,
  electionRaw,
  pageOf,
} from '@/test/governanceFixtures';
import { ElectionEditorScreen } from './ElectionEditorScreen';
import { ElectionsScreen } from './ElectionsScreen';

vi.mock('next/navigation', () => navigationMock());
vi.setConfig({ testTimeout: 30000 });
beforeEach(() => resetAll());

const wrap = (ui: React.ReactNode) => render(<ToastProvider>{ui}</ToastProvider>);
const settings = ok([{ key: 'governance.electionMinStageHours', value: 24 }]);
const officer = member({ userId: 150, name: 'Adv. S. Kelkar', locationLabel: null });
const NO_RULES = GOVERNANCE_PREMIUM.filter(k => k !== 'governance.eligibility_rules');

describe('Elections list', () => {
  it('lists elections with status, turnout and officer, and offers "New election" when none is running', async () => {
    signInAs(GOVERNANCE_ADMIN, GOVERNANCE_PREMIUM);
    mockApi({
      'GET /elections': ok(
        [electionRaw({ status: 'RESULTS_DECLARED', ballotsCast: 58, title: 'Committee election 2022' })],
        'OK',
        pageOf(1),
      ),
    });
    wrap(<ElectionsScreen />);
    expect(await screen.findByRole('link', { name: 'Committee election 2022' })).toHaveAttribute(
      'href',
      '/admin/governance/elections/12',
    );
    expect(screen.getAllByText('Results declared').length).toBeGreaterThan(0);
    expect(screen.getByText('58 of 70 (82.9 %)')).toBeInTheDocument();
    expect(screen.getByText('Adv. S. Kelkar')).toBeInTheDocument();
    expect(await screen.findByRole('link', { name: 'New election' })).toHaveAttribute(
      'href',
      '/admin/governance/elections/new',
    );
  });

  it('hides "New election" while another election is unfinished (BR-22-55)', async () => {
    signInAs(GOVERNANCE_ADMIN, GOVERNANCE_PREMIUM);
    const api = mockApi({ 'GET /elections': ok([electionRaw()], 'OK', pageOf(1)) });
    wrap(<ElectionsScreen />);
    expect(await screen.findByText(/Only one election can run at a time/)).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'New election' })).not.toBeInTheDocument();
    const urls = api.fn.mock.calls.map(c => String(c[0]));
    expect(
      urls.some(u => u.includes('status=DRAFT%2CANNOUNCED') || u.includes('status=DRAFT,ANNOUNCED')),
    ).toBe(true);
  });

  it('shows the empty state, the error with its reference, and the upgrade card', async () => {
    signInAs(GOVERNANCE_ADMIN, GOVERNANCE_PREMIUM);
    mockApi({ 'GET /elections': ok([], 'OK', pageOf(0)) });
    const a = wrap(<ElectionsScreen />);
    expect(await screen.findByText('No elections yet')).toBeInTheDocument();
    a.unmount();
    mockApi({ 'GET /elections': err(500, 'INTERNAL') });
    const b = wrap(<ElectionsScreen />);
    expect((await screen.findAllByText(/req_test/)).length).toBeGreaterThan(0);
    b.unmount();
    mockApi({ 'GET /elections': err(402, 'FEATURE_NOT_IN_PLAN') });
    wrap(<ElectionsScreen />);
    expect(
      (await screen.findAllByText(/Elections is not (part of|available in) your/)).length,
    ).toBeGreaterThan(0);
  });
});

/** Fills the three wizard steps with the US-22-08 election. */
async function fillWizard(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText(/^Title/), 'Managing committee election 2027');
  await user.type(screen.getByLabelText(/^Committee size/), '9');
  await user.type(screen.getByLabelText('Category 1 seats'), '7');
  await user.click(screen.getByRole('button', { name: 'Add a category' }));
  await user.type(screen.getByLabelText('Category 2 key'), 'women');
  await user.type(screen.getByLabelText('Category 2 name'), 'Women');
  await user.type(screen.getByLabelText('Category 2 seats'), '2');
  await user.click(screen.getByRole('button', { name: 'Next' }));
  await user.type(await screen.findByLabelText('Returning officer'), 'Kel');
  await user.click(await screen.findByRole('button', { name: 'Choose Adv. S. Kelkar' }));
  await user.click(screen.getByRole('button', { name: 'Next' }));
  const times: [string, string][] = [
    ['Nominations open', '2027-01-05T10:00'],
    ['Nominations close', '2027-01-10T18:00'],
    ['Scrutiny ends', '2027-01-12T18:00'],
    ['Last day to withdraw', '2027-01-14T18:00'],
    ['Polling opens', '2027-01-17T09:00'],
    ['Polling closes', '2027-01-17T18:00'],
  ];
  for (const [label, v] of times)
    fireEvent.change(screen.getByLabelText(new RegExp(`^${label}`)), { target: { value: v } });
  fireEvent.change(screen.getByLabelText('Term starts'), { target: { value: '2027-02-01' } });
  fireEvent.change(screen.getByLabelText('Term ends'), { target: { value: '2032-01-31' } });
}

describe('Election wizard', () => {
  it('checks each step, then creates the draft and opens it', async () => {
    signInAs(GOVERNANCE_ADMIN, GOVERNANCE_PREMIUM);
    const api = mockApi({
      'GET /society/settings': settings,
      'GET /members': ok([officer], 'OK', { pagination: { page: 1, limit: 8, total: 1, totalPages: 1 } }),
      'POST /elections': ok(electionDetailRaw({ id: 12, status: 'DRAFT' })),
    });
    const user = userEvent.setup();
    wrap(<ElectionEditorScreen />);
    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(await screen.findByText('Enter a title of 3 to 200 characters.')).toBeInTheDocument();
    await fillWizard(user);
    await user.click(screen.getByRole('button', { name: 'Create draft' }));
    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/admin/governance/elections/12'));
    const body = api.last('POST', '/elections')!.body as Record<string, unknown>;
    expect(body).toMatchObject({
      title: 'Managing committee election 2027',
      totalSeats: 9,
      seatCategories: [
        { key: 'GENERAL', label: 'General', seats: 7 },
        { key: 'WOMEN', label: 'Women', seats: 2 },
      ],
      returningOfficerUserId: 150,
      voterRules: { audience: 'OWNERS', voteBasis: 'UNIT', duesCleared: true, maxDuesPaise: 0 },
      candidateRules: { ownersOnly: true, onePerFlat: true },
      nominationsOpenAt: '2027-01-05T04:30:00.000Z',
      pollingClosesAt: '2027-01-17T12:30:00.000Z',
      termStartDate: '2027-02-01',
      termEndDate: '2032-01-31',
    });
  });

  it('blocks a seat mismatch before calling the API', async () => {
    signInAs(GOVERNANCE_ADMIN, GOVERNANCE_PREMIUM);
    mockApi({ 'GET /society/settings': settings });
    const user = userEvent.setup();
    wrap(<ElectionEditorScreen />);
    await user.type(screen.getByLabelText(/^Title/), 'Election');
    await user.type(screen.getByLabelText(/^Committee size/), '9');
    await user.type(screen.getByLabelText('Category 1 seats'), '7');
    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(await screen.findByText('The categories add up to 7 seats, not 9.')).toBeInTheDocument();
  });

  it('shows a server rule on its step and leaves rules to the defaults without the eligibility key', async () => {
    signInAs(GOVERNANCE_ADMIN, NO_RULES);
    const api = mockApi({
      'GET /society/settings': settings,
      'GET /members': ok([officer], 'OK', { pagination: { page: 1, limit: 8, total: 1, totalPages: 1 } }),
      'POST /elections': err(422, 'ELECTION_CONFLICT_OF_INTEREST'),
    });
    const user = userEvent.setup();
    wrap(<ElectionEditorScreen />);
    await user.type(screen.getByLabelText(/^Title/), 'Managing committee election 2027');
    await user.type(screen.getByLabelText(/^Committee size/), '9');
    await user.type(screen.getByLabelText('Category 1 seats'), '9');
    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByText(/Custom eligibility rules need a higher plan/)).toBeInTheDocument();
    await user.type(await screen.findByLabelText('Returning officer'), 'Kel');
    await user.click(await screen.findByRole('button', { name: 'Choose Adv. S. Kelkar' }));
    await user.click(screen.getByRole('button', { name: 'Next' }));
    const times = [
      '2027-01-05T10:00',
      '2027-01-10T18:00',
      '2027-01-12T18:00',
      '2027-01-14T18:00',
      '2027-01-17T09:00',
      '2027-01-17T18:00',
    ];
    const inputs = document.querySelectorAll('input[type="datetime-local"]');
    times.forEach((v, i) => fireEvent.change(inputs[i], { target: { value: v } }));
    await user.click(screen.getByRole('button', { name: 'Create draft' }));
    expect(await screen.findByTestId('election-save-error')).toHaveTextContent(
      'The returning officer cannot be a candidate, proposer or seconder.',
    );
    // Back on the officer step.
    expect(screen.getByText('Returning officer:')).toBeInTheDocument();
    const body = api.last('POST', '/elections')!.body as Record<string, unknown>;
    expect(body.voterRules).toEqual({ audience: 'OWNERS', voteBasis: 'UNIT' });
    expect(body).not.toHaveProperty('candidateRules');
  });

  it('edits only the timeline and officer of an announced election', async () => {
    signInAs(GOVERNANCE_ADMIN, GOVERNANCE_PREMIUM);
    const api = mockApi({
      'GET /society/settings': settings,
      'GET /elections/12': ok(electionDetailRaw({ status: 'ANNOUNCED' })),
      'PATCH /elections/12': ok(electionDetailRaw({ status: 'ANNOUNCED', version: 5 })),
    });
    const user = userEvent.setup();
    wrap(<ElectionEditorScreen electionId={12} />);
    expect(await screen.findByLabelText(/^Title/)).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Next' }));
    await user.click(screen.getByRole('button', { name: 'Next' }));
    fireEvent.change(screen.getByLabelText(/^Polling closes/), { target: { value: '2027-01-17T19:00' } });
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/admin/governance/elections/12'));
    const body = api.last('PATCH', '/elections/12')!.body as Record<string, unknown>;
    expect(body).toMatchObject({ version: 4, pollingClosesAt: '2027-01-17T13:30:00.000Z' });
    expect(body).not.toHaveProperty('title');
    expect(body).not.toHaveProperty('returningOfficerUserId');
  });

  it('refuses to edit an election past nominations', async () => {
    signInAs(GOVERNANCE_ADMIN, GOVERNANCE_PREMIUM);
    mockApi({
      'GET /society/settings': settings,
      'GET /elections/12': ok(electionDetailRaw({ status: 'POLLING' })),
    });
    wrap(<ElectionEditorScreen electionId={12} />);
    expect(await screen.findByText('This election can no longer be edited')).toBeInTheDocument();
  });
});
