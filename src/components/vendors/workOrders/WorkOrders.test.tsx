import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '@/components/ui/Toast';
import { mapWorkOrderDetail } from '@/services/vendorsMappers';
import { err, mockApi, navigationMock, ok, resetAll, search } from '@/test/helpers';
import { fakeUploader, signInAs } from '@/test/residentsHelpers';
import {
  VENDORS_ADMIN,
  VENDORS_PREMIUM,
  assetRaw,
  pageOf,
  workOrderDetailRaw,
  workOrderRaw,
} from '@/test/vendorsFixtures';
import { emptyWorkOrderForm, workOrderBody, workOrderFormErrors } from './WorkOrderDialogs';
import { timelineLabel, workOrderActions } from './WorkOrderDrawer';
import { WorkOrdersTab, boardQuery } from './WorkOrdersTab';

vi.mock('next/navigation', () => navigationMock());
// Long user-event flows; the default 5 s is too short when the whole suite runs in parallel.
vi.setConfig({ testTimeout: 30000 });
beforeEach(() => resetAll());

type Routes = Parameters<typeof mockApi>[0];
const open = workOrderRaw({
  id: 9130,
  workOrderNo: 'WO/2026-27/000121',
  title: 'Pump 2 leaking',
  source: 'ADHOC',
  workType: 'CORRECTIVE',
  priority: 'P3',
  status: 'OPEN',
  isOverdue: true,
  asset: { id: 503, assetCode: 'PUMP-001', name: 'Pump 1' },
  assignee: null,
  slaBreached: false,
});
const base = (extra: Routes = {}): Routes => ({
  'GET /work-orders': ok([workOrderRaw(), open], 'OK', pageOf(2)),
  'GET /work-orders/9121': ok(workOrderDetailRaw()),
  'GET /assets': ok([assetRaw({ status: 'ACTIVE' })], 'OK', pageOf(1)),
  'GET /staff': ok(
    [{ id: 301, name: 'Imran Shaikh', category: 'TECHNICIAN', status: 'ACTIVE' }],
    'OK',
    pageOf(1),
  ),
  'GET /vendors/options': ok([]),
  'GET /vendor-contracts': ok([], 'OK', pageOf(0)),
  ...extra,
});
function show(extra: Routes = {}, perms = VENDORS_ADMIN, features = VENDORS_PREMIUM) {
  signInAs(perms, features);
  const api = mockApi(base(extra));
  render(
    <ToastProvider>
      <WorkOrdersTab />
    </ToastProvider>,
  );
  return api;
}
const openDrawer = async (extra: Routes = {}, perms = VENDORS_ADMIN, features = VENDORS_PREMIUM) => {
  search.current = new URLSearchParams('tab=work-orders&open=9121');
  const api = show(extra, perms, features);
  const drawer = await screen.findByRole('dialog', { name: 'WO/2026-27/000120' });
  await within(drawer).findByText('Details');
  return { api, drawer };
};
const lastList = (api: ReturnType<typeof mockApi>) =>
  new URL(
    String(
      api.fn.mock.calls
        .map(c => String(c[0]))
        .filter(u => /\/work-orders\?/.test(u))
        .at(-1),
    ),
  );

