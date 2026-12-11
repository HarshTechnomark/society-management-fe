import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '@/components/ui/Toast';
import { configureFileUploader } from '@/lib/fileUpload';
import { err, mockApi, navigationMock, ok, resetAll, search } from '@/test/helpers';
import { mandateRaw, payablesRaw } from '@/test/paymentsResidentFixtures';
import { unitRaw, unitsRaw } from '@/test/residentFixtures';
import { paymentDetailRaw, residentDuesRaw, routesWith, signInResident } from '@/test/residentPartBFixtures';
import { mapPayables } from '@/services/paymentsResidentMappers';
import { ActiveUnitStatement } from './ActiveUnitStatement';
import { AutoPayNewScreen } from './AutoPayNewScreen';
import { CheckoutScreen, checkoutSelection } from './CheckoutScreen';
import { PayHub, payLinks } from './PayHub';
import { PayOfflineScreen, draftKey } from './PayOfflineScreen';
import { ReceiptDetail } from './ReceiptDetail';

vi.mock('next/navigation', () => navigationMock());

type Routes = Parameters<typeof mockApi>[0];
const pay = (over: Record<string, unknown> = {}) =>
  payablesRaw({ unit: { id: 51, label: 'B-1204' }, ...over });
const wrap = (ui: React.ReactNode) => render(<ToastProvider>{ui}</ToastProvider>);
const setOnline = (on: boolean) =>
  Object.defineProperty(window.navigator, 'onLine', { configurable: true, get: () => on });
const queryOf = (api: ReturnType<typeof mockApi>, path: string) => {
  const call = api.fn.mock.calls.find(c => new URL(String(c[0])).pathname.endsWith(path));
  return call ? new URL(String(call[0])).searchParams : null;
};
const header = (api: ReturnType<typeof mockApi>, path: string, name: string, nth = 0) => {
  const calls = api.fn.mock.calls.filter(
    c =>
      new URL(String(c[0])).pathname.endsWith(path) && (c[1] as RequestInit | undefined)?.method === 'POST',
  );
  const h = (calls[nth]?.[1] as RequestInit | undefined)?.headers as Record<string, string> | undefined;
  return h?.[name];
};

beforeEach(() => {
  resetAll();
  configureFileUploader(null);
  setOnline(true);
});
afterEach(() => {
  setOnline(true);
  vi.unstubAllGlobals();
});

describe('Pay hub (spec 11.6)', () => {
  const routes = (features: Record<string, boolean> = {}, extra: Routes = {}): Routes => ({
    ...routesWith(features),
    'GET /me/dues': ok(residentDuesRaw()),
    'GET /me/payables': ok(pay({ autopayAvailable: false })),
    ...extra,
  });

  it('shows the pay list of the active flat and the links app-config allows', async () => {
    signInResident();
    const api = mockApi(routes({ autopay: true, waterUsage: false, deposits: false }));
    wrap(<PayHub />);
    await screen.findAllByTestId('pay-row');
    await waitFor(() => expect(queryOf(api, '/me/payables')?.get('unitId')).toBe('51'));
    const nav = await screen.findByRole('navigation', { name: 'More in Pay' });
    const labels = within(nav)
      .getAllByRole('link')
      .map(l => l.getAttribute('data-testid'));
    expect(labels).toEqual([
      'pay-link-invoices',
      'pay-link-receipts',
      'pay-link-statement',
      'pay-link-advance',
      'pay-link-autopay',
      'pay-link-collections',
      'pay-link-offline',
      'pay-link-query',
    ]);
    expect(within(nav).getByRole('link', { name: /Pay offline/ })).toHaveAttribute(
      'href',
      '/resident/pay/offline',
    );
  });

  it('disables Pay with "Needs internet" while offline (BR-25-13)', async () => {
    signInResident();
    setOnline(false);
    mockApi(routes());
    wrap(<PayHub />);
    await screen.findAllByTestId('pay-row');
    expect(screen.getByRole('button', { name: /^Pay ₹/ })).toBeDisabled();
    expect(screen.getAllByText('Needs internet').length).toBeGreaterThan(0);
  });

  it('payLinks: nothing without a config; water only with a meter', () => {
    expect(payLinks(null)).toEqual([]);
    expect(payLinks({ waterUsage: true }, false).map(l => l.key)).toEqual([]);
    expect(payLinks({ waterUsage: true }, true).map(l => l.key)).toEqual(['water']);
  });

  it('the statement page tells a tenant it is for owners, without asking the API', async () => {
    signInResident();
    const api = mockApi({
      ...routes(),
      'GET /me/units': ok(unitsRaw([unitRaw({ unitId: 77, label: 'A-0301', relation: 'TENANT' })])),
    });
    wrap(<ActiveUnitStatement unitId={null} />);
    expect(await screen.findByText('Only the owner of a flat can see its statement.')).toBeInTheDocument();
    expect(api.calls.some(c => c.path.includes('/statement'))).toBe(false);
  });

  it('payLinks: the statement is for owners only (a tenant gets no Statement link)', () => {
    expect(payLinks({ statement: true }, true, 'TENANT')).toEqual([]);
    expect(payLinks({ statement: true }, true, 'FAMILY')).toEqual([]);
    expect(payLinks({ statement: true }, true, 'OWNER').map(l => l.key)).toEqual(['statement']);
    expect(payLinks({ statement: true }, true, 'CO_OWNER').map(l => l.key)).toEqual(['statement']);
  });
});

