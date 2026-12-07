import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { err, mockApi, navigationMock, ok, resetAll, search } from '@/test/helpers';
import { signInAs } from '@/test/residentsHelpers';
import {
  GOVERNANCE_OWNER,
  GOVERNANCE_PREMIUM,
  GOVERNANCE_TENANT,
  candidateRaw,
  electionRaw,
  myElectionDetailRaw,
  pageOf,
} from '@/test/governanceFixtures';
import { BALLOT_RECORDED, MyElectionScreen, ballotOf } from './MyElectionScreen';
import { MyElectionsScreen } from './MyElectionsScreen';
import { nominationProblems } from './NominationForm';

vi.mock('next/navigation', () => navigationMock());
vi.setConfig({ testTimeout: 30000 });
beforeEach(() => resetAll());

type Routes = Parameters<typeof mockApi>[0];
function election(routes: Routes, perms = GOVERNANCE_OWNER) {
  signInAs(perms, GOVERNANCE_PREMIUM);
  const api = mockApi(routes);
  render(<MyElectionScreen electionId={12} />);
  return api;
}
const votedRaw = (over: object = {}) =>
  myElectionDetailRaw({
    hasVoted: true,
    canVote: false,
    myState: 'VOTED',
    myCastAt: '2027-01-17T05:00:00.000Z',
    ...over,
  });
const nominationsOpen = (over: object = {}) =>
  myElectionDetailRaw({
    status: 'NOMINATIONS_OPEN',
    canVote: false,
    candidates: [],
    consentRequests: [],
    ...over,
  });

describe('My elections list (11.2)', () => {
  it('lists elections with the next deadline and a vote badge', async () => {
    signInAs(GOVERNANCE_OWNER, GOVERNANCE_PREMIUM);
    mockApi({
      'GET /me/elections': ok(
        [
          electionRaw({
            status: 'POLLING',
            canVote: 1,
            hasVoted: 0,
            nextDeadlineAt: '2027-01-17T12:30:00.000Z',
          }),
        ],
        'OK',
        pageOf(1),
      ),
    });
    render(<MyElectionsScreen />);
    const row = await screen.findByRole('link', { name: /Managing committee election 2027/ });
    expect(row).toHaveAttribute('href', '/resident/elections/12');
    expect(within(row).getByText('Polling')).toBeInTheDocument();
    expect(within(row).getByText('Vote now')).toBeInTheDocument();
    expect(within(row).getByText(/Next deadline 17 Jan 2027/)).toBeInTheDocument();
  });

  it('has an empty state', async () => {
    signInAs(GOVERNANCE_OWNER, GOVERNANCE_PREMIUM);
    mockApi({ 'GET /me/elections': ok([], 'OK', pageOf(0)) });
    render(<MyElectionsScreen />);
    expect(await screen.findByText('No elections')).toBeInTheDocument();
  });
});