describe('Work orders board (S11)', () => {
  it('shows the columns with counts, P1 in red, overdue and SLA badges', async () => {
    show();
    const board = await screen.findByLabelText('Work order board');
    const cols = within(board).getAllByRole('region');
    expect(cols.map(c => c.getAttribute('aria-label'))).toEqual([
      'Open',
      'Assigned',
      'In progress',
      'On hold',
      'Awaiting sign-off',
    ]);
    const p1 = within(cols[2]!).getByRole('button', { name: 'Open WO/2026-27/000120' });
    expect(p1).toHaveAttribute('data-priority', 'P1');
    expect(p1.className).toContain('border-[#c0392b]');
    expect(p1).toHaveTextContent('SLA breached');
    const late = within(cols[0]!).getByRole('button', { name: 'Open WO/2026-27/000121' });
    expect(late).toHaveTextContent('Overdue');
    expect(late).toHaveTextContent('Not assigned');
  });

  it('hides the SLA badge without the SLA key and sends the filters', async () => {
    const api = show(
      {},
      VENDORS_ADMIN,
      VENDORS_PREMIUM.filter(k => k !== 'procurement.sla_tracking'),
    );
    expect(await screen.findByRole('button', { name: 'Open WO/2026-27/000120' })).not.toHaveTextContent(
      'SLA breached',
    );
    expect(lastList(api).searchParams.get('status')).toBe('OPEN,ASSIGNED,IN_PROGRESS,ON_HOLD,COMPLETED');
    await userEvent.selectOptions(screen.getByLabelText('Priority'), 'P1');
    await userEvent.click(screen.getByLabelText('Overdue only'));
    await userEvent.type(screen.getByLabelText(/^Search/), 'pu');
    await waitFor(() => expect(lastList(api).searchParams.get('q')).toBe('pu'));
    expect(lastList(api).searchParams.get('priority')).toBe('P1');
    expect(lastList(api).searchParams.get('overdue')).toBe('true');
  });

  it('says nothing is pending', async () => {
    show({ 'GET /work-orders': ok([], 'OK', pageOf(0)) });
    expect(await screen.findByText('Nothing pending.')).toBeInTheDocument();
  });

  it('creates an ad hoc breakdown work order as P1 and opens it', async () => {
    const api = show({
      'POST /work-orders': ok(
        { id: 9121, workOrderNo: 'WO/2026-27/000120', status: 'ASSIGNED', source: 'ADHOC', version: 1 },
        'Work order created',
      ),
    });
    await userEvent.click(await screen.findByRole('button', { name: 'New work order' }));
    const dialog = await screen.findByRole('dialog', { name: 'New work order' });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Create work order' }));
    expect(within(dialog).getByText('Enter 3 to 150 characters.')).toBeInTheDocument();
    expect(within(dialog).getByText('Choose an asset.')).toBeInTheDocument();
    await userEvent.type(within(dialog).getByLabelText(/^Title/), 'Lift 2 stopped');
    await userEvent.selectOptions(within(dialog).getByLabelText('Work type'), 'BREAKDOWN');
    expect(within(dialog).getByLabelText('Priority')).toHaveValue('P1');
    await userEvent.selectOptions(within(dialog).getByRole('combobox', { name: /^Asset/ }), '502');
    await userEvent.selectOptions(within(dialog).getByLabelText('Assign to'), 'STAFF');
    await userEvent.selectOptions(
      await within(dialog).findByRole('combobox', { name: /^Staff member/ }),
      '301',
    );
    await userEvent.click(within(dialog).getByRole('button', { name: 'Create work order' }));
    await waitFor(() => expect(api.last('POST', '/work-orders')).toBeDefined());
    expect(api.last('POST', '/work-orders')?.body).toMatchObject({
      title: 'Lift 2 stopped',
      workType: 'BREAKDOWN',
      priority: 'P1',
      assetId: 502,
      locationNodeId: null,
      unitId: null,
      assigneeType: 'STAFF',
      assigneeStaffId: 301,
      assigneeVendorId: null,
      photoRequired: true,
    });
    expect(await screen.findByRole('dialog', { name: 'WO/2026-27/000120' })).toBeInTheDocument();
  });
});

