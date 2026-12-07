import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '@/components/ui/Toast';
import { todayIST } from '@/lib/indiaDate';
import { err, mockApi, navigationMock, ok, resetAll, router } from '@/test/helpers';
import { signInAs } from '@/test/residentsHelpers';
import {
  VENDORS_ACCOUNTANT,
  VENDORS_ADMIN,
  VENDORS_PREMIUM,
  pageOf,
  poDetailRaw,
  poRaw,
  vendorOptionRaw,
  vendorsMetaRaw,
} from '@/test/vendorsFixtures';
import { PoDetailScreen, pdfRetry } from './PoDetailScreen';
import { PoEditorScreen } from './PoEditorScreen';
import { PurchaseOrdersTab, poQuery } from './PurchaseOrdersTab';
import { emptyPoForm, justificationNeeded, liveTotals, poBody, poErrors, type PoForm } from './poForm';
import { expectedMatch, milliInput, paiseInput, toPaise, toSignedPaise } from './procurement';

vi.mock('next/navigation', () => navigationMock());
// Long user-event flows; the default 5 s is too short when the whole suite runs in parallel.
vi.setConfig({ testTimeout: 30000 });
beforeEach(() => resetAll());

type Routes = Parameters<typeof mockApi>[0];
const wrap = (ui: React.ReactNode) => render(<ToastProvider>{ui}</ToastProvider>);
const aqua = vendorOptionRaw({
  id: 32,
  vendorCode: 'VEN-0002',
  legalName: 'Aqua Pumps and Engineers',
});
const lastQuery = (api: ReturnType<typeof mockApi>, path: string) =>
  new URL(
    String(
      api.fn.mock.calls
        .map(c => String(c[0]))
        .filter(u => u.includes(`${path}?`))
        .at(-1),
    ),
  );

describe('part B helpers', () => {
  it('parses rupees, milli and the default BR-21-36 match', () => {
    expect(toPaise('4,500.5')).toBe(450050);
    expect(toPaise('1.234')).toBeNull();
    expect(toSignedPaise('-0.40')).toBe(-40);
    expect(paiseInput(450000)).toBe('4500');
    expect(paiseInput(12345)).toBe('123.45');
    expect(milliInput(1500)).toBe('1.5');
    // US-21-06: billable ₹20,500; tolerance min(₹410, ₹500).
    expect(expectedMatch(2_100_000, 2_050_000)).toEqual({
      status: 'VARIANCE',
      variance: 50_000,
      tolerance: 41_000,
    });
    expect(expectedMatch(2_080_000, 2_050_000).status).toBe('MATCHED');
  });

  it('builds the 8.3.2 body from the spec example with live BR-21-21 totals', () => {
    const f: PoForm = {
      ...emptyPoForm(),
      vendorId: 32,
      title: 'Pump seal replacement, Tower B sump',
      ledgerAccountCode: '5320',
      lines: [
        {
          ...emptyPoForm().lines[0]!,
          description: 'Mechanical seal for 7.5 HP pump',
          hsnSac: '8484',
          qty: '4',
          rate: '4500',
        },
        {
          ...emptyPoForm().lines[0]!,
          itemType: 'SERVICE',
          description: 'Labour: seal replacement',
          hsnSac: '9987',
          uom: 'JOB',
          qty: '1',
          rate: '2500',
        },
      ],
      quotations: [
        {
          key: 'a',
          vendorId: 32,
          vendorName: 'Aqua Pumps and Engineers',
          amount: '24190',
          validUntil: '',
          fileId: null,
          note: '',
        },
        {
          key: 'b',
          vendorId: null,
          vendorName: 'Jal Engineering Works',
          amount: '25960',
          validUntil: '',
          fileId: null,
          note: '',
        },
      ],
      selectedQuotationNo: 1,
    };
    const t = liveTotals(f.lines, false);
    expect(t).toMatchObject({ subtotal: 2_050_000, cgst: 184_500, sgst: 184_500, igst: 0, total: 2_419_000 });
    expect(liveTotals(f.lines, true).igst).toBe(369_000);
    expect(poErrors(f, true, todayIST())).toEqual({});
    const body = poBody(f, true);
    expect(body.lines[0]).toEqual({
      itemType: 'GOODS',
      description: 'Mechanical seal for 7.5 HP pump',
      hsnSac: '8484',
      uom: 'NOS',
      quantityMilli: 4000,
      ratePaise: 450000,
      gstRatePct: '18.0000',
      assetId: null,
    });
    expect(body.quotations?.[1]).toMatchObject({
      vendorName: 'Jal Engineering Works',
      amountPaise: 2_596_000,
    });
    expect(body.selectedQuotationNo).toBe(1);
    expect(poBody(f, false).quotations).toBeUndefined();
    // US-21-05: ₹30,000 with 2 quotations needs a justification; a non-lowest pick too.
    expect(justificationNeeded(f, 3_000_000)).toBe('TOO_FEW');
    expect(justificationNeeded({ ...f, selectedQuotationNo: 2 }, 2_000_000)).toBe('NOT_LOWEST');
    expect(justificationNeeded(f, 2_000_000)).toBeNull();
  });

  it('maps the segments to 8.3.1 filters', () => {
    expect(poQuery('awaitingBill', 32, ' PO/2026 ', 2)).toEqual({
      status: undefined,
      awaitingBill: true,
      vendorId: 32,
      q: 'PO/2026',
      page: 2,
      limit: 20,
    });
    expect(poQuery('drafts', null, '', 1).status).toEqual(['DRAFT', 'CHANGES_REQUESTED', 'REJECTED']);
  });
});

