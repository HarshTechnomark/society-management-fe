import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { err, mockApi, navigationMock, ok, resetAll } from '@/test/helpers';
import { signInAs } from '@/test/residentsHelpers';
import {
  GOVERNANCE_OWNER,
  GOVERNANCE_PREMIUM,
  actionItemRaw,
  governanceHomeRaw,
} from '@/test/governanceFixtures';
import { GovernanceHomeScreen } from './GovernanceHomeScreen';

vi.mock('next/navigation', () => navigationMock());
vi.setConfig({ testTimeout: 30000 });
beforeEach(() => resetAll());

function show(reply: Parameters<typeof mockApi>[0][string]) {
  signInAs(GOVERNANCE_OWNER, GOVERNANCE_PREMIUM);
  const api = mockApi({ 'GET /me/governance/home': reply });
  render(<GovernanceHomeScreen />);
  return api;
}
const block = (name: string) => screen.getByRole('region', { name });

describe('Resident governance home (11.2, 8.8)', () => {
  it('shows every block with links to the details', async () => {
    show(ok(governanceHomeRaw({ myActionItems: [actionItemRaw({ dueDate: '2020-01-10' })] })));
    expect(await screen.findByText('Annual general meeting 2026')).toBeInTheDocument();
    const meetings = block('Upcoming meetings');
    expect(within(meetings).getByText('Attending')).toBeInTheDocument();
    expect(within(meetings).getByRole('link')).toHaveAttribute('href', '/resident/meetings/41');
    const polls = block('Open polls');
    expect(within(polls).getByText('Vote now')).toBeInTheDocument();
    expect(within(polls).getByRole('link')).toHaveAttribute('href', '/resident/polls/55');
    const election = block('Election');
    expect(within(election).getByText('Nominations open')).toBeInTheDocument();
    expect(within(election).getByText(/Next deadline/)).toBeInTheDocument();
    expect(within(block('Latest resolutions')).getByText('RES/2026-27/000003')).toBeInTheDocument();
    const actions = block('My action items');
    expect(within(actions).getByText('Get three CCTV quotations')).toBeInTheDocument();
    expect(within(actions).getByText('Overdue')).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'See all' }).map(a => a.getAttribute('href'))).toEqual([
      '/resident/meetings',
      '/resident/polls',
      '/resident/elections',
    ]);
  });

  it('lets one block fail on its own and shows empty blocks', async () => {
    show(
      ok(
        governanceHomeRaw({
          openPolls: [],
          election: { error: { code: 'FEATURE_NOT_IN_PLAN' } },
          latestResolutions: null,
          errors: ['latestResolutions'],
        }),
      ),
    );
    expect(await screen.findByText('Annual general meeting 2026')).toBeInTheDocument();
    expect(within(block('Open polls')).getByText('No polls are open.')).toBeInTheDocument();
    expect(within(block('Election')).getByText('Not in your plan')).toBeInTheDocument();
    expect(within(block('Latest resolutions')).getByRole('alert')).toHaveTextContent(
      'This part could not load',
    );
    expect(within(block('My action items')).getByText('You have no open action items.')).toBeInTheDocument();
  });

  it('shows the error with its reference and retries', async () => {
    show([err(500, 'INTERNAL_ERROR'), ok(governanceHomeRaw())]);
    expect(await screen.findByText('req_test')).toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Annual general meeting 2026')).toBeInTheDocument();
  });
});