describe('My election (11.2, 8.7)', () => {
  it('shows the timeline and candidates with manifestos in name order', async () => {
    election({ 'GET /me/elections/12': ok(myElectionDetailRaw()) });
    const timeline = await screen.findByRole('list', { name: 'Timeline' });
    expect(within(timeline).getAllByRole('listitem')).toHaveLength(6);
    const women = screen.getByRole('region', { name: 'Candidates, Women' });
    expect(
      within(women)
        .getAllByRole('listitem')
        .map(li => li.querySelector('.font-semibold')?.textContent),
    ).toEqual(['Kavita Rao', 'Neha Kapoor', 'Sonal Gupta']);
    expect(within(women).getAllByText('Water audit and solar panels.').length).toBeGreaterThan(0);
  });

  it('casts a secret ballot for the contested category only, with a blank allowed', async () => {
    const api = election({
      'GET /me/elections/12': [ok(myElectionDetailRaw()), ok(votedRaw())],
      'POST /me/elections/12/votes': ok({ cast: true, castAt: null }),
    });
    const user = userEvent.setup();
    const ballot = await screen.findByRole('group', { name: 'Women' });
    expect(screen.queryByRole('group', { name: 'General' })).toBeNull();
    expect(screen.getByText(/Not on the ballot \(no contest\): General/)).toBeInTheDocument();
    await user.click(within(ballot).getByLabelText('Sonal Gupta'));
    await user.click(within(ballot).getByLabelText('Kavita Rao'));
    expect(within(ballot).getByLabelText('Neha Kapoor')).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Review my ballot' }));
    const dialog = screen.getByRole('dialog', { name: 'Confirm your ballot' });
    expect(dialog).toHaveTextContent('Women: Sonal Gupta, Kavita Rao');
    await user.click(within(dialog).getByRole('button', { name: 'Cast my ballot' }));
    expect(await screen.findByText(BALLOT_RECORDED)).toBeInTheDocument();
    expect(api.last('POST', '/me/elections/12/votes')?.body).toEqual({
      choices: [{ seatCategoryKey: 'WOMEN', candidateIds: [303, 301] }],
    });
    const init = api.fn.mock.calls.find(c => String(c[0]).endsWith('/votes'))![1] as RequestInit;
    expect(new Headers(init.headers as HeadersInit).get('Idempotency-Key')).toBeNull();
    expect(screen.queryByRole('group', { name: 'Women' })).toBeNull();
  });

  it('accepts a blank ballot', async () => {
    const api = election({
      'GET /me/elections/12': [ok(myElectionDetailRaw()), ok(votedRaw())],
      'POST /me/elections/12/votes': ok({ cast: true, castAt: null }),
    });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Review my ballot' }));
    expect(screen.getByRole('dialog')).toHaveTextContent('Women: Blank (no candidate)');
    await user.click(screen.getByRole('button', { name: 'Cast my ballot' }));
    expect(await screen.findByText(BALLOT_RECORDED)).toBeInTheDocument();
    expect(api.last('POST', '/me/elections/12/votes')?.body).toEqual(ballotOf(['WOMEN'], {}));
  });

  it('shows the ballot error inside the confirm step', async () => {
    election({
      'GET /me/elections/12': ok(myElectionDetailRaw({ needsReauth: true })),
      'POST /me/elections/12/votes': err(422, 'ELECTION_BALLOT_INVALID'),
    });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Review my ballot' }));
    expect(screen.getByText(/asked to confirm it is you/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Cast my ballot' }));
    expect(
      await within(screen.getByRole('dialog')).findByText(
        'Check your choices: no more candidates than seats.',
      ),
    ).toBeInTheDocument();
  });

  it('highlights the consent request named in ?open= and records consent', async () => {
    search.current = new URLSearchParams('open=301');
    const api = election({
      'GET /me/elections/12': [
        ok(
          nominationsOpen({
            consentRequests: [
              { candidateId: 301, candidateName: 'Kavita Rao', role: 'SECONDER', consent: 'PENDING' },
            ],
          }),
        ),
        ok(
          nominationsOpen({
            consentRequests: [
              { candidateId: 301, candidateName: 'Kavita Rao', role: 'SECONDER', consent: 'CONSENTED' },
            ],
          }),
        ),
      ],
      'POST /me/elections/12/nominations/301/consent': ok(candidateRaw({ seconderConsent: 'CONSENTED' })),
      'GET /me/dues': ok({ units: [{ unitId: 3302, unitLabel: 'B-302' }] }),
    });
    const user = userEvent.setup();
    const item = await screen.findByText('Kavita Rao', { selector: 'p' });
    expect(item.closest('li')).toHaveAttribute('id', 'consent-301');
    expect(item.closest('li')?.className).toMatch(/ring-2/);
    await user.click(within(item.closest('li')!).getByRole('button', { name: 'Consent' }));
    expect(await screen.findByText('Your consent is recorded.')).toBeInTheDocument();
    expect(api.last('POST', '/me/elections/12/nominations/301/consent')?.body).toEqual({
      decision: 'CONSENT',
    });
    expect(await screen.findByText('Consented')).toBeInTheDocument();
  });

  it('files my nomination and shows the eligibility refusal', async () => {
    const filed = nominationsOpen({ myNomination: candidateRaw({ userId: 101 }) });
    const api = election({
      'GET /me/elections/12': [ok(nominationsOpen()), ok(filed)],
      'GET /me/dues': ok({ units: [{ unitId: 3302, unitLabel: 'B-302' }] }),
      'GET /me/governance/people': ok([
        { userId: 202, name: 'Rahul Mehta', unitLabel: 'A-202' },
        { userId: 203, name: 'Sunil Patil', unitLabel: 'B-203' },
      ]),
      'POST /me/elections/12/nominations': [
        err(422, 'NOMINATION_NOT_ELIGIBLE', [
          {
            field: 'unitId',
            message: 'The candidate does not meet the candidate rules',
            code: 'DUES',
            reasons: ['DUES', 'MIN_TENURE'],
          },
        ]),
        ok(candidateRaw()),
      ],
    });
    const user = userEvent.setup();
    const form = await screen.findByRole('form', { name: 'File my nomination' });
    await user.click(within(form).getByRole('button', { name: 'File my nomination' }));
    expect(within(form).getByText('Choose your proposer.')).toBeInTheDocument();
    await user.selectOptions(within(form).getByLabelText(/Seat category/), 'WOMEN');
    await user.type(within(form).getByLabelText(/Proposer/), 'Ra');
    await user.click(await within(form).findByRole('button', { name: /Rahul Mehta/ }));
    await user.type(within(form).getByLabelText(/Seconder/), 'Ra');
    // The proposer is not offered again as seconder.
    const found = await within(form).findByRole('list', { name: 'Seconder: people found' });
    expect(within(found).queryByText('Rahul Mehta')).not.toBeInTheDocument();
    await user.click(within(found).getByRole('button', { name: /Sunil Patil/ }));
    expect(
      api.fn.mock.calls.map(c => String(c[0])).filter(u => u.includes('/me/governance/people'))[0],
    ).toContain('purpose=ELECTION_SPONSOR&refId=12&q=Ra&limit=8');
    await user.type(within(form).getByLabelText(/Manifesto/), 'Solar panels.');
    await user.click(within(form).getByRole('button', { name: 'File my nomination' }));
    expect(
      await screen.findByText(
        'The candidate does not meet the nomination rules. The flat has outstanding dues, the candidate has not held the flat long enough.',
      ),
    ).toBeInTheDocument();
    expect(api.last('POST', '/me/elections/12/nominations')?.body).toEqual({
      unitId: 3302,
      seatCategoryKey: 'WOMEN',
      proposerUserId: 202,
      seconderUserId: 203,
      manifesto: 'Solar panels.',
    });
    await user.click(within(form).getByRole('button', { name: 'File my nomination' }));
    expect(await screen.findByText(/Your nomination is filed/)).toBeInTheDocument();
    expect(await screen.findByText('Submitted')).toBeInTheDocument();
    expect(screen.getByText('Seconder Sunil Patil: consent pending')).toBeInTheDocument();
  });

  it('withdraws my nomination before the deadline', async () => {
    const mine = candidateRaw({ status: 'ACCEPTED', seconderConsent: 'CONSENTED' });
    const api = election({
      'GET /me/elections/12': [
        ok(nominationsOpen({ status: 'WITHDRAWAL', myNomination: mine })),
        ok(nominationsOpen({ status: 'WITHDRAWAL', myNomination: { ...mine, status: 'WITHDRAWN' } })),
      ],
      'POST /me/elections/12/nominations/301/withdraw': ok(candidateRaw({ status: 'WITHDRAWN' })),
    });
    await userEvent.setup().click(await screen.findByRole('button', { name: 'Withdraw my nomination' }));
    expect(await screen.findByText('Your nomination is withdrawn.')).toBeInTheDocument();
    expect(api.last('POST', '/me/elections/12/nominations/301/withdraw')).toBeTruthy();
    expect(await screen.findByText('Withdrawn')).toBeInTheDocument();
  });

  it('shows the ineligible reason and no ballot', async () => {
    election({
      'GET /me/elections/12': ok(
        myElectionDetailRaw({ canVote: false, myState: 'INELIGIBLE', myIneligibleReason: 'DUES' }),
      ),
    });
    expect(await screen.findByText('Not eligible: outstanding dues')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Review my ballot' })).toBeNull();
  });

  it('hides nominating and consent buttons from a view-only tenant', async () => {
    election(
      { 'GET /me/elections/12': ok(myElectionDetailRaw({ status: 'NOMINATIONS_OPEN', canVote: false })) },
      GOVERNANCE_TENANT,
    );
    await screen.findByText('Consent requests');
    expect(screen.queryByRole('button', { name: 'Consent' })).toBeNull();
    expect(screen.queryByRole('form', { name: 'File my nomination' })).toBeNull();
  });

  it('shows the declared results', async () => {
    election({
      'GET /me/elections/12': ok(
        votedRaw({
          status: 'RESULTS_DECLARED',
          results: {
            status: 'RESULTS_DECLARED',
            ballotsCast: 58,
            blankBallots: 1,
            eligibleCount: 70,
            categories: [
              {
                key: 'WOMEN',
                label: 'Women',
                seats: 2,
                contested: true,
                tiePending: false,
                candidates: [
                  { id: 303, name: 'Sonal Gupta', voteCount: 30, rank: 2, tieFlag: false },
                  { id: 301, name: 'Kavita Rao', voteCount: 40, rank: 1, tieFlag: false },
                  { id: 302, name: 'Neha Kapoor', voteCount: 12, rank: 3, tieFlag: false },
                ],
              },
            ],
            elected: [
              { candidateId: 301, userId: 201, name: 'Kavita Rao', seatCategoryKey: 'WOMEN', rank: 1 },
              { candidateId: 303, userId: 204, name: 'Sonal Gupta', seatCategoryKey: 'WOMEN', rank: 2 },
            ],
            resultHash: 'e'.repeat(64),
            resultsDeclaredAt: '2027-01-18T06:00:00.000Z',
            committeeTermId: 77,
          },
        }),
      ),
    });
    const women = await screen.findByRole('region', { name: 'Results, Women' });
    const rows = within(women).getAllByRole('listitem');
    expect(rows.map(r => r.textContent)).toEqual([
      'Kavita RaoElected40',
      'Sonal GuptaElected30',
      'Neha Kapoor12',
    ]);
    expect(screen.getByText(/Turnout 58 of 70 .* Blank ballots 1/)).toBeInTheDocument();
    expect(screen.getByText(BALLOT_RECORDED)).toBeInTheDocument();
  });

  it('checks the nomination fields before sending', () => {
    expect(
      nominationProblems({
        unitId: '',
        seatCategoryKey: 'GENERAL',
        proposer: null,
        seconder: null,
        manifesto: 'x'.repeat(2001),
      }),
    ).toEqual({
      unitId: 'Choose the flat you stand from.',
      proposerUserId: 'Choose your proposer.',
      seconderUserId: 'Choose your seconder.',
      manifesto: 'Keep the manifesto to 2000 characters.',
    });
  });

  it('waits for the election proxy form until polling', async () => {
    const api = election({
      'GET /me/elections/12': ok(nominationsOpen({ proxyAllowed: 1 })),
      'GET /me/dues': ok({ units: [] }),
      'POST /me/elections/12/proxy': ok({ proxyStatus: 'PENDING_VERIFICATION' }),
      'GET /me/governance/people': ok([{ userId: 230, name: 'Kiran Rao', unitLabel: 'C-230' }]),
    });
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText(/Proxy holder/), 'Ki');
    await user.click(await screen.findByRole('button', { name: /Kiran Rao/ }));
    await user.click(screen.getByRole('button', { name: 'Appoint proxy' }));
    await waitFor(() =>
      expect(api.last('POST', '/me/elections/12/proxy')?.body).toEqual({ holderUserId: 230 }),
    );
  });
});