describe('Purchase orders tab (S5 list)', () => {
  function show(perms = VENDORS_ADMIN, extra: Routes = {}) {
    signInAs(perms, VENDORS_PREMIUM);
    const api = mockApi({
      'GET /purchase-orders': ok(
        [
          poRaw(),
          poRaw({ id: 419, poNumber: null, status: 'DRAFT', receivedValuePaise: 0, title: 'CCTV cables' }),
        ],
        'OK',
        pageOf(2),
      ),
      'GET /vendors/options': ok([vendorOptionRaw(), aqua]),
      ...extra,
    });
    wrap(<PurchaseOrdersTab />);
    return api;
  }

  it('lists orders with status, awaiting-bill chip and filters', async () => {
    const api = show();
    const table = await screen.findByRole('table', { name: 'Purchase orders' });
    const rows = within(table).getAllByRole('row');
    expect(rows[1]).toHaveTextContent('PO/2026-27/000042');
    expect(rows[1]).toHaveTextContent('Partly received');
    expect(rows[1]).toHaveTextContent('Awaiting bill');
    expect(rows[1]).toHaveTextContent('₹24,190');
    expect(within(rows[1]!).getByRole('link', { name: 'PO/2026-27/000042' })).toHaveAttribute(
      'href',
      '/admin/vendors/purchase-orders/418',
    );
    expect(rows[2]).toHaveTextContent('Draft');
    expect(screen.getByRole('link', { name: 'New purchase order' })).toHaveAttribute(
      'href',
      '/admin/vendors/purchase-orders/new',
    );
    await userEvent.click(screen.getByRole('button', { name: 'Awaiting bill' }));
    await waitFor(() =>
      expect(lastQuery(api, '/purchase-orders').searchParams.get('awaitingBill')).toBe('true'),
    );
    await userEvent.selectOptions(await screen.findByLabelText('Vendor'), '32');
    await waitFor(() => expect(lastQuery(api, '/purchase-orders').searchParams.get('vendorId')).toBe('32'));
  });

  it('gives an accountant the vendor filter from /vendors/options and no New button without the create key', async () => {
    const api = show(['vendors.purchase_orders.view']);
    await screen.findByRole('table', { name: 'Purchase orders' });
    expect(await screen.findByLabelText('Vendor')).toBeInTheDocument();
    expect(lastQuery(api, '/vendors/options').searchParams.get('includeInactive')).toBe('true');
    expect(api.calls.some(c => c.method === 'GET' && c.path === '/vendors')).toBe(false);
    expect(screen.queryByRole('link', { name: 'New purchase order' })).toBeNull();
  });
});

