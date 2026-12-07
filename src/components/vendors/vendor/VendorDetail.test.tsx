import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '@/components/ui/Toast';
import { setMe } from '@/lib/auth';
import { err, mockApi, navigationMock, ok, resetAll, router, sampleMe } from '@/test/helpers';
import { signInAs } from '@/test/residentsHelpers';
import {
  VENDORS_ADMIN,
  VENDORS_PREMIUM,
  billRaw,
  contractRaw,
  pageOf,
  poRaw,
  vendorDetailRaw,
  workOrderRaw,
} from '@/test/vendorsFixtures';
import { REVEAL_MS, bankFormErrors } from './BankPanel';
import { nextStatuses } from './VendorDialogs';
import { VendorDetailScreen } from './VendorDetailScreen';

vi.mock('next/navigation', () => navigationMock());
// Long user-event flows; the default 5 s is too short when the whole suite runs in parallel.
vi.setConfig({ testTimeout: 30000 });
beforeEach(() => resetAll());
afterEach(() => vi.useRealTimers());

type Routes = Parameters<typeof mockApi>[0];
function show(extra: Routes = {}, perms = VENDORS_ADMIN, features = VENDORS_PREMIUM, userId = 101) {
  signInAs(perms, features);
  setMe(sampleMe({ permissions: perms, features }, { id: userId }));
  const api = mockApi({ 'GET /vendors/31': ok(vendorDetailRaw()), ...extra });
  render(
    <ToastProvider>
      <VendorDetailScreen vendorId={31} />
    </ToastProvider>,
  );
  return api;
}
const tab = async (name: string) => {
  await userEvent.click(await screen.findByRole('tab', { name }));
  return screen.getByRole('tabpanel');
};