describe('Checkout (spec 11.6)', () => {
  it('checkoutSelection: all open undisputed bills, or the one asked for', () => {
    const p = mapPayables(pay());
    expect(checkoutSelection(p, 0, 0)).toMatchObject({ totalPaise: 800900 });
    expect(checkoutSelection(p, 87, 0).items).toEqual([{ type: 'INVOICE', id: 87, amountPaise: 120000 }]);
    expect(checkoutSelection(p, 0, 2201).items).toEqual([
      { type: 'COLLECTION_REQUEST', id: 2201, amountPaise: 110000 },
    ]);
    const disputed = mapPayables(pay({ items: [{ ...pay().items[1], isDisputed: true }] }));
    expect(checkoutSelection(disputed, 0, 0).items).toEqual([]);
  });

  it('shows the order summary and opens the module 12 checkout, which creates the order', async () => {
    signInResident();
    search.current = new URLSearchParams('invoiceId=123');
    const api = mockApi({
      ...routesWith(),
      'GET /me/payables': ok(pay()),
      'POST /me/payables/payment-orders': err(409, 'PAYABLE_CHANGED'),
    });
    wrap(<CheckoutScreen />);
    expect(await screen.findByTestId('checkout-total')).toHaveTextContent('₹6,809');
    await userEvent.click(screen.getByRole('button', { name: 'Pay ₹6,809' }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Pay ₹6,809' }));
    await waitFor(() => expect(api.last('POST', '/me/payables/payment-orders')).toBeDefined());
    expect(api.last('POST', '/me/payables/payment-orders')?.body).toMatchObject({
      unitId: 51,
      items: [{ type: 'INVOICE', id: 123, amountPaise: 680900 }],
    });
    expect(await screen.findByText(/Your dues changed while you were paying/)).toBeInTheDocument();
  });

  it('says there is nothing to pay, and blocks paying offline', async () => {
    signInResident();
    setOnline(false);
    mockApi({ ...routesWith(), 'GET /me/payables': ok(pay()) });
    wrap(<CheckoutScreen />);
    expect(await screen.findByRole('button', { name: 'Pay ₹8,009' })).toBeDisabled();
    expect(screen.getByText('Needs internet')).toBeInTheDocument();
  });
});

describe('Receipt detail', () => {
  it('shows what the payment paid and downloads the receipt', async () => {
    signInResident();
    const open = vi.fn();
    vi.stubGlobal('open', open);
    mockApi({
      ...routesWith(),
      'GET /me/payments/7781': ok(paymentDetailRaw()),
      'GET /me/payments/7781/receipt-url': ok({ url: 'https://files/r.pdf', expiresAt: null }),
    });
    wrap(<ReceiptDetail paymentId={7781} />);
    expect(await screen.findByTestId('receipt-amount')).toHaveTextContent('₹8,009');
    expect(screen.getByRole('link', { name: 'Bill INV/2026-27/000123' })).toHaveAttribute(
      'href',
      '/resident/pay/invoices/123',
    );
    expect(screen.getByText('Received')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Download receipt' }));
    await waitFor(() => expect(open).toHaveBeenCalledWith('https://files/r.pdf', '_blank', 'noopener'));
  });

  it('shares the receipt with the Web Share API', async () => {
    signInResident();
    const share = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(window.navigator, 'share', { configurable: true, value: share });
    mockApi({
      ...routesWith(),
      'GET /me/payments/7781': ok(paymentDetailRaw()),
      'GET /me/payments/7781/receipt-url': ok({ url: 'https://files/r.pdf', expiresAt: null }),
    });
    wrap(<ReceiptDetail paymentId={7781} />);
    await userEvent.click(await screen.findByRole('button', { name: 'Share receipt' }));
    await waitFor(() => expect(share).toHaveBeenCalled());
    expect(share.mock.calls[0][0]).toMatchObject({ url: 'https://files/r.pdf' });
    expect(share.mock.calls[0][0].text).toContain('RCT/2026-27/000046');
    Object.defineProperty(window.navigator, 'share', { configurable: true, value: undefined });
  });

  it('a payment I may not see is "no longer available"', async () => {
    signInResident();
    mockApi({ ...routesWith(), 'GET /me/payments/9': err(404, 'PAYMENT_NOT_FOUND') });
    wrap(<ReceiptDetail paymentId={9} />);
    expect(await screen.findByText('This item is no longer available.')).toBeInTheDocument();
  });
});

describe('AutoPay set up', () => {
  it('is not offered when features.autopay is off', async () => {
    signInResident();
    mockApi(routesWith({ autopay: false }));
    wrap(<AutoPayNewScreen />);
    expect(await screen.findByText('AutoPay is not available')).toBeInTheDocument();
  });

  it('leaves out flats with a live mandate and shows the bank approval after authorising', async () => {
    signInResident();
    const api = mockApi({
      ...routesWith({ autopay: true }),
      'GET /me/dues': ok(residentDuesRaw()),
      'GET /me/autopay-mandates': ok([mandateRaw({ unitId: 51, status: 'ACTIVE' })]),
      'POST /me/autopay-mandates': ok({
        mandateId: 5,
        status: 'PENDING_AUTH',
        upiIntentUrl: null,
        qrPayload: null,
        redirectUrl: null,
        expiresAt: '2026-12-13T00:00:00.000Z',
      }),
    });
    wrap(<AutoPayNewScreen />);
    const cap = await screen.findByLabelText('Cap per payment (₹)');
    expect(screen.queryByLabelText('Flat')).toBeNull(); // only A-0301 is free
    await userEvent.type(cap, '9000');
    await userEvent.click(screen.getByRole('button', { name: 'Authorise AutoPay' }));
    expect(await screen.findByText('Approve in your bank app')).toBeInTheDocument();
    expect(api.last('POST', '/me/autopay-mandates')?.body).toMatchObject({
      unitId: 77,
      maxAmountPaise: 900000,
    });
  });
});

describe('Pay offline', () => {
  it('shows the bank details, checks the form, sends with one key per intent and clears the draft', async () => {
    signInResident();
    configureFileUploader({ upload: async () => ({ fileId: 55 }) });
    const api = mockApi({
      ...routesWith(),
      'GET /me/payables': ok(pay()),
      'POST /me/payments/declared': [err(500, 'INTERNAL_ERROR'), ok({ id: 1 })],
    });
    wrap(<PayOfflineScreen />);
    expect(await screen.findByTestId('bank-details')).toHaveTextContent('HDFC0001234');
    await userEvent.click(screen.getByRole('button', { name: 'Send for approval' }));
    expect(screen.getByText('Enter the amount you transferred.')).toBeInTheDocument();
    expect(screen.getByText('Add a screenshot or photo of the transfer.')).toBeInTheDocument();

    await userEvent.type(screen.getByLabelText('Amount (₹)'), '8009');
    await userEvent.type(screen.getByLabelText('UTR or reference number'), 'UTR123');
    await userEvent.upload(
      screen.getByLabelText('Proof of transfer'),
      new File(['x'], 'proof.png', { type: 'image/png' }),
    );
    expect(JSON.parse(localStorage.getItem(draftKey(51)) ?? '{}')).toMatchObject({
      amount: '8009',
      reference: 'UTR123',
    });

    await userEvent.click(screen.getByRole('button', { name: 'Send for approval' }));
    await screen.findByText('Something went wrong. Try again.');
    await userEvent.click(screen.getByRole('button', { name: 'Send for approval' }));
    expect(await screen.findAllByText(/The committee will check your transfer/)).not.toHaveLength(0);
    expect(api.last('POST', '/me/payments/declared')?.body).toMatchObject({
      unitId: 51,
      method: 'NEFT',
      amountPaise: 800900,
      referenceNo: 'UTR123',
      fileIds: [55],
    });
    const k1 = header(api, '/me/payments/declared', 'Idempotency-Key', 0);
    expect(k1).toBeTruthy();
    expect(header(api, '/me/payments/declared', 'Idempotency-Key', 1)).toBe(k1);
    expect(localStorage.getItem(draftKey(51))).toBeNull();
  });
});
