import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '@/components/ui/Toast';
import { addDaysIST, todayIST } from '@/lib/indiaDate';
import { mapContractDetail } from '@/services/vendorsMappers';
import { err, mockApi, navigationMock, ok, resetAll, search } from '@/test/helpers';
import { signInAs } from '@/test/residentsHelpers';
import {
  VENDORS_ADMIN,
  VENDORS_PREMIUM,
  assetRaw,
  contractDetailRaw,
  contractRaw,
  pageOf,
  vendorOptionRaw,
} from '@/test/vendorsFixtures';
import { expiryText } from './ContractDrawer';
import { ContractsTab, contractListQuery, nextMonths } from './ContractsTab';
import {
  contractBody,
  contractFormErrors,
  contractFormOf,
  contractPatch,
  emptyContractForm,
  parseReminderDays,
  renewBody,
  renewalDefaults,
  renewalTitle,
  toPaise,
  type ContractForm,
} from './contractForm';

vi.mock('next/navigation', () => navigationMock());
// Long user-event flows; the default 5 s is too short when the whole suite runs in parallel.
vi.setConfig({ testTimeout: 30000 });
beforeEach(() => resetAll());

type Routes = Parameters<typeof mockApi>[0];
const soon = addDaysIST(todayIST(), 40);
const draft = contractRaw({
  id: 12,
  title: 'Pest control 2027',
  contractType: 'SERVICE',
  status: 'DRAFT',
  vendor: { id: 33, vendorCode: 'VEN-0003', legalName: 'Clean Pest' },
  daysToExpiry: null,
  coveredAssetCount: 0,
});
function show(extra: Routes = {}, perms = VENDORS_ADMIN, features = VENDORS_PREMIUM) {
  signInAs(perms, features);
  const api = mockApi({
    'GET /vendor-contracts': ok([contractRaw({ endDate: soon, daysToExpiry: 40 }), draft], 'OK', pageOf(2)),
    'GET /vendor-contracts/9': ok(contractDetailRaw()),
    ...extra,
  });
  render(
    <ToastProvider>
      <ContractsTab />
    </ToastProvider>,
  );
  return api;
}
const lastListUrl = (api: ReturnType<typeof mockApi>) =>
  new URL(
    String(
      api.fn.mock.calls
        .map(c => String(c[0]))
        .filter(u => /\/vendor-contracts\?/.test(u) && !u.includes('expiringWithinDays=365'))
        .at(-1),
    ),
  );
const openDrawer = async () => {
  await userEvent.click(await screen.findByRole('button', { name: 'Open Lift AMC 2026-27' }));
  const drawer = await screen.findByRole('dialog', { name: 'Contract' });
  await within(drawer).findByText('Terms');
  return drawer;
};

