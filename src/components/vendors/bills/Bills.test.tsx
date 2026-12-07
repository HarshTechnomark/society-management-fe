import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '@/components/ui/Toast';
import { addDaysIST, todayIST } from '@/lib/indiaDate';
import { err, mockApi, navigationMock, ok, resetAll, search } from '@/test/helpers';
import { fakeUploader, signInAs } from '@/test/residentsHelpers';
import {
  VENDORS_ADMIN,
  VENDORS_PREMIUM,
  billDetailRaw,
  billRaw,
  pageOf,
  poRaw,
  tdsPreviewRaw,
  vendorOptionRaw,
} from '@/test/vendorsFixtures';
import { BillsTab, billQuery } from './BillsTab';
import { billAmounts, billBody, billErrors, emptyBillForm, type BillForm } from './billForm';

vi.mock('next/navigation', () => navigationMock());
// Long user-event flows; the default 5 s is too short when the whole suite runs in parallel.
vi.setConfig({ testTimeout: 30000 });
beforeEach(() => resetAll());

type Routes = Parameters<typeof mockApi>[0];
const today = todayIST();
const billDate = addDaysIST(today, -3);
const lastQuery = (api: ReturnType<typeof mockApi>, path: string) =>
  new URL(
    String(
      api.fn.mock.calls
        .map(c => String(c[0]))
        .filter(u => u.includes(`${path}?`))
        .at(-1),
    ),
  );

function show(extra: Routes = {}, perms = VENDORS_ADMIN, features = VENDORS_PREMIUM) {
  signInAs(perms, features);
  const api = mockApi({
    'GET /vendor-bills': ok(
      [
        billRaw(),
        billRaw({
          id: 208,
          billNo: null,
          status: 'DRAFT',
          vendorInvoiceNo: 'AQ/77',
          purchaseOrderId: 418,
          poNumber: 'PO/2026-27/000042',
          matchStatus: 'VARIANCE',
        }),
      ],
      'OK',
      pageOf(2),
    ),
    'GET /vendors/options': ok([vendorOptionRaw()]),
    'GET /purchase-orders': ok([], 'OK', pageOf(0)),
    'GET /vendor-bills/tds-preview': ok(tdsPreviewRaw()),
    ...extra,
  });
  render(
    <ToastProvider>
      <BillsTab />
    </ToastProvider>,
  );
  return api;
}

describe('bill form helpers (BR-21-32 … 38)', () => {
  const base: BillForm = {
    ...emptyBillForm(),
    vendorId: 31,
    vendorInvoiceNo: 'sgl/1187',
    billDate,
    taxable: '16000',
    cgst: '1440',
    sgst: '1440',
    files: [{ id: 9131, name: 'SGL-1187.pdf', mimeType: null, sizeBytes: null }],
  };

  it('works out the total and builds the 8.4.3 body from the spec example', () => {
    expect(billAmounts(base)).toMatchObject({ taxable: 1_600_000, total: 1_888_000, tds: null });
    expect(billErrors(base, today, 224_000)).toEqual({});
    expect(billBody({ ...base, tdsSection: '194C' }, 224_000)).toEqual({
      purchaseOrderId: null,
      vendorInvoiceNo: 'SGL/1187',
      billDate,
      dueDate: null,
      description: null,
      ledgerAccountCode: null,
      taxableValuePaise: 1_600_000,
      cgstPaise: 144_000,
      sgstPaise: 144_000,
      igstPaise: 0,
      roundOffPaise: 0,
      totalPaise: 1_888_000,
      itcEligible: true,
      tdsSection: '194C',
      tdsOverrideReason: null,
      varianceReason: null,
      fileIds: [9131],
    });
  });

  it('checks the GST split, round-off, dates and the TDS override reason', () => {
    expect(billErrors({ ...base, igst: '100' }, today, null).igstPaise).toMatch(/not both/);
    expect(billErrors({ ...base, sgst: '1000' }, today, null).sgstPaise).toBe('CGST and SGST must be equal.');
    expect(billErrors({ ...base, roundOff: '1.20' }, today, null).roundOffPaise).toBeDefined();
    expect(billErrors({ ...base, billDate: addDaysIST(today, 1) }, today, null).billDate).toMatch(/future/);
    expect(billErrors({ ...base, billDate: addDaysIST(today, -400) }, today, null).billDate).toMatch(/year/);
    expect(billErrors({ ...base, tds: '0' }, today, 224_000).tdsOverrideReason).toBeDefined();
    expect(billErrors({ ...base, tds: '20000' }, today, 224_000).tdsPaise).toMatch(/more than the taxable/);
    expect(
      billBody({ ...base, tds: '0', tdsOverrideReason: 'Lower deduction certificate' }, 224_000),
    ).toMatchObject({ tdsPaise: 0, tdsOverrideReason: 'Lower deduction certificate' });
  });

  it('maps the filters to 8.4.1 queries', () => {
    expect(billQuery('dueSoon', '', 1, '2026-12-05')).toMatchObject({
      dueBefore: '2026-12-12',
      sortBy: 'dueDate',
    });
    expect(billQuery('unpaid', '', 1).status).toEqual(['APPROVED', 'PARTIALLY_PAID']);
    expect(billQuery('variance', 'SGL', 1)).toMatchObject({ matchStatus: 'VARIANCE', q: 'SGL' });
  });
});

