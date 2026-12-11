import { render, renderHook, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { mockApi, navigationMock, ok, resetAll, router, sampleMe } from '@/test/helpers';
import { signInAs } from '@/test/residentsHelpers';
import {
  GOVERNANCE_ADMIN,
  GOVERNANCE_MEMBER,
  GOVERNANCE_OWNER,
  GOVERNANCE_PREMIUM,
  GOVERNANCE_TENANT,
  myPollDetailRaw,
  quorumRaw,
} from '@/test/governanceFixtures';
import { ADMIN_NAV, activeHref, visibleAdminNav } from '@/components/setup/AdminNav';
import { RESIDENT_DESTINATIONS as RESIDENT_NAV } from '@/components/resident/destinations';
import { adminLink, residentLink } from '@/components/notifications/format';
import { ApiError } from '@/lib/apiClient';
import {
  bpLabel,
  earliestDateOf,
  earliestMeetingDate,
  fieldLabel,
  governanceError,
  nextDeadline,
  participationMet,
  passRuleMet,
  quorumRequired,
  resolutionOutcome,
  routeId,
  seatsProblem,
  timelineProblem,
  turnoutLabel,
} from './format';
import { GovernanceIndex } from './GovernanceIndex';
import { GovernancePlanGate } from './GovernancePlanGate';
import { useGovernanceCaps, useQuorum } from './hooks';
import { GovernancePlaceholder } from './GovernancePlaceholder';
import { MyPollScreen } from './me/MyPollScreen';

const redirect = vi.fn((url: string) => {
  throw new Error(`NEXT_REDIRECT ${url}`);
});
vi.mock('next/navigation', () => ({
  ...navigationMock(),
  redirect: (url: string) => redirect(url),
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND');
  },
}));

import MinutesAlias from '@/app/(admin)/admin/governance/meetings/[meetingId]/minutes/page';
import OfficerPage from '@/app/(admin)/admin/governance/elections/[electionId]/officer/page';

beforeEach(() => resetAll());

describe('plan gate and index', () => {
  it('gates by permission, then plan, and lets any-of keys in', async () => {
    signInAs([], GOVERNANCE_PREMIUM);
    const a = render(
      <GovernancePlanGate>
        <p>inside</p>
      </GovernancePlanGate>,
    );
    expect(await screen.findByText('You do not have access')).toBeInTheDocument();
    a.unmount();
    signInAs(GOVERNANCE_ADMIN, []);
    const b = render(
      <GovernancePlanGate title="Polls" view="governance.polls.view" feature="governance.polls_engine">
        <p>inside</p>
      </GovernancePlanGate>,
    );
    expect(await screen.findByText(/Polls is not (part of|available in) your/)).toBeInTheDocument();
    b.unmount();
    // a resident page never offers plans (browser test bug 19)
    signInAs([...GOVERNANCE_OWNER, 'settings.subscription.view'], []);
    const r = render(
      <GovernancePlanGate title="Polls" view="resident.polls.view" feature="governance.polls_engine">
        <p>inside</p>
      </GovernancePlanGate>,
    );
    expect(await screen.findByText("Your society's plan does not include Polls.")).toBeInTheDocument();
    expect(screen.queryByText('See plans')).toBeNull();
    r.unmount();
    signInAs(GOVERNANCE_TENANT, GOVERNANCE_PREMIUM);
    render(
      <GovernancePlanGate
        title="Elections"
        view={['governance.elections.view', 'resident.polls.view']}
        feature="governance.society_elections"
      >
        <p>inside</p>
      </GovernancePlanGate>,
    );
    expect(await screen.findByText('inside')).toBeInTheDocument();
  });

  it('opens the first area the member may see', async () => {
    signInAs(['governance.polls.view'], GOVERNANCE_PREMIUM);
    render(<GovernanceIndex />);
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/admin/governance/polls'));
  });

  it('says so when no area is open, and shows the plan prompt below Premium', async () => {
    signInAs(['governance.meetings.view'], ['governance.polls_engine']);
    const a = render(<GovernanceIndex />);
    expect(await screen.findByText('Nothing to show')).toBeInTheDocument();
    a.unmount();
    signInAs(GOVERNANCE_ADMIN, []);
    render(<GovernanceIndex />);
    expect(await screen.findByText(/Governance is not (part of|available in) your/)).toBeInTheDocument();
    expect(router.replace).not.toHaveBeenCalled();
  });

  it('keeps the stand-in, and the part screens no longer render it', async () => {
    const a = render(<GovernancePlaceholder title="Meetings" spec="11.1" />);
    expect(screen.getByTestId('governance-placeholder')).toHaveTextContent('Meetings');
    a.unmount();
    // Part D replaced the resident poll placeholder with the real screen (GET /me/polls/:id).
    signInAs(GOVERNANCE_OWNER, GOVERNANCE_PREMIUM);
    mockApi({ 'GET /me/polls/55': ok(myPollDetailRaw()) });
    render(<MyPollScreen pollId={55} />);
    expect(
      await screen.findByRole('heading', { name: 'CCTV upgrade for the parking level' }),
    ).toBeInTheDocument();
    expect(screen.queryByTestId('governance-placeholder')).toBeNull();
  });
});

