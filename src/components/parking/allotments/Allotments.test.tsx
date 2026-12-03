import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { err, mockApi, navigationMock, ok, resetAll } from '@/test/helpers';
import { signInAs } from '@/test/residentsHelpers';
import {
  PK_ALL,
  PK_STANDARD,
  allotmentDetailRaw,
  allotmentRaw,
  freeSlotRaw,
  pageOf,
  reconcileRaw,
  slotRaw,
} from '@/test/parkingSlotsFixtures';
import { ToastProvider } from '@/components/ui/Toast';
import { mapSlot } from '@/services/parking.slots.mappers';
import { AllotmentsTab, type AllotmentsTabProps } from './AllotmentsTab';

vi.mock('next/navigation', () => navigationMock());
beforeEach(() => {
  resetAll();
  signInAs(PK_ALL, PK_STANDARD);
});

const props: AllotmentsTabProps = { canEdit: true, charges: true, chargesWrite: true, marketplace: false };
const wrap = (p: Partial<AllotmentsTabProps> = {}) =>
  render(
    <ToastProvider>
      <AllotmentsTab {...props} {...p} />
    </ToastProvider>,
  );
const LIST = { ...ok([allotmentRaw()]), extra: pageOf(1) };

/** Picks a flat in `UnitPicker` (`GET /units?q=`). */
async function pickFlat(scope: HTMLElement, label: string) {
  await userEvent.type(within(scope).getByLabelText(/^Flat/), label);
  const sel = await within(scope).findByLabelText('Matching flats');
  await waitFor(() => expect(within(sel).getByRole('option', { name: label })).toBeInTheDocument());
  await userEvent.selectOptions(sel, within(sel).getByRole('option', { name: label }));
}