describe('Vendor detail (S3)', () => {
  it('shows the header, tabs and overview figures', async () => {
    show();
    expect(
      await screen.findByRole('heading', { name: 'Shree Ganesh Lift Services Pvt Ltd' }),
    ).toBeInTheDocument();
    expect(screen.getByText('VEN-0001 · SG Lifts')).toBeInTheDocument();
    expect(screen.getByLabelText('Rating 4.5 (6)')).toBeInTheDocument();
    expect(screen.getByText('Work app on')).toBeInTheDocument();
    expect(screen.getAllByRole('tab').map(t => t.textContent)).toEqual([
      'Overview',
      'Bank',
      'Contracts',
      'Purchase orders',
      'Bills',
      'Work orders',
      'Documents',
      'Activity',
    ]);
    const kpis = screen.getByRole('group', { name: 'Vendor figures' });
    expect(within(kpis).getByText('Outstanding').previousSibling).toHaveTextContent('₹16,640');
    expect(within(kpis).getByText('Assets supplied').previousSibling).toHaveTextContent('3');
    expect(screen.getByText('Maharashtra (27)')).toBeInTheDocument();
    expect(screen.getByText('Lift, Electrical')).toBeInTheDocument();
    for (const name of ['Edit', 'Change status', 'Revoke work app'])
      expect(screen.getByRole('button', { name })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Delete' })).not.toBeInTheDocument();
  });

  it('shows "Vendor not found" on a 404', async () => {
    show({ 'GET /vendors/31': err(404, 'VENDOR_NOT_FOUND') });
    expect(await screen.findByRole('heading', { name: 'Vendor not found' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Back to vendors' }));
    expect(router.push).toHaveBeenCalledWith('/admin/vendors');
  });

  it('hides actions and plan-only tabs for a viewer on a plan without bank and procurement', async () => {
    show({}, ['vendors.vendors.view'], ['procurement.vendor_master']);
    await screen.findByRole('heading', { name: 'Shree Ganesh Lift Services Pvt Ltd' });
    expect(screen.getAllByRole('tab').map(t => t.textContent)).toEqual(['Overview', 'Documents', 'Activity']);
    expect(screen.queryByRole('button', { name: 'Edit' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Change status' })).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/^Rating/)).not.toBeInTheDocument();
  });

  it('lists the vendor contracts, purchase orders, bills and work orders', async () => {
    const api = show({
      'GET /vendor-contracts': ok([contractRaw()], 'OK', pageOf(1)),
      'GET /purchase-orders': ok([poRaw()], 'OK', pageOf(1)),
      'GET /vendor-bills': ok([billRaw()], 'OK', pageOf(1)),
      'GET /work-orders': ok([workOrderRaw()], 'OK', pageOf(1)),
    });
    let panel = await tab('Contracts');
    expect(await within(panel).findByRole('link', { name: 'Lift AMC 2026-27' })).toHaveAttribute(
      'href',
      '/admin/vendors?tab=contracts&open=9',
    );
    panel = await tab('Purchase orders');
    expect(await within(panel).findByRole('link', { name: 'PO/2026-27/000042' })).toHaveAttribute(
      'href',
      '/admin/vendors/purchase-orders/418',
    );
    panel = await tab('Bills');
    await within(panel).findByRole('table', { name: 'Bills of this vendor' });
    panel = await tab('Work orders');
    await within(panel).findByRole('table', { name: 'Work orders of this vendor' });
    const urls = api.fn.mock.calls.map(c => new URL(String(c[0])));
    expect(urls.find(u => u.pathname.endsWith('/vendor-contracts'))!.searchParams.get('vendorId')).toBe('31');
    expect(urls.find(u => u.pathname.endsWith('/purchase-orders'))!.searchParams.get('vendorId')).toBe('31');
    expect(urls.find(u => u.pathname.endsWith('/vendor-bills'))!.searchParams.get('vendorId')).toBe('31');
    expect(urls.find(u => u.pathname.endsWith('/work-orders'))!.searchParams.get('assigneeVendorId')).toBe(
      '31',
    );
  });

  it('starts a new contract for this vendor', async () => {
    show({ 'GET /vendor-contracts': ok([], 'OK', pageOf(0)) });
    const panel = await tab('Contracts');
    await userEvent.click(within(panel).getByRole('button', { name: 'New contract' }));
    const dlg = await screen.findByRole('dialog', { name: 'New contract' });
    expect(dlg).toHaveTextContent('Shree Ganesh Lift Services Pvt Ltd (VEN-0001)');
  });

  it('lists KYC documents and opens one', async () => {
    const open = vi.spyOn(window, 'open').mockImplementation(() => null);
    show({ 'GET /files/9101/download-url': ok({ url: 'https://files.test/gst.pdf' }) });
    const panel = await tab('Documents');
    const table = within(panel).getByRole('table', { name: 'KYC documents' });
    expect(table).toHaveTextContent('GST certificate');
    expect(table).toHaveTextContent('gst.pdf');
    expect(table).toHaveTextContent('Insurance');
    expect(table).toHaveTextContent('31 Mar 2027');
    await userEvent.click(within(panel).getByRole('button', { name: 'Open GST certificate' }));
    await waitFor(() =>
      expect(open).toHaveBeenCalledWith('https://files.test/gst.pdf', '_blank', 'noopener'),
    );
  });

  it('shows the activity of the record', async () => {
    show();
    const panel = await tab('Activity');
    const list = within(panel).getByRole('list', { name: 'Vendor activity' });
    const items = within(list)
      .getAllByRole('listitem')
      .map(li => li.textContent);
    expect(items[0]).toMatch(/Bank change requested by Anil Rao/);
    expect(items.at(-1)).toMatch(/Added as VEN-0001/);
  });
});

describe('Work app chip', () => {
  it('says the invitation is pending until the vendor signs in', async () => {
    show({
      'GET /vendors/31': ok(vendorDetailRaw({ portalStatus: 'ENABLED', portalMembership: 'INVITED' })),
    });
    expect(await screen.findByText('Invitation pending', { selector: 'span' })).toBeInTheDocument();
    expect(screen.queryByText('Work app on')).toBeNull();
  });
});

describe('Bank tab (BR-21-6 … 9)', () => {
  it('shows the verified and pending cards with the shared-account warning', async () => {
    show();
    const panel = await tab('Bank');
    const verified = within(panel).getByRole('article', { name: 'Verified bank details' });
    expect(verified).toHaveTextContent('XXXXXX4821');
    expect(verified).toHaveTextContent('HDFC0001234');
    expect(verified).toHaveTextContent('Meera Joshi');
    const pending = within(panel).getByRole('article', { name: 'Pending bank details' });
    expect(pending).toHaveTextContent('XXXXXX9930');
    expect(pending).toHaveTextContent('Anil Rao');
    expect(pending).toHaveTextContent('Another vendor (VEN-0007) has the same bank account');
    expect(within(pending).getByRole('button', { name: 'Verify' })).toBeInTheDocument();
  });

  it('hides Verify and Reject from the maker (MAKER_CHECKER)', async () => {
    show({}, VENDORS_ADMIN, VENDORS_PREMIUM, 12);
    const panel = await tab('Bank');
    expect(within(panel).queryByRole('button', { name: 'Verify' })).not.toBeInTheDocument();
    expect(within(panel).getByText(/someone else must verify it/)).toBeInTheDocument();
  });

  it('tells the maker without `finance.bank.view` that someone else must verify', async () => {
    show(
      {},
      VENDORS_ADMIN.filter(k => k !== 'finance.bank.view'),
      VENDORS_PREMIUM,
      12,
    );
    const panel = await tab('Bank');
    const pending = within(panel).getByRole('article', { name: 'Pending bank details' });
    expect(pending).toHaveTextContent('You made this change, so someone else must verify it.');
    expect(pending).toHaveTextContent(
      'Payments to this vendor stay blocked until these details are verified',
    );
  });

  it('says payments are blocked for a vendor without bank details (BE refuses VENDOR_BANK_NOT_VERIFIED)', async () => {
    show({
      'GET /vendors/31': ok(
        vendorDetailRaw({
          bankStatus: 'NONE',
          bankMasked: null,
          bankIfsc: null,
          bankAccountHolder: null,
          bankVerifiedBy: null,
          bankVerifiedAt: null,
          pendingBank: null,
        }),
      ),
    });
    const panel = await tab('Bank');
    expect(panel).toHaveTextContent('No bank details yet.');
    expect(panel).toHaveTextContent(
      'Payments to this vendor stay blocked until details are added and verified',
    );
  });

  it('hides Verify and Show full number without `finance.bank.view`', async () => {
    show(
      {},
      VENDORS_ADMIN.filter(k => k !== 'finance.bank.view'),
    );
    const panel = await tab('Bank');
    expect(within(panel).queryByRole('button', { name: 'Verify' })).not.toBeInTheDocument();
    expect(within(panel).queryByRole('button', { name: 'Show full number' })).not.toBeInTheDocument();
  });

  it('approves with the version and an idempotency key', async () => {
    const api = show({
      'POST /vendors/31/bank-details/verify': ok({ id: 31, bankStatus: 'VERIFIED', version: 6 }),
    });
    const panel = await tab('Bank');
    await userEvent.click(within(panel).getByRole('button', { name: 'Verify' }));
    const dlg = await screen.findByRole('dialog', { name: 'Verify bank details' });
    await userEvent.click(within(dlg).getByRole('button', { name: 'Verify' }));
    await waitFor(() => expect(api.last('POST', '/vendors/31/bank-details/verify')).toBeDefined());
    expect(api.last('POST', '/vendors/31/bank-details/verify')!.body).toEqual({
      decision: 'APPROVE',
      version: 5,
    });
    const init = api.fn.mock.calls.find(c => String(c[0]).endsWith('/verify'))![1]!;
    expect(new Headers(init.headers).get('Idempotency-Key')).toBeTruthy();
    expect(await screen.findByText('Bank details verified.')).toBeInTheDocument();
  });

  it('needs a reason of 10 characters to reject, and shows MAKER_CHECKER_VIOLATION', async () => {
    const api = show({
      'POST /vendors/31/bank-details/verify': err(409, 'MAKER_CHECKER_VIOLATION'),
    });
    const panel = await tab('Bank');
    await userEvent.click(within(panel).getByRole('button', { name: 'Reject' }));
    const dlg = await screen.findByRole('dialog', { name: 'Reject bank change' });
    await userEvent.type(within(dlg).getByLabelText(/^Reason/), 'short');
    await userEvent.click(within(dlg).getByRole('button', { name: 'Reject' }));
    expect(within(dlg).getByText('Enter 10 to 500 characters.')).toBeInTheDocument();
    expect(api.last('POST', '/vendors/31/bank-details/verify')).toBeUndefined();
    await userEvent.type(within(dlg).getByLabelText(/^Reason/), ' letter looks forged');
    await userEvent.click(within(dlg).getByRole('button', { name: 'Reject' }));
    expect(
      await within(dlg).findByText('Someone other than the person who made the change must decide.'),
    ).toBeInTheDocument();
    expect(api.last('POST', '/vendors/31/bank-details/verify')!.body).toEqual({
      decision: 'REJECT',
      reason: 'short letter looks forged',
      version: 5,
    });
  });

  it('reveals the full number after step-up and hides it again', async () => {
    const stepUp = vi.fn(async () => true);
    const { configureApiClient } = await import('@/lib/apiClient');
    configureApiClient({ stepUp });
    show({
      'POST /vendors/31/bank-details/reveal': [
        err(401, 'REAUTH_REQUIRED'),
        ok({ accountNumber: '50100234564821', ifsc: 'HDFC0001234', accountHolder: 'SG Lifts' }),
      ],
    });
    const panel = await tab('Bank');
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await userEvent.click(within(panel).getByRole('button', { name: 'Show full number' }));
    await waitFor(() => expect(within(panel).getByTestId('bank-number')).toHaveTextContent('50100234564821'));
    expect(stepUp).toHaveBeenCalledTimes(1);
    act(() => {
      vi.advanceTimersByTime(REVEAL_MS + 10);
    });
    expect(within(panel).getByTestId('bank-number')).toHaveTextContent('XXXXXX4821');
  });

  it('sends new bank details for verification and shows the shared-account warning', async () => {
    const api = show({
      'PUT /vendors/31/bank-details': ok({
        id: 31,
        bankStatus: 'PENDING_VERIFICATION',
        pendingBank: { masked: 'XXXXXX9930', ifsc: 'ICIC0000456', holder: 'SG Lifts' },
        warnings: [{ code: 'BANK_ACCOUNT_SHARED', vendorCode: 'VEN-0007' }],
        version: 6,
      }),
    });
    const panel = await tab('Bank');
    await userEvent.click(within(panel).getByRole('button', { name: 'Change bank details' }));
    const dlg = await screen.findByRole('dialog', { name: /^Bank details of/ });
    await userEvent.type(within(dlg).getByLabelText(/^IFSC/), 'icic0000456');
    await userEvent.type(within(dlg).getByLabelText(/^Account number( \*)?$/), '123456789930');
    await userEvent.type(within(dlg).getByLabelText(/^Account number again/), '123456789931');
    await userEvent.click(within(dlg).getByRole('button', { name: 'Send for verification' }));
    expect(within(dlg).getByText('The two account numbers do not match.')).toBeInTheDocument();
    await userEvent.clear(within(dlg).getByLabelText(/^Account number again/));
    await userEvent.type(within(dlg).getByLabelText(/^Account number again/), '123456789930');
    await userEvent.click(within(dlg).getByRole('button', { name: 'Send for verification' }));
    await waitFor(() => expect(api.last('PUT', '/vendors/31/bank-details')).toBeDefined());
    expect(api.last('PUT', '/vendors/31/bank-details')!.body).toEqual({
      accountHolder: 'Shree Ganesh Lift Services Pvt Ltd',
      ifsc: 'ICIC0000456',
      accountNumber: '123456789930',
      confirmAccountNumber: '123456789930',
      version: 5,
    });
    expect(await screen.findByText('Bank details sent for verification.')).toBeInTheDocument();
    expect(
      screen.getAllByText(/Another vendor \(VEN-0007\) has the same bank account/).length,
    ).toBeGreaterThan(1);
  });

  it('checks the bank form (BR-21-6)', () => {
    expect(
      bankFormErrors({
        accountHolder: 'A',
        ifsc: 'HDFC1234567',
        accountNumber: '12',
        confirmAccountNumber: '',
      }),
    ).toEqual({
      accountHolder: expect.any(String),
      ifsc: expect.any(String),
      accountNumber: 'Enter 9 to 18 digits.',
    });
    expect(
      bankFormErrors({
        accountHolder: 'SG Lifts',
        ifsc: 'hdfc0001234',
        accountNumber: '50100234564821',
        confirmAccountNumber: '50100234564821',
      }),
    ).toEqual({});
  });
});

describe('Status, portal and delete (6.1, 8.1.4, 8.1.5, 8.1.9)', () => {
  it('lists the 6.1 moves, blacklisting only with the plan key', () => {
    expect(nextStatuses('ACTIVE', true)).toEqual(['SUSPENDED', 'BLACKLISTED', 'INACTIVE']);
    expect(nextStatuses('ACTIVE', false)).toEqual(['SUSPENDED', 'INACTIVE']);
    expect(nextStatuses('BLACKLISTED', true)).toEqual(['ACTIVE', 'INACTIVE']);
    expect(nextStatuses('INACTIVE', true)).toEqual(['ACTIVE']);
  });

  it('blacklists with a reason and date and lists the open items', async () => {
    const api = show({
      'POST /vendors/31/status': ok({
        id: 31,
        status: 'BLACKLISTED',
        version: 6,
        openItems: {
          purchaseOrders: [{ id: 418, poNumber: 'PO/2026-27/000042', status: 'ISSUED' }],
          workOrders: [],
          contracts: [{ id: 9, title: 'Lift AMC 2026-27', status: 'ACTIVE' }],
        },
      }),
    });
    await userEvent.click(await screen.findByRole('button', { name: 'Change status' }));
    const dlg = await screen.findByRole('dialog', { name: /^Change status of/ });
    await userEvent.selectOptions(within(dlg).getByLabelText(/^New status/), 'BLACKLISTED');
    await userEvent.type(within(dlg).getByLabelText(/^Blacklisted until/), '2030-01-01');
    await userEvent.type(within(dlg).getByLabelText(/^Reason/), 'Fake invoices found in audit');
    await userEvent.click(within(dlg).getByRole('button', { name: 'Blacklist' }));
    await waitFor(() => expect(api.last('POST', '/vendors/31/status')).toBeDefined());
    expect(api.last('POST', '/vendors/31/status')!.body).toEqual({
      status: 'BLACKLISTED',
      reason: 'Fake invoices found in audit',
      blacklistedUntil: '2030-01-01',
      version: 5,
    });
    const result = await screen.findByRole('dialog', { name: /is now blacklisted/ });
    expect(within(result).getByText('PO/2026-27/000042')).toBeInTheDocument();
    expect(within(result).getByText('Lift AMC 2026-27')).toBeInTheDocument();
    await userEvent.click(within(result).getByRole('button', { name: 'Done' }));
    await waitFor(() => expect(api.calls.filter(c => c.path === '/vendors/31').length).toBe(2));
  });

  it('offers no Blacklist without `procurement.blacklisting` and shows a stale banner', async () => {
    show(
      { 'POST /vendors/31/status': err(409, 'STALE_VERSION') },
      VENDORS_ADMIN,
      VENDORS_PREMIUM.filter(k => k !== 'procurement.blacklisting'),
    );
    await userEvent.click(await screen.findByRole('button', { name: 'Change status' }));
    const dlg = await screen.findByRole('dialog', { name: /^Change status of/ });
    const select = within(dlg).getByLabelText(/^New status/);
    expect(within(select).queryByRole('option', { name: 'Blacklisted' })).not.toBeInTheDocument();
    await userEvent.type(within(dlg).getByLabelText(/^Reason/), 'Missed three visits');
    await userEvent.click(within(dlg).getByRole('button', { name: 'Suspend' }));
    expect(await screen.findByText(/Someone else changed this vendor/)).toBeInTheDocument();
  });

  it('revokes the work app login with a reason', async () => {
    const api = show({
      'POST /vendors/31/portal-revoke': ok({ vendorId: 31, portalStatus: 'REVOKED' }),
    });
    await userEvent.click(await screen.findByRole('button', { name: 'Revoke work app' }));
    const dlg = await screen.findByRole('dialog', { name: /^Revoke the work app login/ });
    await userEvent.type(within(dlg).getByRole('textbox'), 'Contract ended');
    await userEvent.click(within(dlg).getByRole('button', { name: 'Revoke' }));
    await waitFor(() =>
      expect(api.last('POST', '/vendors/31/portal-revoke')!.body).toEqual({
        reason: 'Contract ended',
        version: 5,
      }),
    );
  });

  it('invites an active vendor without a login, and shows ALREADY_MEMBER', async () => {
    const api = show({
      'GET /vendors/31': ok(vendorDetailRaw({ portalStatus: 'NONE', portalMembership: null })),
      'POST /vendors/31/portal-invite': err(409, 'ALREADY_MEMBER'),
    });
    await userEvent.click(await screen.findByRole('button', { name: 'Invite to work app' }));
    const dlg = await screen.findByRole('dialog', { name: 'Invite to the work app' });
    expect(dlg).toHaveTextContent('Prakash Kulkarni gets an invitation on 9820012345');
    await userEvent.click(within(dlg).getByRole('button', { name: 'Send invitation' }));
    expect(
      await within(dlg).findByText('This mobile number already has another role in the society.'),
    ).toBeInTheDocument();
    expect(api.last('POST', '/vendors/31/portal-invite')!.body).toEqual({ version: 5 });
  });

  it('deletes a vendor without a login, listing what blocks it', async () => {
    const api = show({
      'GET /vendors/31': ok(vendorDetailRaw({ portalStatus: 'REVOKED' })),
      'DELETE /vendors/31': [
        err(409, 'VENDOR_IN_USE', [
          { field: 'purchaseOrders', message: '1 open record(s) use this vendor', count: 1 },
          { field: 'staff', message: '1 open record(s) use this vendor', count: 1 },
        ]),
        { status: 204 },
      ],
    });
    await userEvent.click(await screen.findByRole('button', { name: 'Delete' }));
    const dlg = await screen.findByRole('dialog', { name: /^Delete Shree/ });
    await userEvent.click(within(dlg).getByRole('button', { name: 'Delete vendor' }));
    expect(await within(dlg).findByText('Open purchase orders: 1')).toBeInTheDocument();
    expect(within(dlg).getByText('Staff linked to the vendor: 1')).toBeInTheDocument();
    await userEvent.click(within(dlg).getByRole('button', { name: 'Delete vendor' }));
    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/admin/vendors'));
    expect(api.last('DELETE', '/vendors/31')!.body).toEqual({ version: 5 });
  });

  it('edits the vendor with a PATCH of changed fields', async () => {
    const api = show({
      'PATCH /vendors/31': ok({
        id: 31,
        vendorCode: 'VEN-0001',
        legalName: 'Shree Ganesh Lift Services Pvt Ltd',
        version: 6,
      }),
    });
    await userEvent.click(await screen.findByRole('button', { name: 'Edit' }));
    const dlg = await screen.findByRole('dialog', { name: /^Edit Shree/ });
    await userEvent.clear(within(dlg).getByLabelText(/^City/));
    await userEvent.type(within(dlg).getByLabelText(/^City/), 'Mumbai');
    await userEvent.click(within(dlg).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(api.last('PATCH', '/vendors/31')).toBeDefined());
    expect(api.last('PATCH', '/vendors/31')!.body).toEqual({ city: 'Mumbai', version: 5 });
  });
});
