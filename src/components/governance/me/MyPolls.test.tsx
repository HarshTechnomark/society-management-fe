import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { configureApiClient } from '@/lib/apiClient';
import { err, mockApi, navigationMock, ok, resetAll } from '@/test/helpers';
import { signInAs } from '@/test/residentsHelpers';
import {
  GOVERNANCE_OWNER,
  GOVERNANCE_PREMIUM,
  myPollDetailRaw,
  pageOf,
  pollOptionRaw,
  pollRaw,
  pollResultsRaw,
} from '@/test/governanceFixtures';
import { mapMyPollDetail } from '@/services/governanceMappers';
import {
  MyPollScreen,
  RESULTS_HIDDEN,
  TURNOUT_NOT_REACHED,
  VOTE_RECORDED,
  pickProblem,
  togglePick,
} from './MyPollScreen';
import { MyPollsScreen } from './MyPollsScreen';

vi.mock('next/navigation', () => navigationMock());
vi.setConfig({ testTimeout: 30000 });
beforeEach(() => resetAll());

type Routes = Parameters<typeof mockApi>[0];
function poll(routes: Routes) {
  signInAs(GOVERNANCE_OWNER, GOVERNANCE_PREMIUM);
  const api = mockApi(routes);
  render(<MyPollScreen pollId={55} />);
  return api;
}
const voted = (over: object = {}) =>
  myPollDetailRaw({
    hasVoted: true,
    myState: 'VOTED',
    myCastAt: '2026-12-02T05:30:00.000Z',
    canVote: false,
    ...over,
  });
const headersOf = (api: ReturnType<typeof mockApi>, path: string) =>
  new Headers(
    (api.fn.mock.calls.find(c => String(c[0]).includes(path))![1] as RequestInit).headers as HeadersInit,
  );

describe('My polls list (11.2)', () => {
  it('shows open polls with a voted badge and past ones', async () => {
    signInAs(GOVERNANCE_OWNER, GOVERNANCE_PREMIUM);
    const api = mockApi({
      'GET /me/polls': [
        ok(
          [
            pollRaw({ hasVoted: 1 }),
            pollRaw({ id: 56, title: 'Gym hours', isAnonymous: 0, pollKind: 'FORMAL', hasVoted: 0 }),
          ],
          'OK',
          pageOf(2),
        ),
        ok([], 'OK', pageOf(0)),
      ],
    });
    render(<MyPollsScreen />);
    const cctv = await screen.findByRole('link', { name: /CCTV upgrade/ });
    expect(cctv).toHaveAttribute('href', '/resident/polls/55');
    expect(within(cctv).getByText('Voted')).toBeInTheDocument();
    expect(within(cctv).getByText('Secret ballot')).toBeInTheDocument();
    const gym = screen.getByRole('link', { name: /Gym hours/ });
    expect(within(gym).getByText('Not voted')).toBeInTheDocument();
    expect(within(gym).getByText('Formal')).toBeInTheDocument();
    expect(new URL(String(api.fn.mock.calls[0][0])).searchParams.get('status')).toBe('SCHEDULED,OPEN');
    await userEvent.setup().click(screen.getByRole('tab', { name: 'Past' }));
    expect(await screen.findByText('No past polls')).toBeInTheDocument();
    // BE /me/polls accepts SCHEDULED|OPEN|CLOSED|CLOSED_INVALID only (browser test bug 3)
    expect(new URL(String(api.fn.mock.calls.at(-1)![0])).searchParams.get('status')).toBe(
      'CLOSED,CLOSED_INVALID',
    );
  });
});