describe('Allotments tab (11.1)', () => {
  it('lists slot, flat, tenure, dates, charge and status', async () => {
    const api = mockApi({ 'GET /parking/allotments': LIST });
    wrap();
    const table = await screen.findByRole('table');
    const row = within(table).getAllByRole('row')[1]!;
    expect(within(row).getByText('B1-045')).toBeInTheDocument();
    expect(within(row).getByText('A-1203')).toBeInTheDocument();
    expect(within(row).getByText('Society allotted')).toBeInTheDocument();
    expect(within(row).getByText('Monthly invoice · ₹500/month')).toBeInTheDocument();
    expect(within(row).getByText('Open')).toBeInTheDocument();
    const q = new URL(String(api.fn.mock.calls[0]![0])).searchParams;
    expect(q.get('status')).toBe('SCHEDULED,ACTIVE');
  });

  it('hides the charge column and Charges check without parking charges', async () => {
    mockApi({ 'GET /parking/allotments': LIST });
    wrap({ charges: false, chargesWrite: false });
    const table = await screen.findByRole('table');
    expect(within(table).queryByText('Charge')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Charges check' })).toBeNull();
  });

  it('shows the empty state', async () => {
    mockApi({ 'GET /parking/allotments': { ...ok([]), extra: pageOf(0) } });
    wrap();
    expect(await screen.findByText('No allotments yet')).toBeInTheDocument();
  });

  it('allots a slot sent from Slots and shows the raised invoice', async () => {
    const onAllotHandled = vi.fn();
    const api = mockApi({
      'GET /parking/allotments': LIST,
      'GET /units': ok([{ id: 102, label: 'A-1204', status: 'ACTIVE' }]),
      'POST /parking/allotments': ok({
        ...allotmentRaw({
          id: 9200,
          slot: { id: 702, slotCode: 'B1-046', vehicleClass: 'FOUR_WHEELER' },
          unit: { id: 102, label: 'A-1204' },
        }),
        invoices: [{ invoiceId: 501, invoiceNo: 'INV-0501', totalPaise: 25000 }],
      }),
    });
    wrap({ allotSlot: mapSlot(freeSlotRaw()), onAllotHandled });
    const panel = await screen.findByRole('dialog', { name: 'Allot a slot' });
    expect(within(panel).getByText('B1-046')).toBeInTheDocument();
    await pickFlat(panel, 'A-1204');
    await userEvent.selectOptions(within(panel).getByLabelText('How it is charged'), 'MONTHLY_ADHOC');
    await userEvent.type(within(panel).getByLabelText('Monthly charge (₹)'), '500');
    await userEvent.click(within(panel).getByRole('button', { name: 'Allot' }));
    await waitFor(() => expect(api.last('POST', '/parking/allotments')).toBeTruthy());
    expect(api.last('POST', '/parking/allotments')!.body).toMatchObject({
      slotId: 702,
      unitId: 102,
      tenure: 'SOCIETY_ALLOTTED',
      source: 'ADMIN',
      toDate: null,
      chargeMode: 'MONTHLY_ADHOC',
      monthlyChargePaise: 50000,
    });
    expect(
      await screen.findByText(/B1-046 allotted to A-1204\. Invoice INV-0501 for ₹250 raised\./),
    ).toBeInTheDocument();
    expect(onAllotHandled).toHaveBeenCalled();
  });

  it('shows the current holder inline before sending, and the server conflict after', async () => {
    mockApi({
      'GET /parking/allotments': LIST,
      'GET /units': ok([{ id: 102, label: 'A-1204', status: 'ACTIVE' }]),
      'POST /parking/allotments': err(409, 'SLOT_ALREADY_ALLOTTED', [
        {
          field: 'slotId',
          message: 'taken',
          unitLabel: 'A-1203',
          fromDate: '2026-11-01',
          toDate: '2027-03-31',
        },
      ]),
    });
    wrap({ allotSlot: mapSlot(slotRaw()) });
    const panel = await screen.findByRole('dialog', { name: 'Allot a slot' });
    expect(within(panel).getByTestId('slot-conflict')).toHaveTextContent(
      'This slot is held by A-1203 from 1 Nov 2026 to open-ended.',
    );
    await pickFlat(panel, 'A-1204');
    await userEvent.click(within(panel).getByRole('button', { name: 'Allot' }));
    await waitFor(() =>
      expect(within(panel).getByTestId('slot-conflict')).toHaveTextContent(
        'This slot is already allotted by A-1203 from 1 Nov 2026 to 31 Mar 2027.',
      ),
    );
  });

  it('asks for the document on an owned slot', async () => {
    const api = mockApi({
      'GET /parking/allotments': LIST,
      'GET /units': ok([{ id: 102, label: 'A-1204', status: 'ACTIVE' }]),
    });
    wrap({ allotSlot: mapSlot(freeSlotRaw()) });
    const panel = await screen.findByRole('dialog', { name: 'Allot a slot' });
    await pickFlat(panel, 'A-1204');
    await userEvent.selectOptions(within(panel).getByLabelText('Tenure'), 'OWNED');
    await userEvent.click(within(panel).getByRole('button', { name: 'Allot' }));
    expect(
      await within(panel).findByText('Attach the allotment letter or sale deed extract.'),
    ).toBeInTheDocument();
    expect(api.last('POST', '/parking/allotments')).toBeUndefined();
    expect(within(panel).queryByRole('option', { name: /Rented/ })).toBeNull();
  });

  it('shows why a chosen guest slot cannot be allotted', async () => {
    const api = mockApi({
      'GET /parking/allotments': LIST,
      'GET /units': ok([{ id: 102, label: 'A-1204', status: 'ACTIVE' }]),
    });
    wrap({ allotSlot: mapSlot(freeSlotRaw({ slotCode: 'G-02', slotUsage: 'GUEST' })) });
    const panel = await screen.findByRole('dialog', { name: 'Allot a slot' });
    await pickFlat(panel, 'A-1204');
    await userEvent.click(within(panel).getByRole('button', { name: 'Allot' }));
    expect(
      await within(panel).findByText('Guest and reserved slots cannot be allotted to a flat.'),
    ).toBeInTheDocument();
    expect(api.last('POST', '/parking/allotments')).toBeUndefined();
  });

  it('ends an allotment with a reason and date', async () => {
    const api = mockApi({
      'GET /parking/allotments': LIST,
      'GET /parking/allotments/9101': ok(allotmentDetailRaw()),
      'POST /parking/allotments/9101/end': ok(allotmentRaw({ toDate: '2026-11-30', version: 3 })),
    });
    wrap();
    await userEvent.click(await screen.findByRole('button', { name: 'Open allotment of B1-045 to A-1203' }));
    const panel = await screen.findByRole('dialog', { name: 'B1-045 · A-1203' });
    expect(await within(panel).findByText(/INV-2026-0501 · ₹250/)).toBeInTheDocument();
    expect(within(panel).queryByRole('button', { name: 'Swap' })).toBeNull();
    await userEvent.click(within(panel).getByRole('button', { name: 'End' }));
    const dlg = await screen.findByRole('dialog', { name: 'End B1-045 for A-1203' });
    const last = within(dlg).getByLabelText(/Last day/);
    await userEvent.clear(last);
    await userEvent.type(last, '2026-11-30');
    await userEvent.selectOptions(within(dlg).getByLabelText('Why'), 'REVOKED');
    await userEvent.click(within(dlg).getByRole('button', { name: 'End allotment' }));
    await waitFor(() =>
      expect(api.last('POST', '/parking/allotments/9101/end')!.body).toEqual({
        version: 2,
        toDate: '2026-11-30',
        endReason: 'REVOKED',
        endNote: null,
      }),
    );
  });

  it('transfers to another flat with an Idempotency-Key', async () => {
    const api = mockApi({
      'GET /parking/allotments': LIST,
      'GET /parking/allotments/9101': ok(allotmentDetailRaw()),
      'GET /units': ok([{ id: 102, label: 'A-1204', status: 'ACTIVE' }]),
      'POST /parking/allotments/9101/transfer': ok({
        ended: allotmentRaw({ status: 'ENDED' }),
        created: allotmentRaw({ id: 9300, unit: { id: 102, label: 'A-1204' } }),
      }),
    });
    wrap();
    await userEvent.click(await screen.findByRole('button', { name: 'Open allotment of B1-045 to A-1203' }));
    const panel = await screen.findByRole('dialog', { name: 'B1-045 · A-1203' });
    await userEvent.click(await within(panel).findByRole('button', { name: 'Transfer' }));
    const dlg = await screen.findByRole('dialog', { name: 'Transfer B1-045' });
    await userEvent.type(within(dlg).getByLabelText(/To flat/), 'A-1204');
    const sel = await within(dlg).findByLabelText('Matching flats');
    await waitFor(() => expect(within(sel).getByRole('option', { name: 'A-1204' })).toBeInTheDocument());
    await userEvent.selectOptions(sel, 'A-1204');
    const date = within(dlg).getByLabelText(/Transfer date/);
    await userEvent.clear(date);
    await userEvent.type(date, '2026-12-01');
    await userEvent.click(within(dlg).getByRole('button', { name: 'Transfer' }));
    await waitFor(() => expect(api.last('POST', '/parking/allotments/9101/transfer')).toBeTruthy());
    expect(api.last('POST', '/parking/allotments/9101/transfer')!.body).toEqual({
      version: 2,
      toUnitId: 102,
      transferDate: '2026-12-01',
      endNote: null,
    });
    const call = api.fn.mock.calls.find(c => String(c[0]).endsWith('/transfer'))!;
    expect(new Headers((call[1] as RequestInit).headers).get('Idempotency-Key')).toBeTruthy();
  });

  it('swaps on Premium with both versions', async () => {
    const other = slotRaw({
      id: 703,
      slotCode: 'B1-050',
      current: {
        allotmentId: 9150,
        tenure: 'OWNED',
        unitId: 150,
        unitLabel: 'B-501',
        fromDate: '2026-01-01',
        toDate: null,
        user: null,
      },
    });
    const api = mockApi({
      'GET /parking/allotments': LIST,
      'GET /parking/allotments/9101': ok(allotmentDetailRaw()),
      'GET /parking/allotments/9150': ok(allotmentDetailRaw({ id: 9150, version: 5 })),
      'GET /parking/slots': { ...ok([other]), extra: pageOf(1) },
      'POST /parking/allotments/swap': ok({ ended: [], created: [] }),
    });
    wrap({ marketplace: true });
    await userEvent.click(await screen.findByRole('button', { name: 'Open allotment of B1-045 to A-1203' }));
    const panel = await screen.findByRole('dialog', { name: 'B1-045 · A-1203' });
    await userEvent.click(await within(panel).findByRole('button', { name: 'Swap' }));
    const dlg = await screen.findByRole('dialog', { name: 'Swap B1-045 with another flat' });
    await userEvent.type(within(dlg).getByLabelText('Swap with slot'), 'B1-05');
    const sel = await within(dlg).findByLabelText('Matching slots');
    await waitFor(() => expect(within(sel).getAllByRole('option')).toHaveLength(2));
    await userEvent.selectOptions(sel, '703');
    await userEvent.click(within(dlg).getByRole('button', { name: 'Swap' }));
    await waitFor(() => expect(api.last('POST', '/parking/allotments/swap')).toBeTruthy());
    expect(api.last('POST', '/parking/allotments/swap')!.body).toMatchObject({
      a: { allotmentId: 9101, version: 2 },
      b: { allotmentId: 9150, version: 5 },
    });
    const slotsCall = api.fn.mock.calls.find(c => String(c[0]).includes('/parking/slots?'))!;
    const q = new URL(String(slotsCall[0])).searchParams;
    expect(q.get('vehicleClass')).toBe('FOUR_WHEELER');
    expect(q.get('allotted')).toBe('true');
  });

  it('shows the Charges check per flat for a month', async () => {
    const api = mockApi({
      'GET /parking/allotments': LIST,
      'GET /parking/charges/reconcile': { ...ok(reconcileRaw()), extra: pageOf(2) },
    });
    wrap();
    await screen.findByRole('table');
    await userEvent.click(screen.getByRole('button', { name: 'Charges check' }));
    const table = await screen.findByRole('table', { name: 'Charges check' });
    const rows = within(table).getAllByRole('row');
    expect(within(rows[1]!).getByText('B1-045 · Billing rule · ₹500')).toBeInTheDocument();
    expect(within(rows[1]!).getByText('Matches')).toBeInTheDocument();
    expect(within(rows[2]!).getByText('₹300 not invoiced yet')).toBeInTheDocument();
    const call = api.fn.mock.calls.find(c => String(c[0]).includes('/reconcile'))!;
    expect(new URL(String(call[0])).searchParams.get('month')).toMatch(/^\d{4}-\d{2}$/);
  });

  it('hides Allot and the actions for a view-only member', async () => {
    mockApi({
      'GET /parking/allotments': LIST,
      'GET /parking/allotments/9101': ok(allotmentDetailRaw()),
    });
    wrap({ canEdit: false });
    await screen.findByRole('table');
    expect(screen.queryByRole('button', { name: 'Allot' })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Open allotment of B1-045 to A-1203' }));
    const panel = await screen.findByRole('dialog', { name: 'B1-045 · A-1203' });
    await within(panel).findByText(/INV-2026-0501/);
    expect(within(panel).queryByRole('button', { name: 'End' })).toBeNull();
  });
});