describe('Contracts tab (S4)', () => {
  it('lists contracts with period, expiry, value, assets and status, and the end-date timeline', async () => {
    show();
    const table = await screen.findByRole('table', { name: 'Contracts' });
    const rows = within(table).getAllByRole('row');
    expect(rows[1]).toHaveTextContent('Lift AMC 2026-27');
    expect(rows[1]).toHaveTextContent('Shree Ganesh Lift Services Pvt Ltd');
    expect(rows[1]).toHaveTextContent('AMC');
    expect(rows[1]).toHaveTextContent('Ends in 40 days');
    expect(rows[1]).toHaveTextContent('₹64,000');
    expect(rows[1]).toHaveTextContent('Active');
    expect(rows[2]).toHaveTextContent('Draft');
    const timeline = await screen.findByRole('region', { name: 'Contract end dates in the next 12 months' });
    const month = nextMonths(todayIST()).find(m => m.key === soon.slice(0, 7))!;
    expect(within(timeline).getByLabelText(`${month.label}: 1 ending`)).toHaveTextContent('Lift AMC 2026-27');
  });

  it('sends the chip filters', async () => {
    const api = show();
    await screen.findByRole('table', { name: 'Contracts' });
    await userEvent.click(screen.getByRole('button', { name: 'Expiring in 60 days' }));
    await waitFor(() => expect(lastListUrl(api).searchParams.get('expiringWithinDays')).toBe('60'));
    await userEvent.click(screen.getByRole('button', { name: 'Expired' }));
    await waitFor(() => expect(lastListUrl(api).searchParams.get('status')).toBe('EXPIRED'));
    expect(lastListUrl(api).searchParams.get('expiringWithinDays')).toBeNull();
    expect(contractListQuery('active', 2)).toEqual({ status: ['ACTIVE'], page: 2, limit: 20 });
  });

  it('shows the empty state with New contract', async () => {
    show({ 'GET /vendor-contracts': ok([], 'OK', pageOf(0)) });
    expect(await screen.findByText('No contracts. Record your lift AMC first.')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'New contract' }).length).toBeGreaterThan(0);
  });

  it('opens `?open=<id>` directly and shows terms, SLA, assets and links', async () => {
    search.current = new URLSearchParams('tab=contracts&open=9');
    show();
    const drawer = await screen.findByRole('dialog', { name: 'Contract' });
    expect(await within(drawer).findByText('SGL/AMC/26-27/14', { exact: false })).toBeInTheDocument();
    expect(drawer).toHaveTextContent('₹64,000 plus GST');
    expect(drawer).toHaveTextContent('60, 30, 7 days before the end');
    expect(drawer).toHaveTextContent('4 hours');
    expect(drawer).toHaveTextContent('Covered assets (3)');
    expect(within(drawer).getByRole('link', { name: 'LIFT-002 · Lift 2, Tower A' })).toHaveAttribute(
      'href',
      '/admin/assets/502',
    );
    expect(drawer).toHaveTextContent('Lift AMC 2025-26 (Renewed)');
    for (const name of ['Terminate', 'Renew', 'Edit'])
      expect(within(drawer).getByRole('button', { name })).toBeInTheDocument();
    expect(within(drawer).queryByRole('button', { name: 'Activate' })).not.toBeInTheDocument();
  });

  it('activates a draft and reports VENDOR_NOT_ACTIVE', async () => {
    const api = show({
      'GET /vendor-contracts/12': ok(contractDetailRaw({ ...draft, previous: null })),
      'POST /vendor-contracts/12/activate': [
        err(422, 'VENDOR_NOT_ACTIVE'),
        ok({ id: 12, status: 'ACTIVE', version: 3 }),
      ],
    });
    await userEvent.click(await screen.findByRole('button', { name: 'Open Pest control 2027' }));
    const drawer = await screen.findByRole('dialog', { name: 'Contract' });
    await userEvent.click(await within(drawer).findByRole('button', { name: 'Activate' }));
    const dlg = await screen.findByRole('dialog', { name: 'Activate Pest control 2027' });
    await userEvent.click(within(dlg).getByRole('button', { name: 'Activate' }));
    expect(await within(dlg).findByText('This vendor is not active.')).toBeInTheDocument();
    await userEvent.click(within(dlg).getByRole('button', { name: 'Activate' }));
    expect(await screen.findByText('Pest control 2027 is active.')).toBeInTheDocument();
    expect(api.last('POST', '/vendor-contracts/12/activate')!.body).toEqual({ version: 2 });
  });

  it('terminates with a date and reason', async () => {
    const api = show({
      'POST /vendor-contracts/9/terminate': ok({ id: 9, status: 'TERMINATED', version: 3 }),
    });
    const drawer = await openDrawer();
    await userEvent.click(within(drawer).getByRole('button', { name: 'Terminate' }));
    const dlg = await screen.findByRole('dialog', { name: 'Terminate Lift AMC 2026-27' });
    await userEvent.click(within(dlg).getByRole('button', { name: 'Terminate' }));
    expect(within(dlg).getByText('Enter 10 to 500 characters.')).toBeInTheDocument();
    await userEvent.type(within(dlg).getByLabelText(/^Reason/), 'Repeated missed breakdown visits');
    await userEvent.click(within(dlg).getByRole('button', { name: 'Terminate' }));
    await waitFor(() => expect(api.last('POST', '/vendor-contracts/9/terminate')).toBeDefined());
    expect(api.last('POST', '/vendor-contracts/9/terminate')!.body).toEqual({
      terminatedOn: todayIST(),
      reason: 'Repeated missed breakdown visits',
      version: 2,
    });
  });

  it('renews with the next period and opens the new draft; ALREADY_RENEWED shows', async () => {
    const api = show({
      'POST /vendor-contracts/9/renew': [
        err(409, 'ALREADY_RENEWED'),
        ok(contractDetailRaw({ id: 15, title: 'Lift AMC 2027-28', status: 'DRAFT', version: 1 })),
      ],
      'GET /vendor-contracts/15': ok(
        contractDetailRaw({ id: 15, title: 'Lift AMC 2027-28', status: 'DRAFT' }),
      ),
    });
    const drawer = await openDrawer();
    await userEvent.click(within(drawer).getByRole('button', { name: 'Renew' }));
    const dlg = await screen.findByRole('dialog', { name: 'Renew Lift AMC 2026-27' });
    expect(within(dlg).getByLabelText(/^Start date/)).toHaveValue('2027-04-01');
    expect(within(dlg).getByLabelText(/^End date/)).toHaveValue('2028-03-31');
    expect(within(dlg).getByLabelText(/^Value/)).toHaveValue('64000');
    // The suggested title moves the year, so pickers do not list two "Lift AMC 2026-27".
    expect(within(dlg).getByLabelText(/^New title/)).toHaveValue('Lift AMC 2027-28');
    await userEvent.click(within(dlg).getByRole('button', { name: 'Create renewal' }));
    expect(await within(dlg).findByText('This contract has already been renewed.')).toBeInTheDocument();
    await userEvent.click(within(dlg).getByRole('button', { name: 'Create renewal' }));
    expect(await screen.findByText('Renewal Lift AMC 2027-28 saved as a draft.')).toBeInTheDocument();
    expect(api.last('POST', '/vendor-contracts/9/renew')!.body).toEqual({
      startDate: '2027-04-01',
      endDate: '2028-03-31',
      valuePaise: 6400000,
      title: 'Lift AMC 2027-28',
      version: 2,
    });
    const init = api.fn.mock.calls.find(c => String(c[0]).endsWith('/renew'))![1]!;
    expect(new Headers(init.headers).get('Idempotency-Key')).toBeTruthy();
    await waitFor(() => expect(api.calls.some(c => c.path === '/vendor-contracts/15')).toBe(true));
  });

  it('edits an ACTIVE contract with only the allowed fields', async () => {
    const api = show({
      'PATCH /vendor-contracts/9': ok(contractDetailRaw({ version: 3 })),
    });
    const drawer = await openDrawer();
    await userEvent.click(within(drawer).getByRole('button', { name: 'Edit' }));
    const dlg = await screen.findByRole('dialog', { name: 'Edit Lift AMC 2026-27' });
    expect(within(dlg).getByLabelText(/^Title/)).toBeDisabled();
    expect(within(dlg).getByLabelText(/^Value/)).toBeDisabled();
    await userEvent.clear(within(dlg).getByLabelText(/^Visits per year/));
    await userEvent.type(within(dlg).getByLabelText(/^Visits per year/), '24');
    await userEvent.click(within(dlg).getByRole('button', { name: 'Remove LIFT-003' }));
    await userEvent.click(within(dlg).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(api.last('PATCH', '/vendor-contracts/9')).toBeDefined());
    expect(api.last('PATCH', '/vendor-contracts/9')!.body).toEqual({
      visitsPerYear: 24,
      assetIds: [501, 502],
      version: 2,
    });
  });

  it('creates a contract with a vendor and covered assets', async () => {
    const api = show({
      'GET /vendors/options': ok([vendorOptionRaw()]),
      'GET /assets': ok([assetRaw()], 'OK', pageOf(1)),
      'POST /vendor-contracts': ok(contractDetailRaw({ id: 9, status: 'DRAFT' })),
    });
    await screen.findByRole('table', { name: 'Contracts' });
    await userEvent.click(screen.getByRole('button', { name: 'New contract' }));
    const dlg = await screen.findByRole('dialog', { name: 'New contract' });
    await userEvent.click(within(dlg).getByRole('button', { name: 'Save draft' }));
    expect(within(dlg).getByText('Pick the vendor.')).toBeInTheDocument();
    await userEvent.type(within(dlg).getByLabelText(/^Vendor/), 'sg');
    await userEvent.click(await within(dlg).findByRole('button', { name: /Shree Ganesh Lift Services/ }));
    await userEvent.type(within(dlg).getByLabelText(/^Title/), 'Lift AMC 2026-27');
    await userEvent.selectOptions(within(dlg).getByLabelText(/^Type/), 'AMC');
    await userEvent.selectOptions(within(dlg).getByLabelText(/^Billing cycle/), 'QUARTERLY');
    await userEvent.type(within(dlg).getByLabelText(/^Start date/), '2026-04-01');
    await userEvent.type(within(dlg).getByLabelText(/^End date/), '2027-03-31');
    await userEvent.type(within(dlg).getByLabelText(/^Value/), '64000');
    await userEvent.type(within(dlg).getByLabelText(/^Response within/), '4');
    await userEvent.type(within(dlg).getByLabelText(/^Find assets/), 'lift');
    await userEvent.click(await within(dlg).findByLabelText(/LIFT-002 · Lift 2, Tower A/));
    await userEvent.click(within(dlg).getByRole('button', { name: 'Save draft' }));
    await waitFor(() => expect(api.last('POST', '/vendor-contracts')).toBeDefined());
    expect(api.last('POST', '/vendor-contracts')!.body).toEqual({
      vendorId: 31,
      contractRef: null,
      title: 'Lift AMC 2026-27',
      contractType: 'AMC',
      scope: null,
      startDate: '2026-04-01',
      endDate: '2027-03-31',
      valuePaise: 6400000,
      gstIncluded: false,
      billingCycle: 'QUARTERLY',
      installmentPaise: null,
      slaResponseHours: 4,
      slaResolutionHours: null,
      visitsPerYear: null,
      penaltyTerms: null,
      reminderDays: [60, 30, 7],
      assetIds: [502],
      fileIds: [],
    });
    const assetsUrl = new URL(
      String(api.fn.mock.calls.map(c => String(c[0])).find(u => u.includes('/assets?'))),
    );
    expect(assetsUrl.searchParams.get('status')).toBe('ACTIVE,UNDER_MAINTENANCE,BREAKDOWN,STANDBY');
  });

  it('hides actions for a viewer', async () => {
    show({}, ['vendors.vendors.view']);
    const drawer = await openDrawer();
    expect(within(drawer).queryByRole('button', { name: 'Edit' })).not.toBeInTheDocument();
    expect(within(drawer).queryByRole('button', { name: 'Renew' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'New contract' })).not.toBeInTheDocument();
  });
});