describe('My poll vote screen (11.2, 8.6)', () => {
  it('confirms, casts without an Idempotency-Key and then shows only "Your vote is recorded"', async () => {
    const api = poll({
      'GET /me/polls/55': [ok(myPollDetailRaw()), ok(voted())],
      'POST /me/polls/55/votes': ok({ cast: true, castAt: '2026-12-02T05:30:00.000Z' }),
    });
    const user = userEvent.setup();
    const review = await screen.findByRole('button', { name: 'Review my vote' });
    expect(review).toBeDisabled();
    const radios = screen.getAllByRole('radio');
    expect(radios.map(r => r.closest('label')?.textContent)).toEqual([
      'Yes, upgrade the CCTV',
      'No',
      'Abstain',
    ]);
    await user.click(screen.getByLabelText('No'));
    await user.click(screen.getByLabelText('Yes, upgrade the CCTV'));
    await user.click(review);
    const dialog = screen.getByRole('dialog', { name: 'Confirm your vote' });
    expect(within(dialog).getByText('Yes, upgrade the CCTV')).toBeInTheDocument();
    expect(within(dialog).getByText('A vote cannot be changed once it is cast.')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Cast my vote' }));

    expect(await screen.findByText(VOTE_RECORDED)).toBeInTheDocument();
    expect(api.last('POST', '/me/polls/55/votes')?.body).toEqual({ optionIds: [901] });
    expect(headersOf(api, '/votes').get('Idempotency-Key')).toBeNull();
    expect(screen.queryByRole('dialog')).toBeNull();
    // The choice is not on screen after the cast (anonymous poll).
    expect(screen.queryByText('Yes, upgrade the CCTV')).toBeNull();
    expect(screen.queryByText(/You chose/)).toBeNull();
    expect(window.location.search).toBe('');
  });

  it('re-authenticates for a FORMAL poll and retries the same ballot', async () => {
    const stepUp = vi.fn(async () => true);
    configureApiClient({ stepUp });
    const formal = myPollDetailRaw({ pollKind: 'FORMAL', needsReauth: true });
    const api = poll({
      'GET /me/polls/55': [ok(formal), ok(voted({ pollKind: 'FORMAL' }))],
      'POST /me/polls/55/votes': [err(401, 'REAUTH_REQUIRED'), ok({ cast: true, castAt: null })],
    });
    const user = userEvent.setup();
    await user.click(await screen.findByLabelText('No'));
    await user.click(screen.getByRole('button', { name: 'Review my vote' }));
    expect(screen.getByText(/You will be asked to confirm it is you/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Cast my vote' }));
    expect(await screen.findByText(VOTE_RECORDED)).toBeInTheDocument();
    expect(stepUp).toHaveBeenCalledTimes(1);
    const casts = api.calls.filter(c => c.path === '/me/polls/55/votes');
    expect(casts.map(c => c.body)).toEqual([{ optionIds: [902] }, { optionIds: [902] }]);
  });

  it('keeps the confirm step open when the re-authentication is not finished', async () => {
    configureApiClient({ stepUp: vi.fn(async () => false) });
    poll({
      'GET /me/polls/55': ok(myPollDetailRaw({ pollKind: 'FORMAL', needsReauth: true })),
      'POST /me/polls/55/votes': err(401, 'REAUTH_REQUIRED'),
    });
    const user = userEvent.setup();
    await user.click(await screen.findByLabelText('No'));
    await user.click(screen.getByRole('button', { name: 'Review my vote' }));
    await user.click(screen.getByRole('button', { name: 'Cast my vote' }));
    const dialog = screen.getByRole('dialog');
    expect(await within(dialog).findByText('Confirm it is you to continue.')).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Cast my vote' })).toBeEnabled();
  });

  it('tells a co-owner that the flat has already voted', async () => {
    poll({
      'GET /me/polls/55': [ok(myPollDetailRaw()), ok(voted())],
      'POST /me/polls/55/votes': err(409, 'POLL_ALREADY_VOTED'),
    });
    const user = userEvent.setup();
    await user.click(await screen.findByLabelText('No'));
    await user.click(screen.getByRole('button', { name: 'Review my vote' }));
    await user.click(screen.getByRole('button', { name: 'Cast my vote' }));
    expect(await screen.findByText('A vote has already been cast for you or your flat.')).toBeInTheDocument();
    expect(await screen.findByText(VOTE_RECORDED)).toBeInTheDocument();
  });

  it('shows the ineligible reason without any amount', async () => {
    poll({
      'GET /me/polls/55': ok({
        poll: pollRaw({ options: [pollOptionRaw()] }),
        myRow: {
          id: 7,
          voterKey: 'U3302',
          state: 'INELIGIBLE',
          ineligibleReasonLabel: 'Not eligible: outstanding dues',
          castAt: null,
          proxyStatus: 'NONE',
        },
        hasVoted: false,
        myChoiceOptionIds: null,
        canVote: false,
        results: null,
      }),
    });
    expect(await screen.findByText('Not eligible: outstanding dues')).toBeInTheDocument();
    expect(screen.queryByRole('radio')).toBeNull();
    expect(screen.queryByText(/₹|Rs /)).toBeNull();
  });

  it('shows my own choice on a NAMED poll and lets me change it when allowed', async () => {
    const api = poll({
      'GET /me/polls/55': [
        ok(voted({ isAnonymous: 0, allowVoteChange: 1, myChoiceOptionIds: [902] })),
        ok(voted({ isAnonymous: 0, allowVoteChange: 1, myChoiceOptionIds: [901] })),
      ],
      'POST /me/polls/55/votes': ok({ cast: true, castAt: null }),
    });
    const user = userEvent.setup();
    expect(await screen.findByText('You chose: No')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Change my vote' }));
    await user.click(screen.getByLabelText('Yes, upgrade the CCTV'));
    await user.click(screen.getByRole('button', { name: 'Review my vote' }));
    expect(screen.getByText('You can change it until the poll closes.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Cast my vote' }));
    expect(await screen.findByText('You chose: Yes, upgrade the CCTV')).toBeInTheDocument();
    expect(api.last('POST', '/me/polls/55/votes')?.body).toEqual({ optionIds: [901] });
  });

  it('shows results by visibility, the few-ballots warning and low turnout', async () => {
    poll({
      'GET /me/polls/55': ok(
        voted({ status: 'CLOSED', outcome: 'PASSED', results: pollResultsRaw({ fewBallots: 1 }) }),
      ),
    });
    const results = await screen.findByRole('list', { name: 'Results' });
    expect(within(results).getAllByRole('listitem')).toHaveLength(3);
    expect(screen.getByText('Passed')).toBeInTheDocument();
    expect(screen.getByText(/Turnout 41 of 64/)).toBeInTheDocument();
    expect(screen.getByText(/individual choices may be guessable/)).toBeInTheDocument();
  });

  it('shows the actual close time and one "Result" heading for a poll without a pass rule (bugs 18, 20)', async () => {
    poll({
      'GET /me/polls/55': ok(
        voted({
          status: 'CLOSED',
          closesAt: '2026-12-08T07:50:00.000Z',
          closedAt: '2026-12-07T08:10:00.000Z',
          results: pollResultsRaw({ outcome: 'NO_RULE' }),
        }),
      ),
    });
    await screen.findByRole('list', { name: 'Results' });
    expect(screen.getAllByText('Result')).toHaveLength(1);
    expect(screen.getByText(/^Closed /)).toBeInTheDocument();
    expect(screen.queryByText(/^Closes /)).toBeNull();
  });

  it('says results are not available yet, or that turnout was too low', async () => {
    poll({ 'GET /me/polls/55': ok(voted({ status: 'CLOSED' })) });
    expect(await screen.findByText(RESULTS_HIDDEN)).toBeInTheDocument();
  });

  it('says minimum turnout was not reached on a CLOSED_INVALID poll', async () => {
    poll({ 'GET /me/polls/55': ok(voted({ status: 'CLOSED_INVALID' })) });
    expect(await screen.findByText(TURNOUT_NOT_REACHED)).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'Results' })).toBeNull();
  });

  it('appoints a proxy when the poll allows proxies', async () => {
    const api = poll({
      'GET /me/polls/55': ok(myPollDetailRaw({ proxyAllowed: 1 })),
      'POST /me/polls/55/proxy': ok({ proxyStatus: 'PENDING_VERIFICATION' }),
      'GET /me/governance/people': ok([{ userId: 210, name: 'Asha Nair', unitLabel: 'A-210' }]),
    });
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText(/Proxy holder/), 'As');
    await user.click(await screen.findByRole('button', { name: /Asha Nair/ }));
    expect(api.fn.mock.calls.map(c => String(c[0])).find(u => u.includes('/me/governance/people'))).toContain(
      'purpose=POLL_PROXY&refId=55',
    );
    await user.click(screen.getByRole('button', { name: 'Appoint proxy' }));
    await waitFor(() => expect(api.last('POST', '/me/polls/55/proxy')?.body).toEqual({ holderUserId: 210 }));
  });
});