describe('PO editor (S5)', () => {
  it('creates a draft with lines and quotations, then submits it', async () => {
    signInAs(VENDORS_ADMIN, VENDORS_PREMIUM);
    const saved = poDetailRaw({ id: 500, poNumber: null, status: 'DRAFT', version: 1, bills: [] });
    const api = mockApi({
      'GET /vendors/options': ok([aqua]),
      'POST /purchase-orders': ok(saved),
      'POST /purchase-orders/500/submit': ok({
        id: 500,
        status: 'PENDING_APPROVAL',
        poNumber: null,
        approvalRequestId: 3400,
        warnings: [],
      }),
    });
    wrap(<PoEditorScreen />);
    await userEvent.selectOptions(await screen.findByLabelText(/^Vendor/), '32');
    await userEvent.type(screen.getByLabelText(/^Title/), 'Pump seal replacement');
    const line1 = screen.getByRole('group', { name: 'Line 1' });
    await userEvent.type(within(line1).getByLabelText(/^Description/), 'Mechanical seal');
    await userEvent.clear(within(line1).getByLabelText(/^Quantity/));
    await userEvent.type(within(line1).getByLabelText(/^Quantity/), '4');
    await userEvent.type(within(line1).getByLabelText(/^Rate/), '4500');
    expect(screen.getByTestId('line-1-total')).toHaveTextContent('₹21,240');
    await userEvent.click(screen.getByRole('button', { name: 'Add line' }));
    const line2 = screen.getByRole('group', { name: 'Line 2' });
    await userEvent.type(within(line2).getByLabelText(/^Description/), 'Labour');
    await userEvent.selectOptions(within(line2).getByLabelText('Unit'), 'JOB');
    await userEvent.type(within(line2).getByLabelText(/^Rate/), '2500');
    expect(screen.getByLabelText('Totals')).toHaveTextContent('Total₹24,190');

    await userEvent.click(screen.getByRole('button', { name: 'Add quotation' }));
    await userEvent.click(screen.getByRole('button', { name: 'Add quotation' }));
    const q1 = screen.getByRole('group', { name: 'Quotation 1' });
    await userEvent.click(within(q1).getByRole('button', { name: "Use the order's vendor" }));
    await userEvent.type(within(q1).getByLabelText(/^Amount/), '24190');
    const q2 = screen.getByRole('group', { name: 'Quotation 2' });
    await userEvent.type(within(q2).getByLabelText(/^Quoted by/), 'Jal Engineering Works');
    await userEvent.type(within(q2).getByLabelText(/^Amount/), '25960');
    expect(within(q1).getByText('Lowest')).toBeInTheDocument();
    expect(screen.queryByLabelText('Justification')).toBeNull();

    // Picking the dearer quote asks for a justification before submit (BR-21-24).
    await userEvent.click(within(q2).getByRole('radio', { name: 'Select quotation 2' }));
    await userEvent.click(screen.getByRole('button', { name: 'Submit for approval' }));
    expect(
      await screen.findByText('Explain why a quotation other than the lowest was selected.'),
    ).toBeInTheDocument();
    expect(api.last('POST', '/purchase-orders')).toBeUndefined();
    await userEvent.click(within(q1).getByRole('radio', { name: 'Select quotation 1' }));

    await userEvent.click(screen.getByRole('button', { name: 'Submit for approval' }));
    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/admin/vendors/purchase-orders/500'));
    const body = api.last('POST', '/purchase-orders')?.body as Record<string, unknown>;
    expect(body).toMatchObject({
      vendorId: 32,
      title: 'Pump seal replacement',
      orderType: 'GOODS',
      selectedQuotationNo: 1,
      lines: [
        { description: 'Mechanical seal', quantityMilli: 4000, ratePaise: 450000, gstRatePct: '18.0000' },
        { description: 'Labour', uom: 'JOB', quantityMilli: 1000, ratePaise: 250000 },
      ],
      quotations: [
        { vendorId: 32, vendorName: 'Aqua Pumps and Engineers', amountPaise: 2_419_000 },
        { vendorId: null, vendorName: 'Jal Engineering Works', amountPaise: 2_596_000 },
      ],
    });
    expect(body).not.toHaveProperty('totalPaise');
    expect(api.last('POST', '/purchase-orders/500/submit')?.body).toEqual({ version: 1 });
    expect(await screen.findByText('Sent for approval.')).toBeInTheDocument();
  });

  it('shows inline errors and a summary, and the server reason', async () => {
    signInAs(VENDORS_ADMIN, VENDORS_PREMIUM);
    mockApi({
      'GET /vendors/options': ok([aqua]),
      'POST /purchase-orders': err(422, 'GST_NOT_ALLOWED'),
    });
    wrap(<PoEditorScreen />);
    await screen.findByRole('option', { name: /Aqua Pumps/ });
    await userEvent.click(screen.getByRole('button', { name: 'Save draft' }));
    const summary = screen.getByTestId('validation-summary');
    expect(summary).toHaveTextContent('Choose a vendor.');
    expect(summary).toHaveTextContent('Row 1, description');
    await userEvent.selectOptions(screen.getByLabelText(/^Vendor/), '32');
    await userEvent.type(screen.getByLabelText(/^Title/), 'Seal job');
    const line1 = screen.getByRole('group', { name: 'Line 1' });
    await userEvent.type(within(line1).getByLabelText(/^Description/), 'Seal');
    await userEvent.type(within(line1).getByLabelText(/^Rate/), '100');
    await userEvent.click(screen.getByRole('button', { name: 'Save draft' }));
    expect(
      await screen.findByText('This vendor is not registered for GST, so GST cannot be charged.'),
    ).toBeInTheDocument();
  });

  it('shows IGST before the first save when the vendor is in another state (GET /vendors/meta)', async () => {
    signInAs(['vendors.purchase_orders.view', 'vendors.purchase_orders.create'], VENDORS_PREMIUM);
    const api = mockApi({
      'GET /vendors/options': ok([
        aqua,
        vendorOptionRaw({ id: 33, legalName: 'Karnataka Pumps', stateCode: '29' }),
      ]),
      'GET /vendors/meta': ok(
        vendorsMetaRaw({}, { minQuotations: 2, quotationsRequiredAbovePaise: 1_000_000 }),
      ),
    });
    wrap(<PoEditorScreen />);
    await userEvent.selectOptions(await screen.findByLabelText(/^Vendor/), '33');
    const line1 = screen.getByRole('group', { name: 'Line 1' });
    await userEvent.type(within(line1).getByLabelText(/^Rate/), '1000');
    const totals = screen.getByLabelText('Totals');
    expect(totals).toHaveTextContent('IGST');
    expect(totals).not.toHaveTextContent('CGST');
    expect(screen.getByText(/The vendor is in another state, so IGST applies/)).toBeInTheDocument();
    await userEvent.selectOptions(screen.getByLabelText(/^Vendor/), '32');
    expect(screen.getByLabelText('Totals')).toHaveTextContent('CGST');
    // The society's quotation rule from the meta replaces the spec default.
    expect(screen.getByText(/For orders of ₹10,000 or more, attach 2 quotations/)).toBeInTheDocument();
    expect(api.calls.some(c => c.method === 'GET' && c.path === '/vendors')).toBe(false);
  });

  it('sets GST 0 % for an unregistered vendor and checks it on the screen', async () => {
    signInAs(VENDORS_ADMIN, VENDORS_PREMIUM);
    const api = mockApi({
      'GET /vendors/options': ok([
        vendorOptionRaw({ id: 34, legalName: 'Local Plumber', gstRegistrationType: 'UNREGISTERED' }),
      ]),
    });
    wrap(<PoEditorScreen />);
    await userEvent.selectOptions(await screen.findByLabelText(/^Vendor/), '34');
    expect(screen.getByText(/not registered for GST \(or pays composition tax\)/)).toBeInTheDocument();
    const line1 = screen.getByRole('group', { name: 'Line 1' });
    const gst = within(line1).getByLabelText(/^GST/);
    expect(gst).toHaveValue('0.0000');
    // The select stays usable, so the BR-21-22 rule is checked on the screen before the server.
    expect(gst).toBeEnabled();
    await userEvent.type(screen.getByLabelText(/^Title/), 'Tap repair');
    await userEvent.type(within(line1).getByLabelText(/^Description/), 'Washer');
    await userEvent.type(within(line1).getByLabelText(/^Rate/), '100');
    await userEvent.selectOptions(gst, '18.0000');
    await userEvent.click(screen.getByRole('button', { name: 'Save draft' }));
    expect(screen.getByTestId('validation-summary')).toHaveTextContent('This vendor cannot charge GST.');
    expect(api.last('POST', '/purchase-orders')).toBeUndefined();
  });

  it('treats a composition vendor like an unregistered one', async () => {
    signInAs(VENDORS_ADMIN, VENDORS_PREMIUM);
    mockApi({
      'GET /vendors/options': ok([
        vendorOptionRaw({ id: 35, legalName: 'Small Works', gstRegistrationType: 'COMPOSITION' }),
      ]),
    });
    wrap(<PoEditorScreen />);
    await userEvent.selectOptions(await screen.findByLabelText(/^Vendor/), '35');
    expect(within(screen.getByRole('group', { name: 'Line 1' })).getByLabelText(/^GST/)).toHaveValue(
      '0.0000',
    );
  });

  it('edits a rejected draft with its version and keeps the vendor fixed', async () => {
    signInAs(VENDORS_ADMIN, VENDORS_PREMIUM);
    const d = poDetailRaw({
      id: 420,
      poNumber: null,
      status: 'REJECTED',
      decisionReason: 'Too costly',
      expectedDeliveryDate: null,
      version: 4,
    });
    const api = mockApi({
      'GET /purchase-orders/420': ok(d),
      'PATCH /purchase-orders/420': ok({ ...d, status: 'DRAFT', version: 5 }),
    });
    wrap(<PoEditorScreen poId={420} />);
    expect(await screen.findByText(/This order was rejected/)).toHaveTextContent('Too costly');
    expect(screen.getByLabelText('Vendor')).toHaveValue('Aqua Pumps and Engineers (VEN-0002)');
    expect(screen.getByRole('group', { name: 'Line 2' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Save draft' }));
    await waitFor(() =>
      expect(api.last('PATCH', '/purchase-orders/420')?.body).toMatchObject({ version: 4 }),
    );
    expect(await screen.findByText('Draft saved.')).toBeInTheDocument();
  });

  it('checks the GST rule on a saved draft whose vendor cannot charge GST', async () => {
    signInAs(VENDORS_ADMIN, VENDORS_PREMIUM);
    const d = poDetailRaw({ id: 421, poNumber: null, status: 'DRAFT', expectedDeliveryDate: null });
    const api = mockApi({
      'GET /purchase-orders/421': ok(d),
      'GET /vendors/options': ok([{ ...aqua, gstRegistrationType: 'UNREGISTERED' }]),
    });
    wrap(<PoEditorScreen poId={421} />);
    expect(await screen.findByText(/not registered for GST/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Save draft' }));
    expect(screen.getByTestId('validation-summary')).toHaveTextContent('This vendor cannot charge GST.');
    expect(api.last('PATCH', '/purchase-orders/421')).toBeUndefined();
  });

  it('refuses to edit an issued order', async () => {
    signInAs(VENDORS_ADMIN, VENDORS_PREMIUM);
    mockApi({ 'GET /purchase-orders/418': ok(poDetailRaw({ status: 'ISSUED' })) });
    wrap(<PoEditorScreen poId={418} />);
    expect(await screen.findByText(/can no longer be edited/)).toBeInTheDocument();
  });

  it('hides quotations without the comparison sheet and Submit without threshold approvals', async () => {
    signInAs(
      VENDORS_ADMIN,
      VENDORS_PREMIUM.filter(
        k => k !== 'procurement.comparison_sheet' && k !== 'procurement.threshold_based_approvals',
      ),
    );
    mockApi({ 'GET /vendors/options': ok([aqua]) });
    wrap(<PoEditorScreen />);
    await screen.findByRole('option', { name: /Aqua Pumps/ });
    expect(screen.queryByRole('button', { name: 'Add quotation' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Submit for approval' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Save draft' })).toBeInTheDocument();
  });
});

describe('PO detail (S6)', () => {
  function show(raw: object, extra: Routes = {}, perms = VENDORS_ADMIN) {
    signInAs(perms, VENDORS_PREMIUM);
    const api = mockApi({ 'GET /purchase-orders/418': ok(poDetailRaw(raw)), ...extra });
    wrap(<PoDetailScreen poId={418} />);
    return api;
  }

  it('shows the timeline, approval card, lines with received quantity and quotations', async () => {
    show({});
    expect(
      await screen.findByRole('heading', { name: 'Pump seal replacement, Tower B sump' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('list', { name: 'Progress' })).toHaveTextContent(
      'DraftApprovedIssuedReceivedClosed',
    );
    expect(screen.getByText('Issued', { selector: '[aria-current="step"]' })).toBeInTheDocument();
    const approval = screen.getByRole('region', { name: 'Approval' });
    expect(within(approval).getByRole('link', { name: 'Open the approval request' })).toHaveAttribute(
      'href',
      '/admin/approvals/3301',
    );
    const lines = screen.getByRole('table', { name: 'Order lines' });
    expect(within(lines).getAllByRole('row')[1]).toHaveTextContent('3 of 4');
    expect(screen.getByRole('list', { name: 'Quotations' })).toHaveTextContent('Lowest');
    expect(screen.getByRole('link', { name: 'Record a bill' })).toHaveAttribute(
      'href',
      '/admin/vendors?tab=bills&po=418',
    );
    expect(screen.getByRole('button', { name: 'Close' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cancel order' })).toBeNull();
  });

  it('keeps a refused submit (422) on the order page, not only in a toast', async () => {
    show(
      { status: 'DRAFT', poNumber: null, approval: null },
      {
        'POST /purchase-orders/418/submit': err(
          422,
          'VENDOR_KYC_EXPIRED',
          undefined,
          'A KYC document of this vendor has expired',
        ),
      },
    );
    await userEvent.click(await screen.findByRole('button', { name: 'Submit for approval' }));
    const page = await screen.findByText(/KYC document of this vendor has expired/, {
      selector: '[data-testid="po-action-error"] *',
    });
    expect(page).toBeInTheDocument();
  });

  it('records a receipt with a reason when a line goes down', async () => {
    const api = show(
      {},
      {
        'POST /purchase-orders/418/receipts': ok({
          id: 418,
          status: 'PARTIALLY_RECEIVED',
          receivedValuePaise: 900000,
          lines: [{ lineId: 8801, receivedQtyMilli: 2000 }],
          version: 7,
        }),
      },
    );
    await userEvent.click(await screen.findByRole('button', { name: 'Record receipt' }));
    const dlg = await screen.findByRole('dialog', { name: 'Record receipt' });
    const seal = within(dlg).getByLabelText('Received: Mechanical seal for 7.5 HP pump');
    expect(seal).toHaveValue('3');
    await userEvent.clear(seal);
    await userEvent.type(seal, '5');
    await userEvent.click(within(dlg).getByRole('button', { name: 'Save receipt' }));
    expect(within(dlg).getByText('The received quantity is more than ordered.')).toBeInTheDocument();
    await userEvent.clear(seal);
    await userEvent.type(seal, '2');
    await userEvent.click(within(dlg).getByRole('button', { name: 'Save receipt' }));
    expect(within(dlg).getByText(/A quantity went down/)).toBeInTheDocument();
    await userEvent.type(
      within(dlg).getByLabelText(/Reason for lowering/),
      'One seal was damaged on arrival',
    );
    await userEvent.click(within(dlg).getByRole('button', { name: 'Save receipt' }));
    await waitFor(() =>
      expect(api.last('POST', '/purchase-orders/418/receipts')?.body).toEqual({
        receivedOn: todayIST(),
        lines: [
          { lineId: 8801, receivedQtyMilli: 2000 },
          { lineId: 8802, receivedQtyMilli: 0 },
        ],
        reason: 'One seal was damaged on arrival',
        version: 6,
      }),
    );
    expect(await screen.findByText(/Receipt saved/)).toBeInTheDocument();
  });

  it('needs a photo for a service order receipt (BR-21-29)', async () => {
    show({ orderType: 'SERVICE' });
    await userEvent.click(await screen.findByRole('button', { name: 'Record receipt' }));
    const dlg = await screen.findByRole('dialog', { name: 'Record receipt' });
    await userEvent.click(within(dlg).getByRole('button', { name: 'All of Labour: seal replacement' }));
    await userEvent.click(within(dlg).getByRole('button', { name: 'Save receipt' }));
    expect(within(dlg).getByText('Add a photo or file as proof.')).toBeInTheDocument();
  });

  it('shows the contract, the creator and receipt file links', async () => {
    show({
      contract: { id: 77, title: 'Pump AMC 2026' },
      createdBy: { id: 5, name: 'Priya Desai' },
      receiptFiles: [
        { id: 9300, name: 'delivery.jpg', contentType: 'image/jpeg', url: 'https://files.test/d.jpg' },
      ],
    });
    expect(await screen.findByRole('link', { name: 'Pump AMC 2026' })).toHaveAttribute(
      'href',
      '/admin/vendors?tab=contracts&open=77',
    );
    expect(screen.getByText('Priya Desai')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'delivery.jpg' })).toHaveAttribute(
      'href',
      'https://files.test/d.jpg',
    );
  });

  it('says "Preparing PDF" until the PDF is ready, and checks again on request', async () => {
    const api = show({ pdfReady: false });
    expect(await screen.findByRole('button', { name: 'Preparing PDF' })).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Download PDF' })).toBeNull();
    mockApi({ 'GET /purchase-orders/418': ok(poDetailRaw({ pdfReady: true })) });
    await userEvent.click(screen.getByRole('button', { name: 'Check again' }));
    expect(await screen.findByRole('button', { name: 'Download PDF' })).toBeEnabled();
    expect(api.calls.some(c => c.path.endsWith('/pdf-url'))).toBe(false);
  });

  it('issues an approved order and downloads the PDF after PDF_NOT_READY', async () => {
    pdfRetry.ms = 5;
    const api = show(
      { status: 'APPROVED', receivedValuePaise: 0, issuedAt: null },
      {
        'POST /purchase-orders/418/issue': ok({ id: 418, status: 'ISSUED', version: 7 }),
        'GET /purchase-orders/418/pdf-url': [
          err(409, 'PDF_NOT_READY'),
          ok({ url: 'https://files.test/po.pdf', expiresAt: null }),
        ],
      },
    );
    await userEvent.click(await screen.findByRole('button', { name: 'Issue' }));
    await waitFor(() => expect(api.last('POST', '/purchase-orders/418/issue')?.body).toEqual({ version: 6 }));
    await userEvent.click(screen.getByRole('button', { name: 'Download PDF' }));
    expect(await screen.findByRole('link', { name: 'Open the PDF' })).toHaveAttribute(
      'href',
      'https://files.test/po.pdf',
    );
    pdfRetry.ms = 3000;
  });

  it('cancels with a reason of at least 10 characters; a stale version shows Reload', async () => {
    const api = show(
      { status: 'ISSUED', receivedValuePaise: 0 },
      { 'POST /purchase-orders/418/cancel': err(409, 'STALE_VERSION') },
    );
    await userEvent.click(await screen.findByRole('button', { name: 'Cancel order' }));
    const dlg = await screen.findByRole('dialog', { name: 'Cancel purchase order' });
    await userEvent.type(within(dlg).getByLabelText(/Reason/), 'Too short');
    await userEvent.click(within(dlg).getByRole('button', { name: 'Cancel order' }));
    expect(api.last('POST', '/purchase-orders/418/cancel')).toBeUndefined();
    await userEvent.type(within(dlg).getByLabelText(/Reason/), ' indeed, vendor closed');
    await userEvent.click(within(dlg).getByRole('button', { name: 'Cancel order' }));
    expect(await screen.findByText(/Someone else changed this just now/)).toBeInTheDocument();
    expect(api.last('POST', '/purchase-orders/418/cancel')?.body).toEqual({
      reason: 'Too short indeed, vendor closed',
      version: 6,
    });
  });

  it('withdraws a pending order with a reason', async () => {
    const api = show(
      {
        status: 'PENDING_APPROVAL',
        poNumber: null,
        approval: { requestId: 3301, status: 'PENDING', currentStep: 'Treasurer' },
      },
      { 'POST /purchase-orders/418/withdraw': ok({ id: 418, status: 'DRAFT', version: 7 }) },
    );
    expect(await screen.findByText('Waiting with: Treasurer')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Withdraw' }));
    const dlg = await screen.findByRole('dialog', { name: 'Withdraw from approval' });
    await userEvent.type(within(dlg).getByLabelText(/Reason/), 'Wrong vendor');
    await userEvent.click(within(dlg).getByRole('button', { name: 'Withdraw' }));
    await waitFor(() =>
      expect(api.last('POST', '/purchase-orders/418/withdraw')?.body).toEqual({
        reason: 'Wrong vendor',
        version: 6,
      }),
    );
  });

  it('deletes a draft and goes back to the list', async () => {
    const api = show(
      { status: 'DRAFT', poNumber: null, approval: null, approvalRequestId: null },
      { 'DELETE /purchase-orders/418': ok(null) },
    );
    expect(await screen.findByRole('link', { name: 'Edit' })).toHaveAttribute(
      'href',
      '/admin/vendors/purchase-orders/418/edit',
    );
    expect(screen.queryByRole('button', { name: 'Download PDF' })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Delete' }));
    const dlg = await screen.findByRole('dialog', { name: 'Delete this draft?' });
    await userEvent.click(within(dlg).getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/admin/vendors?tab=purchase-orders'));
    expect(api.last('DELETE', '/purchase-orders/418')?.body).toEqual({ version: 6 });
  });

  it('shows view-only members no actions and a 404 as not found', async () => {
    show(
      {},
      {},
      VENDORS_ACCOUNTANT.filter(k => k !== 'vendors.purchase_orders.create'),
    );
    await screen.findByRole('table', { name: 'Order lines' });
    expect(screen.queryByRole('button', { name: 'Record receipt' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Close' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Record a bill' })).toBeNull();
  });

  it('shows not found for a missing order', async () => {
    signInAs(VENDORS_ADMIN, VENDORS_PREMIUM);
    mockApi({ 'GET /purchase-orders/999': err(404, 'PURCHASE_ORDER_NOT_FOUND') });
    wrap(<PoDetailScreen poId={999} />);
    expect(await screen.findByText('Purchase order not found')).toBeInTheDocument();
  });
});