describe('Work order drawer (S12)', () => {
  it('opens `?open=` with the ticket link, SLA and the in-progress actions', async () => {
    const { drawer } = await openDrawer();
    expect(within(drawer).getByRole('link', { name: 'Lift 2 stopped between floors' })).toHaveAttribute(
      'href',
      '/admin/issues/9001',
    );
    expect(within(drawer).getByText('Respond by (SLA)')).toBeInTheDocument();
    expect(drawer).toHaveTextContent('SLA breached');
    expect(drawer).toHaveTextContent('Started');
    for (const name of ['Hold', 'Complete', 'Cancel work order'])
      expect(within(drawer).getByRole('button', { name })).toBeInTheDocument();
    expect(within(drawer).queryByRole('button', { name: 'Start' })).toBeNull();
    expect(within(drawer).queryByRole('button', { name: 'Sign off' })).toBeNull();
  });

  it('puts work on hold with a reason', async () => {
    const { api } = await openDrawer({
      'POST /work-orders/9121/status': ok({ id: 9121, status: 'ON_HOLD', version: 5 }),
    });
    await userEvent.click(screen.getByRole('button', { name: 'Hold' }));
    const ask = await screen.findByRole('dialog', { name: 'Put WO/2026-27/000120 on hold?' });
    await userEvent.type(within(ask).getByLabelText(/Reason/), 'Waiting for the door sensor');
    await userEvent.click(within(ask).getByRole('button', { name: 'Put on hold' }));
    await waitFor(() =>
      expect(api.last('POST', '/work-orders/9121/status')?.body).toEqual({
        action: 'HOLD',
        holdReason: 'Waiting for the door sensor',
        version: 4,
      }),
    );
  });

  it('completes with costs and a required photo', async () => {
    fakeUploader();
    const { api } = await openDrawer({
      'POST /work-orders/9121/status': ok({ id: 9121, status: 'COMPLETED', version: 5 }),
    });
    await userEvent.click(screen.getByRole('button', { name: 'Complete' }));
    const dialog = await screen.findByRole('dialog', { name: 'Complete WO/2026-27/000120' });
    await userEvent.type(within(dialog).getByLabelText('Labour (₹)'), '1500');
    await userEvent.type(within(dialog).getByLabelText('Material (₹)'), '2,400.50');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Mark complete' }));
    expect(within(dialog).getByText('Add a photo or file as proof.')).toBeInTheDocument();
    expect(api.last('POST', '/work-orders/9121/status')).toBeUndefined();
    await userEvent.upload(
      within(dialog).getByLabelText('Completion photo (needed)'),
      new File(['x'], 'done.jpg', { type: 'image/jpeg' }),
    );
    await within(dialog).findByText('Attached: done.jpg');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Mark complete' }));
    await waitFor(() =>
      expect(api.last('POST', '/work-orders/9121/status')?.body).toEqual({
        action: 'COMPLETE',
        labourCostPaise: 150000,
        materialCostPaise: 240050,
        fileIds: [55],
        version: 4,
      }),
    );
  });

  it('signs off vendor work with a rating', async () => {
    const { api, drawer } = await openDrawer({
      'GET /work-orders/9121': ok(
        workOrderDetailRaw({ status: 'COMPLETED', completedBy: { id: 88, name: 'SG Lifts technician' } }),
      ),
      'POST /work-orders/9121/verify': ok({ id: 9121, status: 'VERIFIED', version: 5 }),
    });
    await userEvent.click(within(drawer).getByRole('button', { name: 'Sign off' }));
    const dialog = await screen.findByRole('dialog', { name: 'Sign off WO/2026-27/000120' });
    await userEvent.click(within(dialog).getByRole('radio', { name: '4 stars' }));
    await userEvent.type(within(dialog).getByLabelText(/Sign-off note/), 'Door sensor replaced');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Sign off' }));
    await waitFor(() =>
      expect(api.last('POST', '/work-orders/9121/verify')?.body).toEqual({
        decision: 'APPROVE',
        signOffNote: 'Door sensor replaced',
        rating: 4,
        version: 4,
      }),
    );
  });

  it('hides the rating without the scorecard key and needs a reason to reopen', async () => {
    const { api, drawer } = await openDrawer(
      {
        'GET /work-orders/9121': ok(
          workOrderDetailRaw({ status: 'COMPLETED', completedBy: { id: 88, name: 'SG Lifts technician' } }),
        ),
        'POST /work-orders/9121/verify': err(422, 'REOPEN_LIMIT_REACHED'),
      },
      VENDORS_ADMIN,
      VENDORS_PREMIUM.filter(k => k !== 'procurement.vendor_rating_and_scorecard'),
    );
    await userEvent.click(within(drawer).getByRole('button', { name: 'Sign off' }));
    let dialog = await screen.findByRole('dialog', { name: 'Sign off WO/2026-27/000120' });
    expect(within(dialog).queryByRole('radiogroup')).toBeNull();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await userEvent.click(within(drawer).getByRole('button', { name: 'Reopen' }));
    dialog = await screen.findByRole('dialog', { name: 'Reopen WO/2026-27/000120' });
    await userEvent.type(within(dialog).getByLabelText(/What still needs doing/), 'Noisy');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Reopen' }));
    expect(within(dialog).getByText('Enter 10 to 500 characters.')).toBeInTheDocument();
    await userEvent.type(within(dialog).getByLabelText(/What still needs doing/), ' doors still');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Reopen' }));
    expect(await within(dialog).findByText('This work order has been reopened 5 times.')).toBeInTheDocument();
    expect(api.last('POST', '/work-orders/9121/verify')?.body).toMatchObject({ decision: 'REOPEN' });
  });

  it('asks someone else to sign off what the member completed', async () => {
    const { drawer } = await openDrawer({
      'GET /work-orders/9121': ok(
        workOrderDetailRaw({ status: 'COMPLETED', completedBy: { id: 101, name: 'Me' } }),
      ),
    });
    expect(
      within(drawer).getByText('You recorded the completion, so someone else must sign it off.'),
    ).toBeInTheDocument();
    expect(within(drawer).queryByRole('button', { name: 'Sign off' })).toBeNull();
  });

  it('assigns an open work order to staff and cancels with a reason', async () => {
    const { api, drawer } = await openDrawer({
      'GET /work-orders/9121': ok(
        workOrderDetailRaw({
          status: 'OPEN',
          assignee: null,
          assigneeType: 'UNASSIGNED',
          ticketId: null,
          ticket: null,
        }),
      ),
      'POST /work-orders/9121/assign': ok({ id: 9121, status: 'ASSIGNED', version: 5 }),
      'POST /work-orders/9121/cancel': err(409, 'STALE_VERSION'),
    });
    await userEvent.click(within(drawer).getByRole('button', { name: 'Assign' }));
    const dialog = await screen.findByRole('dialog', { name: 'Assign work order' });
    expect(
      within(within(dialog).getByLabelText('Assign to'))
        .getAllByRole('option')
        .map(o => o.textContent),
    ).toEqual(['Society staff', 'Vendor']);
    await userEvent.selectOptions(
      await within(dialog).findByRole('combobox', { name: /^Staff member/ }),
      '301',
    );
    await userEvent.click(within(dialog).getByRole('button', { name: 'Assign' }));
    await waitFor(() =>
      expect(api.last('POST', '/work-orders/9121/assign')?.body).toEqual({
        assigneeType: 'STAFF',
        assigneeStaffId: 301,
        version: 4,
      }),
    );
    await userEvent.click(within(drawer).getByRole('button', { name: 'Cancel work order' }));
    const ask = await screen.findByRole('dialog', { name: 'Cancel WO/2026-27/000120?' });
    await userEvent.type(within(ask).getByLabelText(/Reason/), 'Raised twice by mistake');
    await userEvent.click(within(ask).getByRole('button', { name: 'Cancel work order' }));
    expect(await within(drawer).findByText(/Someone else changed this work order/)).toBeInTheDocument();
  });

  it('says a meter reading is needed before the Complete window', async () => {
    const { drawer } = await openDrawer({
      'GET /work-orders/9121': ok(
        workOrderDetailRaw({
          meterReadingRequired: true,
          meterReadingMilli: null,
          schedule: { id: 41, title: 'DG 250 h service', triggerType: 'METER' },
        }),
      ),
    });
    expect(drawer).toHaveTextContent('Meter reading needed');
    expect(drawer).toHaveTextContent('Needed at completion');
    cleanup();
  });

  it('does not ask for a meter reading when the schedule is by calendar', async () => {
    const { drawer } = await openDrawer({
      'GET /work-orders/9121': ok(workOrderDetailRaw({ meterReadingRequired: false })),
    });
    expect(drawer).not.toHaveTextContent('Meter reading needed');
    cleanup();
  });

  it('shows only the details to a viewer', async () => {
    const { drawer } = await openDrawer({}, ['vendors.assets.view']);
    expect(within(drawer).queryByRole('button', { name: 'Hold' })).toBeNull();
    expect(within(drawer).queryByRole('button', { name: 'Edit costs' })).toBeNull();
    cleanup();
  });
});