describe('contractForm helpers', () => {
  const valid = (): ContractForm => ({
    ...emptyContractForm({ id: 31, label: 'SG Lifts' }),
    title: 'Lift AMC',
    contractType: 'AMC',
    billingCycle: 'ANNUAL',
    startDate: '2026-04-01',
    endDate: '2027-03-31',
    value: '64000',
  });

  it('checks BR-21-15 and 17', () => {
    expect(contractFormErrors(valid())).toEqual({});
    expect(contractFormErrors({ ...valid(), endDate: '2026-03-31' }).endDate).toMatch(/on or after/);
    expect(contractFormErrors({ ...valid(), endDate: '2036-04-02' }).endDate).toMatch(/10 years/);
    expect(contractFormErrors({ ...valid(), endDate: '2036-04-01' })).toEqual({});
    expect(contractFormErrors({ ...valid(), installment: '70000' }).installment).toMatch(/more than/);
    expect(
      contractFormErrors({ ...valid(), slaResponseHours: '24', slaResolutionHours: '4' }).slaResolutionHours,
    ).toBeTruthy();
    expect(contractFormErrors({ ...valid(), reminderDays: '60, 60' }).reminderDays).toBeTruthy();
    expect(contractFormErrors({ ...valid(), value: '1.234' }).value).toBeTruthy();
  });

  it('parses money and reminder days', () => {
    expect(toPaise('64,000.5')).toBe(6400050);
    expect(toPaise('abc')).toBeNull();
    expect(parseReminderDays('7 30 60')).toEqual([60, 30, 7]);
    expect(parseReminderDays('0')).toBeNull();
    expect(parseReminderDays('1,2,3,4')).toBeNull();
  });

  it('patches only ACTIVE fields while active', () => {
    const c = mapContractDetail(contractDetailRaw());
    const f = contractFormOf(c);
    expect(contractPatch(f, { ...f, title: 'X title', scope: 'New scope' }, 2, true)).toEqual({
      scope: 'New scope',
      version: 2,
    });
    expect(contractPatch(f, { ...f, title: 'New title' }, 2, false)).toEqual({
      title: 'New title',
      version: 2,
    });
    expect(contractBody(f).reminderDays).toEqual([60, 30, 7]);
  });

  it('suggests and checks the renewal (BR-21-19)', () => {
    const c = mapContractDetail(contractDetailRaw());
    expect(renewalDefaults(c)).toEqual({ startDate: '2027-04-01', endDate: '2028-03-31', value: '64000' });
    expect(
      renewBody(c, { startDate: '2026-01-01', endDate: '2026-12-31', value: '1', installment: '', title: '' })
        .errors.startDate,
    ).toMatch(/after the current/);
  });

  it('suggests the renewal title with the years moved', () => {
    const at = (title: string, startDate = '2026-04-01') => renewalTitle({ title, startDate }, '2027-04-01');
    expect(at('Lift AMC 2026-27')).toBe('Lift AMC 2027-28');
    expect(at('Pest control 2026')).toBe('Pest control 2027');
    expect(at('AMC 2026/2027')).toBe('AMC 2027/2028');
    expect(at('AMC FY 2099-00', '2026-04-01')).toBe('AMC FY 2100-01');
    expect(at('Housekeeping')).toBe('');
    expect(renewalTitle({ title: 'Lift AMC 2026-27', startDate: '2027-01-01' }, '2027-06-01')).toBe('');
  });

  it('describes expiry', () => {
    expect(expiryText({ status: 'ACTIVE', startDate: '2000-01-01', daysToExpiry: 1 })).toBe('Ends in 1 day');
    expect(expiryText({ status: 'EXPIRED', startDate: '2000-01-01', daysToExpiry: -3 })).toBe(
      'Ended 3 days ago',
    );
    expect(expiryText({ status: 'DRAFT', startDate: '2000-01-01', daysToExpiry: 5 })).toBeNull();
    expect(expiryText({ status: 'ACTIVE', startDate: '2999-01-01', daysToExpiry: 5 })).toMatch(/^Starts/);
    expect(nextMonths('2026-12-05').map(m => m.key)).toEqual([
      '2026-12',
      '2027-01',
      '2027-02',
      '2027-03',
      '2027-04',
      '2027-05',
      '2027-06',
      '2027-07',
      '2027-08',
      '2027-09',
      '2027-10',
      '2027-11',
    ]);
  });
});