describe('route pages', () => {
  it('redirects the minutes alias to the Minutes tab and refuses bad ids', async () => {
    await expect(
      MinutesAlias({
        params: Promise.resolve({ meetingId: '41' }),
        searchParams: Promise.resolve({ x: '1' }),
      }),
    ).rejects.toThrow('NEXT_REDIRECT /admin/governance/meetings/41?tab=minutes&x=1');
    await expect(
      MinutesAlias({ params: Promise.resolve({ meetingId: '0' }), searchParams: Promise.resolve({}) }),
    ).rejects.toThrow('NEXT_NOT_FOUND');
    await expect(OfficerPage({ params: Promise.resolve({ electionId: 'abc' }) })).rejects.toThrow(
      'NEXT_NOT_FOUND',
    );
    // BE README D16: the officer desk needs `governance.elections.view`; `resident.polls.view` alone is not enough.
    const officer = await OfficerPage({ params: Promise.resolve({ electionId: '12' }) });
    expect(officer.props.view).toBe('governance.elections.view');
    expect(routeId('12')).toBe(12);
    expect(routeId('012')).toBeNull();
  });
});

describe('capabilities', () => {
  it('gives the chairman everything on Premium', () => {
    signInAs(GOVERNANCE_ADMIN, GOVERNANCE_PREMIUM);
    const { result } = renderHook(() => useGovernanceCaps());
    const c = result.current;
    expect(c.inPlan).toBe(true);
    expect(c.meetings).toMatchObject({ publish: true, run: true, qr: true, quorum: true, proxyVerify: true });
    expect(c.resolutions.fromPoll).toBe(true);
    expect(c.polls).toMatchObject({ publish: true, formal: true, exportNamed: true });
    expect(c.elections).toMatchObject({ announce: true, officerDesk: true });
    expect(c.me.vote).toBe(false);
  });

  it('lets a committee member draft but not publish, and an owner vote and act', () => {
    signInAs(GOVERNANCE_MEMBER, GOVERNANCE_PREMIUM);
    const m = renderHook(() => useGovernanceCaps()).result.current;
    expect(m.meetings).toMatchObject({ read: true, create: true, publish: false, run: false });
    expect(m.minutes).toMatchObject({ draft: true, erratum: false });
    expect(m.polls.read).toBe(false);
    signInAs(GOVERNANCE_OWNER, GOVERNANCE_PREMIUM);
    const o = renderHook(() => useGovernanceCaps()).result.current;
    expect(o.me).toMatchObject({ meetings: true, act: true, vote: true, nominate: true, home: true });
    expect(o.elections.officerDesk).toBe(true);
    signInAs(GOVERNANCE_TENANT, GOVERNANCE_PREMIUM);
    const t = renderHook(() => useGovernanceCaps()).result.current;
    expect(t.me).toMatchObject({ vote: true, act: false, nominate: false });
  });

  it('polls the quorum while live', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      signInAs(GOVERNANCE_ADMIN, GOVERNANCE_PREMIUM);
      const api = mockApi({
        'GET /meetings/41/quorum': [ok(quorumRaw()), ok(quorumRaw({ presentCount: 20, reached: true }))],
      });
      const { result } = renderHook(() => useQuorum(41, true, 3000));
      await waitFor(() => expect(result.current.data?.presentCount).toBe(19));
      await vi.advanceTimersByTimeAsync(3100);
      await waitFor(() => expect(result.current.data?.reached).toBe(true));
      expect(api.calls.filter(c => c.path === '/meetings/41/quorum').length).toBeGreaterThanOrEqual(2);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('nav entries and deep links', () => {
  const hrefs = (perms: string[], features: string[]) => {
    signInAs(perms, features);
    return visibleAdminNav(sampleMe({ permissions: perms, features })).flatMap(g => g.items.map(i => i.href));
  };
  it('lists the Governance group with each area behind its key and plan', () => {
    const group = ADMIN_NAV.find(g => g.title === 'Governance');
    expect(group?.items.map(i => i.label)).toEqual([
      'Meetings',
      'Resolutions',
      'Action items',
      'Polls',
      'Elections',
      'Governance settings',
    ]);
    expect(hrefs(GOVERNANCE_ADMIN, GOVERNANCE_PREMIUM)).toEqual(
      expect.arrayContaining([
        '/admin/governance/meetings',
        '/admin/governance/polls',
        '/admin/governance/elections',
        '/admin/governance/resolutions',
        '/admin/governance/action-items',
        '/admin/settings/governance',
      ]),
    );
    expect(hrefs(GOVERNANCE_MEMBER, GOVERNANCE_PREMIUM)).not.toContain('/admin/governance/polls');
    expect(hrefs(GOVERNANCE_ADMIN, [])).not.toContain('/admin/governance/meetings');
    expect(activeHref('/admin/governance/meetings/41/run')).toBe('/admin/governance/meetings');
    expect(activeHref('/admin/settings/governance')).toBe('/admin/settings/governance');
  });

  it('has the resident entries behind `resident.polls.view` and their plan keys', () => {
    const byHref = (h: string) => RESIDENT_NAV.find(i => i.href === h);
    expect(byHref('/resident/community/governance')).toMatchObject({
      keys: ['resident.polls.view'],
      feature: 'governance.governance_timeline',
    });
    expect(byHref('/resident/community/meetings')?.feature).toBe('governance.meeting_scheduler');
    expect(byHref('/resident/community/polls')).toMatchObject({
      label: 'Polls and votes',
      feature: 'governance.polls_engine',
    });
    expect(byHref('/resident/community/elections')?.feature).toBe('governance.society_elections');
  });

  it('maps the module 22 notification deep links', () => {
    expect(adminLink('/meetings/41')).toBe('/admin/governance/meetings/41');
    expect(adminLink('/governance/meetings/41/minutes')).toBe('/admin/governance/meetings/41/minutes');
    expect(adminLink('/meetings/41/run')).toBe('/admin/governance/meetings/41/run');
    expect(adminLink('/polls/55')).toBe('/admin/governance/polls/55');
    expect(adminLink('/polls/55/results')).toBe('/admin/governance/polls/55');
    expect(adminLink('/elections/12/officer')).toBe('/admin/governance/elections/12/officer');
    expect(adminLink('/elections/12/nominations/301')).toBe('/admin/governance/elections/12');
    expect(adminLink('/resolutions/71')).toBe('/admin/governance/resolutions?open=71');
    expect(adminLink('/action-items/610')).toBe('/admin/governance/action-items?open=610');
    expect(adminLink('/action-items')).toBe('/admin/governance/action-items');
    expect(adminLink('/meetings')).toBe('/admin/governance/meetings');
    expect(adminLink('/admin/governance/polls/55')).toBe('/admin/governance/polls/55');
    // The `{{link}}` values of BE README 3.6, member app.
    expect(adminLink('/governance/meetings')).toBe('/admin/governance/meetings');
    expect(adminLink('/governance/meetings/41')).toBe('/admin/governance/meetings/41');
    expect(adminLink('/governance/action-items/610')).toBe('/admin/governance/action-items?open=610');
    expect(adminLink('/governance/polls/55')).toBe('/admin/governance/polls/55');
    expect(adminLink('/governance/elections/12')).toBe('/admin/governance/elections/12');
    expect(residentLink('/me/meetings/41')).toBe('/resident/community/meetings/41');
    expect(residentLink('/meetings/41')).toBe('/resident/community/meetings/41');
    expect(residentLink('/me/polls/55')).toBe('/resident/community/polls/55');
    expect(residentLink('/me/polls')).toBe('/resident/community/polls');
    expect(residentLink('/me/elections/12')).toBe('/resident/community/elections/12');
    expect(residentLink('/me/elections/12/nominations/301/consent')).toBe(
      '/resident/community/elections/12?open=301',
    );
    expect(residentLink('/me/governance/home')).toBe('/resident/community/governance');
    expect(residentLink('/me/action-items')).toBe('/resident/community/governance');
    expect(residentLink('/resolutions/71')).toBe('/resident/community/governance');
    // Earlier modules keep their links.
    expect(residentLink('/notices/12')).toBe('/resident/community/notices/12');
    expect(adminLink('/vendors/bills/207')).toBe('/admin/vendors?tab=bills&open=207');
  });
});

describe('format helpers (BR-22 previews and errors)', () => {
  it('works out the notice date and reads it from the 422', () => {
    expect(earliestMeetingDate('2026-10-30', 14)).toBe('2026-11-14');
    const e = new ApiError(422, 'NOTICE_PERIOD_TOO_SHORT', 'x', [
      { field: 'scheduledStartAt', message: 'short', earliestDate: '2026-11-14' } as never,
    ]);
    expect(earliestDateOf(e)).toBe('2026-11-14');
    expect(governanceError(e)).toMatch(/earliest valid date is 2026-11-14/);
    // the adjourn refusal keeps the server text, which says from when (browser test bug 15)
    const wait = 'You can adjourn for want of quorum from 7 Dec 2026, 1:30 pm (the scheduled start)';
    expect(governanceError(new ApiError(422, 'QUORUM_WAIT_NOT_ELAPSED', wait))).toBe(wait);
  });

  it('computes quorum, majority, pass rule and participation like the spec examples', () => {
    expect(quorumRequired({ rule: 'LOWER_OF', fractionBp: 3333, fixed: 20 }, 72)).toBe(20);
    expect(quorumRequired({ rule: 'MAJORITY', fractionBp: null, fixed: null }, 9)).toBe(5);
    expect(quorumRequired({ rule: 'FIXED', fractionBp: null, fixed: 50 }, 9)).toBe(9);
    expect(resolutionOutcome('ORDINARY', { for: 31, against: 9 })).toBe('PASSED');
    expect(resolutionOutcome('SPECIAL', { for: 30, against: 15 })).toBe('PASSED');
    expect(resolutionOutcome('SPECIAL', { for: 29, against: 16 })).toBe('FAILED');
    expect(resolutionOutcome('SPECIAL', { for: 0, against: 0 })).toBe('FAILED');
    expect(resolutionOutcome('ORDINARY', { for: 4, against: 4 }, 'TWO_THIRDS', 'FOR')).toBe('PASSED');
    expect(resolutionOutcome('SPECIAL', { for: 30, against: 10 }, 'THREE_QUARTERS')).toBe('PASSED');
    expect(passRuleMet('SIMPLE_MAJORITY', 30, 38)).toBe(true);
    expect(passRuleMet('TWO_THIRDS', 20, 31)).toBe(false);
    expect(passRuleMet('NONE', 1, 1)).toBeNull();
    expect(passRuleMet('THREE_QUARTERS', 0, 0)).toBe(false);
    expect(participationMet(5000, 31, 64)).toBe(false);
    expect(participationMet(5000, 32, 64)).toBe(true);
    expect(bpLabel(3333)).toBe('33.33 %');
    expect(turnoutLabel(41, 72)).toBe('41 of 72 (56.9 %)');
  });

  it('checks the election timeline and seats', () => {
    const t = {
      nominationsOpenAt: '2027-01-05T04:30:00Z',
      nominationsCloseAt: '2027-01-10T12:30:00Z',
      scrutinyEndsAt: '2027-01-12T12:30:00Z',
      withdrawalDeadlineAt: '2027-01-14T12:30:00Z',
      pollingOpensAt: '2027-01-17T03:30:00Z',
      pollingClosesAt: '2027-01-17T12:30:00Z',
    };
    expect(timelineProblem(t)).toBeNull();
    expect(timelineProblem({ ...t, pollingClosesAt: '2027-01-17T06:30:00Z' })?.field).toBe('pollingClosesAt');
    expect(timelineProblem({ ...t, scrutinyEndsAt: '2027-01-11T00:30:00Z' })?.field).toBe('scrutinyEndsAt');
    expect(timelineProblem({ ...t, nominationsOpenAt: '' })?.field).toBe('nominationsOpenAt');
    expect(nextDeadline('POLLING', t)).toBe(t.pollingClosesAt);
    expect(nextDeadline('DRAFT', t)).toBeNull();
    const cats = [
      { key: 'GENERAL', label: 'General', seats: 7 },
      { key: 'WOMEN', label: 'Women', seats: 2 },
    ];
    expect(seatsProblem(9, cats)).toBeNull();
    expect(seatsProblem(10, cats)).toMatch(/add up to 9/);
    expect(seatsProblem(9, [...cats].reverse())).toMatch(/GENERAL/);
    expect(seatsProblem(2, cats)).toMatch(/3 to 25/);
  });

  it('reads error texts and field names', () => {
    expect(governanceError(new ApiError(409, 'POLL_ALREADY_VOTED', 'x'))).toMatch(/already been cast/);
    expect(
      governanceError(
        new ApiError(400, 'VALIDATION_FAILED', 'x', [{ field: 'options.2.label', message: 'duplicate' }]),
      ),
    ).toBe('Option 3, label: duplicate.');
    expect(fieldLabel('dueDate')).toBe('Due date');
    expect(fieldLabel('minParticipationBp')).toBe('Min participation');
    expect(
      governanceError(
        new ApiError(422, 'NOMINATION_NOT_ELIGIBLE', 'x', [{ field: 'unitId', message: 'Outstanding dues' }]),
      ),
    ).toMatch(/nomination rules\. Outstanding dues\./);
    expect(
      governanceError(
        new ApiError(422, 'NOMINATION_NOT_ELIGIBLE', 'x', [
          { field: 'unitId', message: 'The candidate does not meet the candidate rules', code: 'NOT_OWNER' },
        ]),
      ),
    ).toBe('The candidate does not meet the nomination rules. The candidate is not an owner of the flat.');
    expect(governanceError(new ApiError(403, 'ELECTION_RESULTS_HIDDEN', 'x'))).toMatch(/not available until/);
    expect(governanceError(new Error('boom'))).toBe('boom');
  });
});
