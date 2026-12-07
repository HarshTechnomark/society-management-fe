import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '@/components/ui/Toast';
import { err, mockApi, navigationMock, ok, resetAll } from '@/test/helpers';
import { signInAs } from '@/test/residentsHelpers';
import {
  GOVERNANCE_ADMIN,
  GOVERNANCE_PREMIUM,
  candidateRaw,
  countRaw,
  electionDetailRaw,
  electionRollRowRaw,
  pageOf,
} from '@/test/governanceFixtures';
import { OfficerDeskScreen } from './OfficerDeskScreen';

vi.mock('next/navigation', () => navigationMock());
vi.setConfig({ testTimeout: 30000 });
beforeEach(() => resetAll());

const wrap = (ui: React.ReactNode) => render(<ToastProvider>{ui}</ToastProvider>);
const officer = (over: object = {}) => ok(electionDetailRaw({ isOfficer: true, ...over }));
const roll = (rows: object[]) =>
  ok(rows, 'OK', { ...pageOf(rows.length), turnout: { eligible: 70, voted: 0 } });
/** BE D16: the officer is a member whose role holds `governance.elections.view` (an auditor, say). */
const OFFICER_KEYS = ['governance.elections.view'];

describe('Officer desk access', () => {
  it('shows a note to anyone but the assigned officer', async () => {
    signInAs(GOVERNANCE_ADMIN, GOVERNANCE_PREMIUM);
    mockApi({ 'GET /elections/12': ok(electionDetailRaw({ isOfficer: false })) });
    wrap(<OfficerDeskScreen electionId={12} />);
    expect(await screen.findByText('Returning officer only')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Run the count' })).not.toBeInTheDocument();
  });

  it('shows the same note when the election cannot be read', async () => {
    signInAs(OFFICER_KEYS, GOVERNANCE_PREMIUM);
    mockApi({ 'GET /elections/12': err(403, 'NOT_RETURNING_OFFICER') });
    wrap(<OfficerDeskScreen electionId={12} />);
    expect(await screen.findByText('Returning officer only')).toBeInTheDocument();
  });
});

describe('Officer desk: scrutiny', () => {
  it('accepts only with both consents, rejects with a reason, and explains 409 NOMINATION_CONSENT_PENDING', async () => {
    signInAs(OFFICER_KEYS, GOVERNANCE_PREMIUM);
    const api = mockApi({
      'GET /elections/12': officer({ status: 'SCRUTINY' }),
      'GET /elections/12/candidates': ok([
        candidateRaw(),
        candidateRaw({ id: 302, candidateName: 'Neha Kapoor', seconderConsent: 'CONSENTED' }),
        candidateRaw({ id: 303, candidateName: 'Sonal Gupta', seconderConsent: 'CONSENTED' }),
      ]),
      'POST /elections/12/officer/scrutinise/302': ok(candidateRaw({ id: 302, status: 'ACCEPTED' })),
      'POST /elections/12/officer/scrutinise/303': err(409, 'NOMINATION_CONSENT_PENDING'),
      'POST /elections/12/officer/scrutinise/301': ok(candidateRaw({ status: 'REJECTED' })),
    });
    const user = userEvent.setup();
    wrap(<OfficerDeskScreen electionId={12} />);
    expect(await screen.findByRole('button', { name: 'Accept Kavita Rao' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Accept Neha Kapoor' }));
    await waitFor(() =>
      expect(api.last('POST', '/elections/12/officer/scrutinise/302')?.body).toEqual({ decision: 'ACCEPT' }),
    );
    await user.click(screen.getByRole('button', { name: 'Accept Sonal Gupta' }));
    expect(await screen.findByTestId('officer-error')).toHaveTextContent(
      'The proposer and seconder must both consent first.',
    );
    await user.click(screen.getByRole('button', { name: 'Reject Kavita Rao' }));
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByRole('textbox'), 'Not an owner of B-302');
    await user.click(within(dialog).getByRole('button', { name: 'Reject nomination' }));
    await waitFor(() =>
      expect(api.last('POST', '/elections/12/officer/scrutinise/301')?.body).toEqual({
        decision: 'REJECT',
        reason: 'Not an owner of B-302',
      }),
    );
  });
});

describe('Officer desk: roll', () => {
  it('refreshes, removes with a reason, adds a flat and verifies a proxy until polling opens', async () => {
    signInAs(OFFICER_KEYS, GOVERNANCE_PREMIUM);
    const api = mockApi({
      'GET /elections/12': officer({ status: 'WITHDRAWAL', proxyAllowed: 1 }),
      'GET /elections/12/roll': roll([
        electionRollRowRaw(),
        electionRollRowRaw({
          id: 8803,
          unitLabel: 'C-101',
          personName: 'Lata Joshi',
          proxyStatus: 'PENDING_VERIFICATION',
          proxyHolderName: 'Rahul Mehta',
        }),
      ]),
      'POST /elections/12/officer/roll/refresh': ok({
        eligible: 41,
        ineligible: 3,
        added: 1,
        removed: 0,
        rollHash: 'f00d',
      }),
      'POST /elections/12/officer/roll/8801': ok(electionRollRowRaw({ state: 'REMOVED' })),
      'POST /elections/12/officer/roll': ok(electionRollRowRaw({ id: 8810 })),
      'POST /elections/12/officer/proxy/8803/verify': ok(electionRollRowRaw({ id: 8803 })),
      'GET /residents/units': ok(
        [{ unitId: 3404, unitLabel: 'C-404', buildingId: 3, unitType: 'FLAT', areaSqft: null }],
        'OK',
        {
          pagination: { page: 1, limit: 20, total: 1, totalPages: 1 },
        },
      ),
    });
    const user = userEvent.setup();
    wrap(<OfficerDeskScreen electionId={12} />);
    await user.click(await screen.findByRole('button', { name: 'Refresh the roll' }));
    await waitFor(() => expect(api.last('POST', '/elections/12/officer/roll/refresh')).toBeDefined());
    expect(
      await screen.findByText('Voter roll refreshed: 1 added, 0 removed, 41 eligible.'),
    ).toBeInTheDocument();

    const rows = await screen.findAllByRole('button', { name: 'Remove' });
    await user.click(rows[0]);
    let dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByRole('textbox'), 'Flat sold in December');
    await user.click(within(dialog).getByRole('button', { name: 'Remove' }));
    await waitFor(() =>
      expect(api.last('POST', '/elections/12/officer/roll/8801')?.body).toEqual({
        action: 'REMOVE',
        reason: 'Flat sold in December',
      }),
    );

    await user.click(screen.getByRole('button', { name: 'Verify proxy' }));
    await waitFor(() =>
      expect(api.last('POST', '/elections/12/officer/proxy/8803/verify')?.body).toEqual({
        decision: 'APPROVE',
      }),
    );

    await user.click(screen.getByRole('button', { name: 'Add a flat' }));
    dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Add to roll' }));
    expect(await within(dialog).findByText('Choose a flat.')).toBeInTheDocument();
    await user.type(within(dialog).getByLabelText('Search flat'), 'C-4');
    await within(dialog).findByRole('option', { name: 'C-404' });
    await user.selectOptions(within(dialog).getByLabelText('Flat'), '3404');
    await user.type(within(dialog).getByLabelText('Reason'), 'New owner registered on 2 Jan');
    await user.click(within(dialog).getByRole('button', { name: 'Add to roll' }));
    await waitFor(() =>
      expect(api.last('POST', '/elections/12/officer/roll')?.body).toEqual({
        unitId: 3404,
        reason: 'New owner registered on 2 Jan',
      }),
    );
  });

  it('locks the roll once polling opens and keeps the count closed', async () => {
    signInAs(OFFICER_KEYS, GOVERNANCE_PREMIUM);
    mockApi({
      'GET /elections/12': officer({ status: 'POLLING' }),
      'GET /elections/12/roll': roll([electionRollRowRaw()]),
    });
    const user = userEvent.setup();
    wrap(<OfficerDeskScreen electionId={12} />);
    expect(
      await screen.findByText('The voter list is locked because polling has opened.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Remove' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('tab', { name: 'Count and declare' }));
    expect(screen.getByText(/Nobody can see candidate counts before then/)).toBeInTheDocument();
  });
});

describe('Officer desk: count, draw and declare', () => {
  it('counts, needs a witness for the tie, draws, declares and hands over to the committee', async () => {
    signInAs([...OFFICER_KEYS, 'settings.members.view'], GOVERNANCE_PREMIUM);
    const resolved = countRaw({
      categories: [
        {
          categoryKey: 'GENERAL',
          label: 'General',
          seats: 2,
          contested: true,
          tiePending: false,
          candidates: [
            { candidateId: 310, name: 'Amit Desai', voteCount: 52, rank: 1, tieFlag: 0 },
            { candidateId: 316, name: 'Priya Nair', voteCount: 41, rank: 7, tieFlag: 1 },
            { candidateId: 317, name: 'Rohan Iyer', voteCount: 41, rank: 7, tieFlag: 1 },
          ],
        },
      ],
    });
    const drawn = {
      categoryKey: 'GENERAL',
      witnessName: 'ABC Pillai',
      candidateIds: [316, 317],
      order: [317, 316],
      at: '2027-01-17T13:05:00.000Z',
      by: 5,
    };
    const api = mockApi({
      'GET /elections/12': [
        officer({ status: 'COUNTING' }),
        officer({ status: 'COUNTING', tieBreaks: [drawn] }),
        officer({ status: 'RESULTS_DECLARED', committeeTermId: 77 }),
      ],
      'POST /elections/12/officer/count': [err(409, 'ELECTION_COUNT_NOT_READY'), ok(countRaw())],
      'POST /elections/12/officer/tie-break': ok(resolved),
      'POST /elections/12/officer/declare': ok({
        id: 12,
        status: 'RESULTS_DECLARED',
        version: 5,
        committeeTermId: 77,
      }),
      // BE `ElectionTally` shape (README 3.4): category `key`, candidate `id`, no `elected` list.
      'GET /elections/12/results': ok({
        categories: [
          {
            key: 'GENERAL',
            label: 'General',
            seats: 7,
            contested: true,
            tiePending: false,
            candidates: [{ id: 317, name: 'Rohan Iyer', voteCount: 41, rank: 7, tieFlag: false }],
          },
        ],
        ballotsCast: 58,
        blankBallots: 1,
        resultHash: 'f'.repeat(64),
      }),
      'GET /elections/12/candidates': ok([
        candidateRaw({
          id: 317,
          candidateName: 'Rohan Iyer',
          seatCategoryKey: 'GENERAL',
          status: 'ELECTED',
          voteCount: 41,
        }),
        candidateRaw({ status: 'NOT_ELECTED' }),
      ]),
    });
    const user = userEvent.setup();
    wrap(<OfficerDeskScreen electionId={12} />);
    await user.click(await screen.findByRole('button', { name: 'Run the count' }));
    expect(await screen.findByTestId('count-error')).toHaveTextContent(
      'The count cannot start yet. Try again in a minute.',
    );
    await user.click(screen.getByRole('button', { name: 'Run the count' }));
    const general = await screen.findByRole('region', { name: 'Tally General' });
    expect(within(general).getAllByText('Tied')).toHaveLength(2);
    expect(screen.getByRole('button', { name: 'Declare the result' })).toBeDisabled();

    await user.type(within(general).getByLabelText('Witness for General'), 'AB');
    await user.click(within(general).getByRole('button', { name: 'Run the draw' }));
    expect(
      await within(general).findByText('Enter the witness name, 3 to 120 characters.'),
    ).toBeInTheDocument();
    expect(api.last('POST', '/elections/12/officer/tie-break')).toBeUndefined();
    await user.type(within(general).getByLabelText('Witness for General'), 'C Pillai');
    await user.click(within(general).getByRole('button', { name: 'Run the draw' }));
    await waitFor(() =>
      expect(api.last('POST', '/elections/12/officer/tie-break')?.body).toEqual({
        categoryKey: 'GENERAL',
        witnessName: 'ABC Pillai',
      }),
    );
    // browser test bug 7: the draw shows at once, with names, and marks the winner (no page reload)
    const draws = await screen.findByText(/witness ABC Pillai/);
    expect(draws).toHaveTextContent('General: drawn');
    expect(draws).toHaveTextContent('Order: Rohan Iyer, Priya Nair');
    expect(within(general).getByText('Won the draw')).toBeInTheDocument();
    expect(within(general).getByText('Lost the draw')).toBeInTheDocument();
    expect(within(general).queryByText('Tied')).toBeNull();
    const declare = await screen.findByRole('button', { name: 'Declare the result' });
    await waitFor(() => expect(declare).toBeEnabled());
    await user.click(declare);
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Declare' }));
    await waitFor(() => expect(api.last('POST', '/elections/12/officer/declare')?.body).toEqual({}));
    expect(await screen.findByRole('link', { name: 'Review the draft committee' })).toHaveAttribute(
      'href',
      '/admin/team?tab=committee',
    );
    const elected = await screen.findByRole('list', { name: 'Elected members' });
    expect(within(elected).getByText('Rohan Iyer')).toBeInTheDocument();
    expect(within(elected).queryByText('Kavita Rao')).not.toBeInTheDocument();
    expect(screen.getByText('58 of 70 (82.9 %)')).toBeInTheDocument();
  });

  it('shows the stored tally after a reload once the count is final', async () => {
    signInAs(OFFICER_KEYS, GOVERNANCE_PREMIUM);
    mockApi({
      'GET /elections/12': officer({ status: 'COUNTING', countFinalisedAt: '2027-01-17T13:00:00.000Z' }),
      'GET /elections/12/results': ok({ ...countRaw(), status: 'COUNTING', elected: [] }),
    });
    wrap(<OfficerDeskScreen electionId={12} />);
    expect(await screen.findByRole('region', { name: 'Tally General' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Run the count' })).not.toBeInTheDocument();
    expect(screen.getByText(/A tie for the last seat needs a draw of lots/)).toBeInTheDocument();
  });
});
