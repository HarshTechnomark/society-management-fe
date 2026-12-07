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
  pageOf,
  resolutionRaw,
} from '@/test/governanceFixtures';
import { ResolutionsScreen, resolutionQuery } from './ResolutionsScreen';

vi.mock('next/navigation', () => navigationMock());
vi.setConfig({ testTimeout: 30000 });
beforeEach(() => {
  resetAll();
  signInAs(GOVERNANCE_ADMIN, GOVERNANCE_PREMIUM);
});

const wrap = (ui: React.ReactNode) => render(<ToastProvider>{ui}</ToastProvider>);
const failed = resolutionRaw({
  id: 72,
  resolutionNo: 'RES/2026-27/000004',
  resolutionKind: 'SPECIAL',
  votesFor: 29,
  votesAgainst: 16,
  votesAbstain: 0,
  votingPresent: 45,
  status: 'FAILED',
  text: 'Resolved that the bye-law on parking be amended.',
});

describe('Resolutions register', () => {
  it('builds the query', () => {
    expect(resolutionQuery('PASSED', 'SPECIAL', '2026-27', ' cctv ', 3)).toEqual({
      status: 'PASSED',
      kind: 'SPECIAL',
      financialYear: '2026-27',
      q: 'cctv',
      page: 3,
      limit: 20,
      sortBy: 'decidedAt',
      sortOrder: 'desc',
    });
  });

  it('lists, filters and opens ?open= with the votes', async () => {
    search.current = new URLSearchParams('open=71');
    const api = mockApi({ 'GET /resolutions': ok([resolutionRaw(), failed], 'OK', pageOf(2)) });
    wrap(<ResolutionsScreen />);
    const drawer = await screen.findByRole('dialog', { name: 'RES/2026-27/000003' });
    expect(within(drawer).getByText('Kavita Rao')).toBeInTheDocument();
    expect(within(drawer).getByRole('link', { name: 'MTG/2026-27/000001' })).toHaveAttribute(
      'href',
      '/admin/governance/meetings/41?tab=resolutions',
    );
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(router.replace).toHaveBeenLastCalledWith('/admin/governance/resolutions'));
    await userEvent.click(screen.getByRole('button', { name: 'Failed' }));
    await waitFor(() =>
      expect(new URL(String(api.fn.mock.calls.at(-1)![0])).searchParams.get('status')).toBe('FAILED'),
    );
  });

  it('opens a ?open= resolution that is not on the current page (GET /resolutions/:id)', async () => {
    search.current = new URLSearchParams('open=72');
    mockApi({
      'GET /resolutions': ok([resolutionRaw()], 'OK', pageOf(1)),
      'GET /resolutions/72': ok(failed),
    });
    wrap(<ResolutionsScreen />);
    expect(await screen.findByRole('dialog', { name: 'RES/2026-27/000004' })).toBeInTheDocument();
  });

  it('edits counts with the preview, links a record and withdraws', async () => {
    const api = mockApi({
      'GET /resolutions': ok([resolutionRaw()], 'OK', pageOf(1)),
      'GET /society/settings': ok([]),
      'PATCH /resolutions/71': ok(
        resolutionRaw({ votesFor: 9, votesAgainst: 31, status: 'FAILED', version: 2 }),
      ),
      'POST /resolutions/71/link': ok(resolutionRaw({ linkedEntityType: 'EXPENSE', linkedEntityId: 880 })),
      'POST /resolutions/71/withdraw': err(409, 'RESOLUTION_LOCKED'),
    });
    wrap(<ResolutionsScreen />);
    await userEvent.click(await screen.findByRole('button', { name: 'RES/2026-27/000003' }));
    const drawer = await screen.findByRole('dialog', { name: 'RES/2026-27/000003' });
    await userEvent.click(within(drawer).getByRole('button', { name: 'Edit' }));
    let dialog = await screen.findByRole('dialog', { name: 'Edit RES/2026-27/000003' });
    await userEvent.clear(within(dialog).getByLabelText('For'));
    await userEvent.type(within(dialog).getByLabelText('For'), '9');
    await userEvent.clear(within(dialog).getByLabelText('Against'));
    await userEvent.type(within(dialog).getByLabelText('Against'), '41');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(
      await within(dialog).findByText('The counts add up to 54, but only 44 can vote.'),
    ).toBeInTheDocument();
    await userEvent.clear(within(dialog).getByLabelText('Against'));
    await userEvent.type(within(dialog).getByLabelText('Against'), '31');
    expect(within(dialog).getByText('With these counts:')).toHaveTextContent('Failed');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(api.last('PATCH', '/resolutions/71')?.body).toEqual({
        version: 1,
        votesFor: 9,
        votesAgainst: 31,
      }),
    );

    await userEvent.click(await screen.findByRole('button', { name: 'RES/2026-27/000003' }));
    await userEvent.click(
      within(await screen.findByRole('dialog', { name: 'RES/2026-27/000003' })).getByRole('button', {
        name: 'Link a record',
      }),
    );
    dialog = await screen.findByRole('dialog', { name: 'Link a record' });
    await userEvent.type(within(dialog).getByLabelText('Record number (id)'), '880');
    await userEvent.type(within(dialog).getByLabelText(/Sanctioned amount/), '45000.50');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save link' }));
    await waitFor(() =>
      expect(api.last('POST', '/resolutions/71/link')?.body).toEqual({
        linkedEntityType: 'EXPENSE',
        linkedEntityId: 880,
        amountPaise: 4500050,
      }),
    );

    await userEvent.click(await screen.findByRole('button', { name: 'RES/2026-27/000003' }));
    const again = await screen.findByRole('dialog', { name: 'RES/2026-27/000003' });
    await userEvent.click(within(again).getByRole('button', { name: 'Withdraw' }));
    dialog = await screen.findByRole('dialog', { name: 'Withdraw RES/2026-27/000003' });
    await userEvent.type(within(dialog).getByRole('textbox'), 'Proposal replaced by a new one');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Withdraw' }));
    expect(
      await screen.findByText('This resolution is locked because the minutes are approved.'),
    ).toBeInTheDocument();
    expect(api.last('POST', '/resolutions/71/withdraw')?.body).toEqual({
      version: 1,
      reason: 'Proposal replaced by a new one',
    });
  });

  it('shows a locked resolution without actions, and none for a viewer', async () => {
    search.current = new URLSearchParams('open=71');
    mockApi({ 'GET /resolutions': ok([resolutionRaw({ isLocked: 1 })], 'OK', pageOf(1)) });
    const a = wrap(<ResolutionsScreen />);
    const drawer = await screen.findByRole('dialog', { name: 'RES/2026-27/000003' });
    expect(within(drawer).getByText('Locked: minutes approved')).toBeInTheDocument();
    expect(within(drawer).queryByRole('button', { name: 'Edit' })).not.toBeInTheDocument();
    a.unmount();
    signInAs(GOVERNANCE_MEMBER, GOVERNANCE_PREMIUM);
    mockApi({ 'GET /resolutions': ok([resolutionRaw()], 'OK', pageOf(1)) });
    wrap(<ResolutionsScreen />);
    const d2 = await screen.findByRole('dialog', { name: 'RES/2026-27/000003' });
    expect(within(d2).queryByRole('button', { name: 'Withdraw' })).not.toBeInTheDocument();
  });
});
