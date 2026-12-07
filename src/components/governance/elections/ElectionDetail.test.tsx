import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '@/components/ui/Toast';
import { err, mockApi, navigationMock, ok, resetAll, router, search } from '@/test/helpers';
import { fakeUploader, signInAs } from '@/test/residentsHelpers';
import {
  GOVERNANCE_ADMIN,
  GOVERNANCE_PREMIUM,
  candidateRaw,
  electionDetailRaw,
  electionRollRowRaw,
  pageOf,
} from '@/test/governanceFixtures';
import { mapCandidate } from '@/services/governanceMappers';
import { checkText } from './CandidatesPanel';
import { ElectionDetailScreen } from './ElectionDetailScreen';

vi.mock('next/navigation', () => navigationMock());
vi.setConfig({ testTimeout: 30000 });
beforeEach(() => resetAll());

const wrap = (ui: React.ReactNode) => render(<ToastProvider>{ui}</ToastProvider>);

describe('Election detail', () => {
  it('reads the 22.4 eligibility check { filing, scrutiny } with reason codes', () => {
    const check = (eligibilityCheck: object) => checkText(mapCandidate(candidateRaw({ eligibilityCheck })));
    expect(check({ filing: { at: 'x', passed: true, reasons: [] } })).toBe('Eligibility check passed');
    expect(
      check({
        filing: { at: 'x', passed: true, reasons: [] },
        scrutiny: { at: 'y', passed: false, reasons: ['DUES', 'NOT_RESIDING'] },
      }),
    ).toBe(
      'Eligibility check failed: the flat has outstanding dues, the candidate does not live in the flat',
    );
  });

  it('announces a draft after confirming (step-up on the server) and reloads', async () => {
    signInAs(GOVERNANCE_ADMIN, GOVERNANCE_PREMIUM);
    const api = mockApi({
      'GET /elections/12': [
        ok(electionDetailRaw({ status: 'DRAFT', announcedAt: null, rollFrozenAt: null })),
        ok(electionDetailRaw({ status: 'ANNOUNCED', version: 5 })),
      ],
      'POST /elections/12/announce': ok(electionDetailRaw({ status: 'ANNOUNCED', version: 5 })),
    });
    const user = userEvent.setup();
    wrap(<ElectionDetailScreen electionId={12} />);
    expect(
      await screen.findByRole('heading', { name: 'Managing committee election 2027' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Edit' })).toHaveAttribute(
      'href',
      '/admin/governance/elections/12/edit',
    );
    expect(screen.getByRole('button', { name: 'Delete draft' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Officer desk' })).not.toBeInTheDocument();
    expect(screen.getByRole('list', { name: 'Election progress' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Announce' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Announce' }));
    await waitFor(() => expect(api.last('POST', '/elections/12/announce')?.body).toEqual({ version: 4 }));
    expect(await screen.findByRole('button', { name: 'Cancel election' })).toBeInTheDocument();
  });

  it('shows a section 12 text when announcing fails', async () => {
    signInAs(GOVERNANCE_ADMIN, GOVERNANCE_PREMIUM);
    mockApi({
      'GET /elections/12': ok(electionDetailRaw({ status: 'DRAFT' })),
      'POST /elections/12/announce': err(422, 'ELECTION_ROLL_EMPTY'),
    });
    const user = userEvent.setup();
    wrap(<ElectionDetailScreen electionId={12} />);
    await user.click(await screen.findByRole('button', { name: 'Announce' }));
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Announce' }));
    expect(await screen.findByTestId('election-action-error')).toHaveTextContent(
      'Nobody is on the voter list.',
    );
  });

  it('deletes a draft and goes back to the list', async () => {
    signInAs(GOVERNANCE_ADMIN, GOVERNANCE_PREMIUM);
    const api = mockApi({
      'GET /elections/12': ok(electionDetailRaw({ status: 'DRAFT' })),
      'DELETE /elections/12': ok(null),
    });
    const user = userEvent.setup();
    wrap(<ElectionDetailScreen electionId={12} />);
    await user.click(await screen.findByRole('button', { name: 'Delete draft' }));
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/admin/governance/elections'));
    expect(api.last('DELETE', '/elections/12')?.body).toEqual({ version: 4 });
  });

  it('lists candidates by category and files a paper nomination with the signed form', async () => {
    signInAs(GOVERNANCE_ADMIN, GOVERNANCE_PREMIUM);
    fakeUploader();
    search.current = new URLSearchParams('tab=candidates');
    const api = mockApi({
      'GET /elections/12': ok(electionDetailRaw()),
      'GET /elections/12/candidates': ok([
        candidateRaw(),
        candidateRaw({
          id: 310,
          candidateName: 'Amit Desai',
          seatCategoryKey: 'GENERAL',
          status: 'ACCEPTED',
          proposerConsent: 'CONSENTED',
          seconderConsent: 'CONSENTED',
        }),
      ]),
      'GET /elections/12/sponsors': ok([
        { userId: 220, name: 'Farhan Shaikh', unitId: 3404, unitLabel: 'C-404', voteId: 9001 },
        { userId: 202, name: 'Rahul Mehta', unitLabel: 'A-202', voteId: 9002 },
        { userId: 203, name: 'Sunil Patil', unitLabel: 'B-101', voteId: 9003 },
      ]),
      'GET /residents/units': ok(
        [{ unitId: 3404, unitLabel: 'C-404', buildingId: 3, unitType: 'FLAT', areaSqft: null }],
        'OK',
        {
          pagination: { page: 1, limit: 20, total: 1, totalPages: 1 },
        },
      ),
      'POST /elections/12/nominations': ok(
        candidateRaw({ id: 320, candidateName: 'Farhan Shaikh', filedBy: 'ADMIN' }),
      ),
    });
    const user = userEvent.setup();
    wrap(<ElectionDetailScreen electionId={12} />);
    const general = await screen.findByRole('region', { name: 'Candidates General' });
    expect(within(general).getByText('Amit Desai')).toBeInTheDocument();
    const women = screen.getByRole('region', { name: 'Candidates Women' });
    expect(within(women).getByText('Kavita Rao')).toBeInTheDocument();
    expect(within(women).getByText('Consent pending')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'File a paper nomination' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'File nomination' }));
    expect(await within(dialog).findByText('Attach the signed nomination form.')).toBeInTheDocument();
    expect(api.last('POST', '/elections/12/nominations')).toBeUndefined();

    await user.type(within(dialog).getByLabelText('Candidate'), 'Far');
    await user.click(await within(dialog).findByRole('button', { name: 'Choose Farhan Shaikh (C-404)' }));
    const peopleUrl = new URL(
      String(api.fn.mock.calls.map(c => String(c[0])).findLast(u => u.includes('/elections/12/sponsors'))),
    );
    expect(Object.fromEntries(peopleUrl.searchParams)).toEqual({
      q: 'Far',
      limit: '8',
    });
    expect(api.calls.some(c => c.path === '/members')).toBe(false);
    // the flat comes from the picked roll row (browser test bug 11), no flat search
    expect(within(dialog).getByLabelText('Flat')).toHaveValue('C-404');
    expect(within(dialog).queryByLabelText('Search flat')).toBeNull();
    await user.selectOptions(within(dialog).getByLabelText('Seat category'), 'GENERAL');
    await user.type(within(dialog).getByLabelText('Proposer'), 'Rah');
    await user.click(await within(dialog).findByRole('button', { name: 'Choose Rahul Mehta' }));
    await user.type(within(dialog).getByLabelText('Seconder'), 'Sun');
    await user.click(await within(dialog).findByRole('button', { name: 'Choose Sunil Patil' }));
    await user.upload(
      within(dialog).getByLabelText('Signed nomination form'),
      new File(['%PDF'], 'form.pdf', { type: 'application/pdf' }),
    );
    expect(await within(dialog).findByText('Attached: form.pdf')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'File nomination' }));
    await waitFor(() =>
      expect(api.last('POST', '/elections/12/nominations')?.body).toEqual({
        candidateUserId: 220,
        unitId: 3404,
        seatCategoryKey: 'GENERAL',
        proposerUserId: 202,
        seconderUserId: 203,
        formFileId: 55,
      }),
    );
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('shows the roll with turnout and states only, and the officer desk link for the officer', async () => {
    signInAs(GOVERNANCE_ADMIN, GOVERNANCE_PREMIUM);
    search.current = new URLSearchParams('tab=roll');
    mockApi({
      'GET /elections/12': ok(electionDetailRaw({ status: 'POLLING', isOfficer: true, ballotsCast: 41 })),
      'GET /elections/12/roll': ok(
        [
          electionRollRowRaw({ state: 'VOTED', castAt: '2027-01-17T05:00:00.000Z', castChannel: 'SELF' }),
          electionRollRowRaw({
            id: 8802,
            unitLabel: 'A-101',
            personName: 'Ravi Shah',
            state: 'INELIGIBLE',
            ineligibleReason: 'DUES',
          }),
        ],
        'OK',
        { ...pageOf(2), turnout: { eligible: 70, voted: 41 } },
      ),
    });
    wrap(<ElectionDetailScreen electionId={12} />);
    expect(await screen.findByRole('link', { name: 'Officer desk' })).toHaveAttribute(
      'href',
      '/admin/governance/elections/12/officer',
    );
    expect(await screen.findByText('41 of 70 (58.6 %)')).toBeInTheDocument();
    expect(screen.getByText('Not eligible: outstanding dues')).toBeInTheDocument();
    expect(screen.getAllByText('Voted').length).toBeGreaterThan(0);
    expect(screen.queryByRole('button', { name: 'Announce' })).not.toBeInTheDocument();
  });

  it('cancels an election with a reason', async () => {
    signInAs(GOVERNANCE_ADMIN, GOVERNANCE_PREMIUM);
    const api = mockApi({
      'GET /elections/12': ok(electionDetailRaw()),
      'POST /elections/12/cancel': ok({ id: 12, status: 'CANCELLED', version: 5 }),
    });
    const user = userEvent.setup();
    wrap(<ElectionDetailScreen electionId={12} />);
    await user.click(await screen.findByRole('button', { name: 'Cancel election' }));
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByRole('textbox'), 'Court stay on the election');
    await user.click(within(dialog).getByRole('button', { name: 'Cancel election' }));
    await waitFor(() =>
      expect(api.last('POST', '/elections/12/cancel')?.body).toEqual({
        reason: 'Court stay on the election',
      }),
    );
  });

  it('opens on the results with the elected members and the committee hand-off', async () => {
    signInAs([...GOVERNANCE_ADMIN, 'settings.members.view'], GOVERNANCE_PREMIUM);
    mockApi({
      'GET /elections/12': ok(
        electionDetailRaw({
          status: 'RESULTS_DECLARED',
          committeeTermId: 77,
          resultsDeclaredAt: '2027-01-18T06:00:00.000Z',
        }),
      ),
      'GET /elections/12/results': ok({
        status: 'RESULTS_DECLARED',
        ballotsCast: 58,
        blankBallots: 1,
        eligibleCount: 70,
        categories: [
          {
            categoryKey: 'GENERAL',
            label: 'General',
            seats: 7,
            contested: true,
            candidates: [{ candidateId: 310, name: 'Amit Desai', voteCount: 52, rank: 1, tieFlag: 0 }],
          },
          {
            categoryKey: 'WOMEN',
            label: 'Women',
            seats: 2,
            contested: false,
            candidates: [{ candidateId: 330, name: 'Meera Iyer', voteCount: 0, rank: 1, tieFlag: 0 }],
          },
        ],
        elected: [
          { seatCategoryKey: 'GENERAL', candidateId: 310, userId: 210, name: 'Amit Desai', voteCount: 52 },
          { seatCategoryKey: 'WOMEN', candidateId: 330, userId: 230, name: 'Meera Iyer', voteCount: 0 },
        ],
        resultHash: 'e'.repeat(64),
        resultsDeclaredAt: '2027-01-18T06:00:00.000Z',
        committeeTermId: 77,
      }),
    });
    wrap(<ElectionDetailScreen electionId={12} />);
    const elected = await screen.findByRole('list', { name: 'Elected members' });
    expect(within(elected).getByText('Amit Desai')).toBeInTheDocument();
    expect(within(elected).getByText('General · 52 votes')).toBeInTheDocument();
    // browser test bug 8: an uncontested seat is "Elected unopposed", not "0 votes"
    expect(within(elected).getByText('Women · Elected unopposed')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Review the draft committee' })).toHaveAttribute(
      'href',
      '/admin/team?tab=committee',
    );
    expect(screen.getByText('58 of 70 (82.9 %)')).toBeInTheDocument();
  });

  it('shows "not found" for another society\'s election', async () => {
    signInAs(GOVERNANCE_ADMIN, GOVERNANCE_PREMIUM);
    mockApi({ 'GET /elections/12': err(404, 'ELECTION_NOT_FOUND') });
    wrap(<ElectionDetailScreen electionId={12} />);
    expect(await screen.findByText('Election not found')).toBeInTheDocument();
  });
});