describe('Bills tab (S7)', () => {
  it('lists bills with status, match and outstanding, and filters', async () => {
    const api = show();
    const table = await screen.findByRole('table', { name: 'Vendor bills' });
    const rows = within(table).getAllByRole('row');
    expect(rows[1]).toHaveTextContent('VB/2026-27/000017');
    expect(rows[1]).toHaveTextContent('Approved · unpaid');
    expect(rows[1]).toHaveTextContent('Overdue');
    expect(rows[1]).toHaveTextContent('₹16,640');
    expect(rows[2]).toHaveTextContent('Draft');
    expect(rows[2]).toHaveTextContent('Variance');
    expect(rows[2]).toHaveTextContent('PO/2026-27/000042');
    await userEvent.click(screen.getByRole('button', { name: 'Due soon' }));
    await waitFor(() =>
      expect(lastQuery(api, '/vendor-bills').searchParams.get('dueBefore')).toBe(addDaysIST(today, 7)),
    );
    await userEvent.click(screen.getByRole('button', { name: 'Unpaid' }));
    await waitFor(() =>
      expect(lastQuery(api, '/vendor-bills').searchParams.get('status')).toBe('APPROVED,PARTIALLY_PAID'),
    );
    await userEvent.click(screen.getByRole('button', { name: 'Variance' }));
    await waitFor(() =>
      expect(lastQuery(api, '/vendor-bills').searchParams.get('matchStatus')).toBe('VARIANCE'),
    );
  });

  it('records a bill with the TDS suggestion, a bill copy, and submits it', async () => {
    fakeUploader();
    const draft = billDetailRaw({
      id: 300,
      billNo: null,
      status: 'DRAFT',
      approval: null,
      approvalRequestId: null,
      journal: null,
      files: [{ id: 55, name: 'bill.pdf', mimeType: 'application/pdf', sizeBytes: 1000 }],
      version: 1,
    });
    const api = show({
      'POST /vendor-bills': ok(draft),
      'POST /vendor-bills/300/submit': ok({
        id: 300,
        status: 'PENDING_APPROVAL',
        billNo: null,
        matchStatus: 'NOT_APPLICABLE',
        approvalRequestId: 3500,
      }),
    });
    await userEvent.click(await screen.findByRole('button', { name: 'Record bill' }));
    const drawer = await screen.findByRole('dialog', { name: 'Record a bill' });
    await userEvent.selectOptions(await within(drawer).findByRole('combobox', { name: /^Vendor/ }), '31');
    await userEvent.type(within(drawer).getByLabelText(/^Vendor invoice no/), 'sgl/1188');
    await userEvent.type(within(drawer).getByLabelText(/^Invoice date/), billDate);
    await userEvent.type(within(drawer).getByLabelText(/^Taxable value/), '16000');
    await userEvent.type(within(drawer).getByLabelText('CGST (₹)'), '1440');
    await userEvent.type(within(drawer).getByLabelText('SGST (₹)'), '1440');
    const tdsPanel = within(drawer).getByRole('region', { name: 'TDS' });
    expect(await within(tdsPanel).findByText('₹2,240')).toBeInTheDocument();
    expect(within(tdsPanel).getByText('Verify TDS with your CA.')).toBeInTheDocument();
    expect(within(tdsPanel).getByText(/crosses the threshold/)).toBeInTheDocument();
    const preview = lastQuery(api, '/vendor-bills/tds-preview').searchParams;
    expect(preview.get('vendorId')).toBe('31');
    expect(preview.get('taxableValuePaise')).toBe('1600000');
    expect(within(drawer).getByLabelText('Bill totals')).toHaveTextContent('Net payable₹16,640');

    // Submitting without a bill copy is stopped first.
    await userEvent.click(within(drawer).getByRole('button', { name: 'Submit for approval' }));
    expect(within(drawer).getByText('Upload a copy of the bill.')).toBeInTheDocument();
    await userEvent.upload(
      within(drawer).getByLabelText('Upload the bill'),
      new File(['x'], 'bill.pdf', { type: 'application/pdf' }),
    );
    await within(drawer).findByRole('list', { name: 'Attached files' });

    await userEvent.click(within(drawer).getByRole('button', { name: 'Submit for approval' }));
    await waitFor(() => expect(api.last('POST', '/vendor-bills/300/submit')?.body).toEqual({ version: 1 }));
    expect(api.last('POST', '/vendor-bills')?.body).toMatchObject({
      vendorId: 31,
      vendorInvoiceNo: 'SGL/1188',
      billDate,
      taxableValuePaise: 1_600_000,
      cgstPaise: 144_000,
      sgstPaise: 144_000,
      totalPaise: 1_888_000,
      fileIds: [55],
    });
    expect(api.last('POST', '/vendor-bills')?.body).not.toHaveProperty('tdsPaise');
    expect(await screen.findByText('Sent for approval.')).toBeInTheDocument();
    expect(screen.queryByRole('dialog', { name: 'Record a bill' })).toBeNull();
  });

  it('starts a bill against `?po=` and asks for a variance reason (US-21-06)', async () => {
    search.current = new URLSearchParams('tab=bills&po=418');
    const po = poRaw({ status: 'RECEIVED', receivedValuePaise: 2_050_000, billedTaxablePaise: 0 });
    show({
      'GET /purchase-orders/418': ok({ ...po, lines: [], quotations: [], bills: [] }),
      'GET /purchase-orders': ok([po], 'OK', pageOf(1)),
      'GET /vendors/options': ok([
        vendorOptionRaw({ id: 32, vendorCode: 'VEN-0002', legalName: 'Aqua Pumps and Engineers' }),
      ]),
    });
    const drawer = await screen.findByRole('dialog', { name: 'Record a bill' });
    expect(await within(drawer).findByLabelText(/^Purchase order/)).toHaveValue('418');
    await userEvent.type(within(drawer).getByLabelText(/^Taxable value/), '21000');
    const match = within(drawer).getByRole('region', { name: 'Match' });
    expect(match).toHaveTextContent('Billable (received less billed)₹20,500');
    expect(match).toHaveTextContent('Allowed difference₹410');
    expect(within(match).getByText('Variance')).toBeInTheDocument();
    expect(within(match).getByLabelText(/Reason for the difference/)).toBeInTheDocument();
    await userEvent.clear(within(drawer).getByLabelText(/^Taxable value/));
    await userEvent.type(within(drawer).getByLabelText(/^Taxable value/), '20800');
    expect(within(match).getByText('Matched')).toBeInTheDocument();
  });

  it('shows the server match returned by the save (README 3.4 `match`)', async () => {
    search.current = new URLSearchParams('tab=bills&po=418');
    const po = poRaw({ status: 'RECEIVED', receivedValuePaise: 2_050_000, billedTaxablePaise: 0 });
    show({
      'GET /purchase-orders/418': ok({ ...po, lines: [], quotations: [], bills: [] }),
      'GET /purchase-orders': ok([po], 'OK', pageOf(1)),
      'POST /vendor-bills': ok(
        billDetailRaw({
          id: 301,
          status: 'DRAFT',
          billNo: null,
          purchaseOrder: { id: 418, poNumber: po.poNumber },
          purchaseOrderId: 418,
          taxableValuePaise: 2_100_000,
          matchStatus: 'VARIANCE',
          match: { billableTaxablePaise: 2_000_000, variancePaise: 100_000, tolerancePaise: 40_000 },
        }),
      ),
    });
    const drawer = await screen.findByRole('dialog', { name: 'Record a bill' });
    expect(await within(drawer).findByLabelText(/^Purchase order/)).toHaveValue('418');
    await userEvent.type(within(drawer).getByLabelText(/^Vendor invoice no/), 'SGL/1190');
    await userEvent.type(within(drawer).getByLabelText(/^Invoice date/), billDate);
    await userEvent.type(within(drawer).getByLabelText(/^Taxable value/), '21000');
    await userEvent.click(within(drawer).getByRole('button', { name: 'Save draft' }));
    const match = within(drawer).getByRole('region', { name: 'Match' });
    await waitFor(() => expect(match).toHaveTextContent('Billable (received less billed)₹20,000'));
    expect(match).toHaveTextContent('Difference₹1,000');
    expect(match).toHaveTextContent('Allowed difference₹400');
    expect(within(match).getByText('Checked by the server when the bill was saved.')).toBeInTheDocument();
  });

  it('shows server errors such as a duplicate invoice number', async () => {
    show({ 'POST /vendor-bills': err(409, 'DUPLICATE_VENDOR_INVOICE') });
    await userEvent.click(await screen.findByRole('button', { name: 'Record bill' }));
    const drawer = await screen.findByRole('dialog', { name: 'Record a bill' });
    await userEvent.selectOptions(await within(drawer).findByRole('combobox', { name: /^Vendor/ }), '31');
    await userEvent.type(within(drawer).getByLabelText(/^Vendor invoice no/), 'SGL/1187');
    await userEvent.type(within(drawer).getByLabelText(/^Invoice date/), billDate);
    await userEvent.type(within(drawer).getByLabelText(/^Taxable value/), '16000');
    await userEvent.click(within(drawer).getByRole('button', { name: 'Save draft' }));
    expect(
      await within(drawer).findByText('This vendor invoice number is already used this financial year.'),
    ).toBeInTheDocument();
  });

  it('keeps a refused submit (422) in the drawer, not only in a toast', async () => {
    search.current = new URLSearchParams('tab=bills&open=208');
    const draft = billDetailRaw({
      id: 208,
      billNo: null,
      status: 'DRAFT',
      approval: null,
      approvalRequestId: null,
      journal: null,
      files: [{ id: 55, name: 'bill.pdf', mimeType: 'application/pdf', sizeBytes: 1000 }],
      version: 2,
    });
    show({
      'GET /vendor-bills/208': ok(draft),
      'PATCH /vendor-bills/208': ok({ ...draft, version: 3 }),
      'POST /vendor-bills/208/submit': err(
        422,
        'APPROVAL_RULE_MISSING',
        undefined,
        'No approval rule covers this vendor bill',
      ),
    });
    const drawer = await screen.findByRole('dialog', { name: /^Bill/ });
    await userEvent.click(await within(drawer).findByRole('button', { name: 'Submit for approval' }));
    expect(await within(drawer).findByTestId('validation-summary')).toHaveTextContent(/approval rule/i);
  });

  it('opens `?open=<id>` read-only with the payment hand-off and Cancel for another member', async () => {
    search.current = new URLSearchParams('tab=bills&open=207');
    const api = show(
      {
        'GET /vendor-bills/207': ok(
          billDetailRaw({
            files: [
              {
                id: 9131,
                name: 'SGL-1187.pdf',
                contentType: 'application/pdf',
                url: 'https://files.test/b.pdf',
              },
            ],
          }),
        ),
        'POST /vendor-bills/207/cancel': ok({
          id: 207,
          status: 'CANCELLED',
          reversalVoucherNo: 'JV/2026-27/000400',
        }),
      },
      [...VENDORS_ADMIN, 'finance.expenses.create'],
    );
    const drawer = await screen.findByRole('dialog', { name: 'Bill VB/2026-27/000017' });
    expect(await within(drawer).findByText('JV/2026-27/000311')).toBeInTheDocument();
    expect(within(drawer).getByText(/Verify TDS with your CA/)).toBeInTheDocument();
    expect(within(drawer).getByRole('link', { name: 'SGL-1187.pdf' })).toHaveAttribute(
      'href',
      'https://files.test/b.pdf',
    );
    expect(within(drawer).getByRole('link', { name: 'Record payment' })).toHaveAttribute(
      'href',
      '/admin/accounts/expenses?vendorBillId=207',
    );
    await userEvent.click(within(drawer).getByRole('button', { name: 'Cancel bill' }));
    const dlg = await screen.findByRole('dialog', { name: 'Cancel this bill' });
    await userEvent.type(within(dlg).getByLabelText(/Reason/), 'Vendor issued a credit note');
    await userEvent.click(within(dlg).getByRole('button', { name: 'Cancel bill' }));
    await waitFor(() =>
      expect(api.last('POST', '/vendor-bills/207/cancel')?.body).toEqual({
        reason: 'Vendor issued a credit note',
        version: 3,
      }),
    );
    expect(await screen.findByText('Bill cancelled. Reversal JV/2026-27/000400.')).toBeInTheDocument();
  });

  it('hides Cancel from the bill creator and the payment link without the expenses key', async () => {
    search.current = new URLSearchParams('tab=bills&open=207');
    show({ 'GET /vendor-bills/207': ok(billDetailRaw({ createdBy: { id: 101, name: 'Rajesh Kulkarni' } })) });
    const drawer = await screen.findByRole('dialog', { name: 'Bill VB/2026-27/000017' });
    await within(drawer).findByText('JV/2026-27/000311');
    expect(within(drawer).queryByRole('button', { name: 'Cancel bill' })).toBeNull();
    expect(within(drawer).getByText(/Someone other than the person who recorded it/)).toBeInTheDocument();
    expect(within(drawer).queryByRole('link', { name: 'Record payment' })).toBeNull();
    expect(within(drawer).getByText('The treasurer pays this bill from Accounts.')).toBeInTheDocument();
  });

  it('edits a draft with its version and withdraws a pending bill', async () => {
    search.current = new URLSearchParams('tab=bills&open=208');
    const draft = billDetailRaw({
      id: 208,
      billNo: null,
      status: 'CHANGES_REQUESTED',
      decisionReason: 'Attach the delivery challan',
      vendorInvoiceNo: 'AQ/77',
      billDate,
      dueDate: today,
      version: 5,
    });
    const api = show({
      'GET /vendor-bills/208': ok(draft),
      'PATCH /vendor-bills/208': ok({ ...draft, version: 6 }),
      'POST /vendor-bills/208/withdraw': ok({ id: 208, status: 'DRAFT', version: 7 }),
    });
    const drawer = await screen.findByRole('dialog', { name: 'Bill AQ/77' });
    expect(await within(drawer).findByText(/Attach the delivery challan/)).toBeInTheDocument();
    expect(within(drawer).getByLabelText('Vendor')).toHaveValue(
      'Shree Ganesh Lift Services Pvt Ltd (VEN-0001)',
    );
    await userEvent.click(within(drawer).getByRole('button', { name: 'Save draft' }));
    await waitFor(() => expect(api.last('PATCH', '/vendor-bills/208')?.body).toMatchObject({ version: 5 }));
    expect(api.last('PATCH', '/vendor-bills/208')?.body).not.toHaveProperty('vendorId');
    await userEvent.click(within(drawer).getByRole('button', { name: 'Withdraw' }));
    const dlg = await screen.findByRole('dialog', { name: 'Withdraw from approval' });
    await userEvent.type(within(dlg).getByLabelText(/Reason/), 'Wrong invoice');
    await userEvent.click(within(dlg).getByRole('button', { name: 'Withdraw' }));
    await waitFor(() => expect(api.last('POST', '/vendor-bills/208/withdraw')).toBeDefined());
  });

  it('hides Record bill without the create key', async () => {
    show({}, ['vendors.purchase_orders.view']);
    await screen.findByRole('table', { name: 'Vendor bills' });
    expect(screen.queryByRole('button', { name: 'Record bill' })).toBeNull();
  });
});