describe('work order helpers', () => {
  it('lists the actions of each status', () => {
    const w = mapWorkOrderDetail(workOrderDetailRaw());
    expect(workOrderActions({ ...w, status: 'ASSIGNED' }, true, 1)).toMatchObject({
      start: true,
      complete: false,
    });
    expect(workOrderActions({ ...w, status: 'ON_HOLD' }, true, 1)).toMatchObject({
      resume: true,
      hold: false,
    });
    const done = { ...w, status: 'COMPLETED' as const, completedBy: { id: 1, name: 'A' } };
    expect(workOrderActions(done, true, 1)).toMatchObject({
      verify: false,
      ownCompletion: true,
      cancel: false,
    });
    expect(workOrderActions({ ...done, reopenCount: 5 }, true, 2)).toMatchObject({
      verify: true,
      reopenLimit: true,
    });
    expect(workOrderActions({ ...w, status: 'VERIFIED' }, true, 1).costs).toBe(false);
    expect(timelineLabel('vendors.work_order.started')).toBe('Started');
  });

  it('checks and builds the new work order', () => {
    const now = Date.parse('2026-11-10T06:00:00.000Z');
    const f = { ...emptyWorkOrderForm(now), title: 'Fix', targetMode: 'unit' as const };
    expect(workOrderFormErrors(f, now)).toEqual({ unitId: 'Choose a flat.' });
    expect(workOrderFormErrors({ ...f, unitId: 302, dueAt: '2026-11-09T10:00' }, now).dueAt).toBeDefined();
    const body = workOrderBody({ ...f, unitId: 302, checklistTemplateId: '12' }, false);
    expect(body).toMatchObject({ unitId: 302, assetId: null, dueAt: '2026-11-12T06:00:00.000Z' });
    expect(body).not.toHaveProperty('checklistTemplateId');
    expect(workOrderBody({ ...f, unitId: 302, checklistTemplateId: '12' }, true).checklistTemplateId).toBe(
      12,
    );
  });

  it('builds the board query', () => {
    expect(boardQuery({ q: 'a', priority: '', overdue: false })).toEqual({
      status: ['OPEN', 'ASSIGNED', 'IN_PROGRESS', 'ON_HOLD', 'COMPLETED'],
      sortBy: 'dueAt',
      sortOrder: 'asc',
      limit: 100,
    });
  });
});
