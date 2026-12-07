import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '@/components/ui/Toast';
import { err, mockApi, navigationMock, ok, resetAll, search } from '@/test/helpers';
import { signInAs } from '@/test/residentsHelpers';
import {
  GOVERNANCE_ADMIN,
  GOVERNANCE_MEMBER,
  GOVERNANCE_PREMIUM,
  actionItemRaw,
  pageOf,
} from '@/test/governanceFixtures';
import { ActionItemsScreen, actionQuery } from './ActionItemsScreen';
import { actionErrors } from './ActionItemFormDialog';

vi.mock('next/navigation', () => navigationMock());
vi.setConfig({ testTimeout: 30000 });
beforeEach(() => {
  resetAll();
  signInAs(GOVERNANCE_ADMIN, GOVERNANCE_PREMIUM);
});

const wrap = (ui: React.ReactNode) => render(<ToastProvider>{ui}</ToastProvider>);
const mine = actionItemRaw({
  id: 611,
  ownerUserId: 101,
  ownerName: 'Rajesh Kulkarni',
  title: 'Renew the lift AMC',
  dueDate: '2026-11-01',
  overdue: 1,
});
const lastUrl = (api: ReturnType<typeof mockApi>) => new URL(String(api.fn.mock.calls.at(-1)![0]));

describe('Action items', () => {
  it('builds the query and checks the form (BR-22-39)', () => {
    expect(actionQuery('overdue', 101, 2)).toEqual({
      status: ['OPEN', 'IN_PROGRESS'],
      overdue: true,
      ownerUserId: 101,
      page: 2,
      limit: 20,
      sortBy: 'dueDate',
      sortOrder: 'asc',
    });
    expect(actionQuery('all', null, 1).status).toBeUndefined();
    expect(
      actionErrors({ title: 'ab', owner: null, dueDate: '2026-12-01', parentItemId: null }, '2026-12-07'),
    ).toEqual({
      title: 'Enter a title of 3 to 250 characters.',
      ownerUserId: 'Choose the owner.',
      dueDate: 'The due date cannot be in the past.',
    });
    expect(
      actionErrors(
        {
          title: 'Quotes',
          owner: { userId: 1, name: 'A', detail: null },
          dueDate: '2029-01-01',
          parentItemId: null,
        },
        '2026-12-07',
      ),
    ).toEqual({ dueDate: 'Use a due date within two years.' });
  });

  it('lists with overdue chips, filters overdue and mine', async () => {
    const api = mockApi({ 'GET /action-items': ok([actionItemRaw(), mine], 'OK', pageOf(2)) });
    wrap(<ActionItemsScreen />);
    expect(await screen.findByText('Get three CCTV quotations')).toBeInTheDocument();
    expect(screen.getAllByText('Overdue').length).toBeGreaterThanOrEqual(2);
    await userEvent.click(screen.getByRole('button', { name: 'Overdue' }));
    await waitFor(() => expect(lastUrl(api).searchParams.get('overdue')).toBe('true'));
    await userEvent.click(screen.getByLabelText('Only mine'));
    await waitFor(() => expect(lastUrl(api).searchParams.get('ownerUserId')).toBe('101'));
  });

  it('starts, completes, cancels and reopens from the drawer', async () => {
    const done = actionItemRaw({
      id: 612,
      actionStatus: 'DONE',
      title: 'Paint the gate',
      completionNote: 'Done by vendor',
    });
    const api = mockApi({
      'GET /action-items': ok([actionItemRaw(), done], 'OK', pageOf(2)),
      'PATCH /action-items/610': ok(actionItemRaw({ actionStatus: 'IN_PROGRESS' })),
      'POST /action-items/610/complete': ok({ id: 610, status: 'DONE', version: 2 }),
      'POST /action-items/610/cancel': err(409, 'STALE_VERSION'),
      'POST /action-items/612/reopen': ok({ id: 612, status: 'OPEN', version: 2 }),
    });
    wrap(<ActionItemsScreen />);
    await userEvent.click(await screen.findByRole('button', { name: 'Get three CCTV quotations' }));
    let drawer = await screen.findByRole('dialog', { name: 'Get three CCTV quotations' });
    await userEvent.click(within(drawer).getByRole('button', { name: 'Start' }));
    await waitFor(() =>
      expect(api.last('PATCH', '/action-items/610')?.body).toEqual({ version: 1, status: 'IN_PROGRESS' }),
    );

    drawer = await screen.findByRole('dialog', { name: 'Get three CCTV quotations' });
    await userEvent.click(within(drawer).getByRole('button', { name: 'Mark done' }));
    const complete = await screen.findByRole('dialog', { name: 'Mark as done' });
    await userEvent.type(within(complete).getByLabelText(/What was done/), 'Three quotes filed');
    await userEvent.click(within(complete).getByRole('button', { name: 'Mark done' }));
    await waitFor(() =>
      expect(api.last('POST', '/action-items/610/complete')?.body).toEqual({
        version: 1,
        completionNote: 'Three quotes filed',
      }),
    );

    drawer = await screen.findByRole('dialog', { name: 'Get three CCTV quotations' });
    await userEvent.click(within(drawer).getByRole('button', { name: 'Cancel item' }));
    const cancel = await screen.findByRole('dialog', { name: 'Cancel this action item' });
    await userEvent.type(within(cancel).getByRole('textbox'), 'Vendor already chosen');
    await userEvent.click(within(cancel).getByRole('button', { name: 'Cancel item' }));
    expect(await screen.findByText(/Someone else changed this just now/)).toBeInTheDocument();
    expect(api.last('POST', '/action-items/610/cancel')?.body).toEqual({ reason: 'Vendor already chosen' });

    await userEvent.keyboard('{Escape}');
    await userEvent.click(screen.getByRole('button', { name: 'Paint the gate' }));
    drawer = await screen.findByRole('dialog', { name: 'Paint the gate' });
    expect(within(drawer).getByText('Done: Done by vendor')).toBeInTheDocument();
    await userEvent.click(within(drawer).getByRole('button', { name: 'Reopen' }));
    await waitFor(() => expect(api.last('POST', '/action-items/612/reopen')?.body).toEqual({ version: 1 }));
  });

  it('lets an owner without edit rights complete their own item only (?open=)', async () => {
    signInAs(GOVERNANCE_MEMBER, GOVERNANCE_PREMIUM);
    search.current = new URLSearchParams('open=611');
    const api = mockApi({ 'GET /action-items': ok([actionItemRaw(), mine], 'OK', pageOf(2)) });
    wrap(<ActionItemsScreen />);
    const drawer = await screen.findByRole('dialog', { name: 'Renew the lift AMC' });
    expect(within(drawer).getByRole('button', { name: 'Mark done' })).toBeInTheDocument();
    expect(within(drawer).queryByRole('button', { name: 'Cancel item' })).not.toBeInTheDocument();
    expect(within(drawer).queryByRole('button', { name: 'Edit' })).not.toBeInTheDocument();
    // A deep link lists every status so a closed item still opens.
    expect(lastUrl(api).searchParams.get('status')).toBeNull();
    await userEvent.keyboard('{Escape}');
    await userEvent.click(screen.getByRole('button', { name: 'Get three CCTV quotations' }));
    const other = await screen.findByRole('dialog', { name: 'Get three CCTV quotations' });
    expect(within(other).queryByRole('button', { name: 'Mark done' })).not.toBeInTheDocument();
  });
});