describe('choice rules (8.6)', () => {
  const multi = mapMyPollDetail(
    myPollDetailRaw({
      choiceType: 'MULTIPLE',
      minChoices: 2,
      maxChoices: 2,
      options: [
        pollOptionRaw({ id: 1, label: 'A', isPassOption: 0 }),
        pollOptionRaw({ id: 2, label: 'B', isPassOption: 0 }),
        pollOptionRaw({ id: 3, label: 'C', isPassOption: 0 }),
        pollOptionRaw({ id: 9, label: 'Abstain', isAbstain: 1, isPassOption: 0 }),
      ],
    }),
  );
  it('keeps at most max picks and never combines abstain with another option', () => {
    expect(togglePick(multi, [1, 2], 3)).toEqual([1, 2]);
    expect(togglePick(multi, [1, 2], 9)).toEqual([9]);
    expect(togglePick(multi, [9], 1)).toEqual([1]);
    expect(togglePick(multi, [1], 1)).toEqual([]);
  });
  it('needs min picks unless the only pick is abstain', () => {
    expect(pickProblem(multi, [])).toBe('Choose an option.');
    expect(pickProblem(multi, [1])).toBe('Choose at least 2 options.');
    expect(pickProblem(multi, [9])).toBeNull();
    expect(pickProblem(multi, [1, 3])).toBeNull();
  });
});
