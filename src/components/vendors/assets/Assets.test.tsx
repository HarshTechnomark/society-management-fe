import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '@/components/ui/Toast';
import { err, mockApi, navigationMock, ok, resetAll, router } from '@/test/helpers';
import { signInAs } from '@/test/residentsHelpers';
import { VENDORS_ADMIN, VENDORS_PREMIUM, assetDetailRaw, assetRaw, pageOf } from '@/test/vendorsFixtures';
import { mapAssetDetail } from '@/services/vendorsMappers';
import { assetTargets, qrSheetRetry } from './AssetDialogs';
import { AssetDetailScreen, runningDowntime } from './AssetDetailScreen';
import { AssetsTab, amcBadge, assetListQuery, statutoryBadge } from './AssetsTab';
import { assetBody, assetFormErrors, assetFormOf, emptyAssetForm, rate4 } from './assetForm';
import { localToIso, isoToLocal, rupeesText } from './partC';

vi.mock('next/navigation', () => navigationMock());
// Long user-event flows; the default 5 s is too short when the whole suite runs in parallel.
vi.setConfig({ testTimeout: 30000 });
beforeEach(() => resetAll());

type Routes = Parameters<typeof mockApi>[0];
const LOCATIONS = [
  {
    id: 10,
    nodeType: 'BUILDING',
    name: 'Tower A',
    status: 'ACTIVE',
    children: [{ id: 40, nodeType: 'AREA', name: 'Lift lobby', status: 'ACTIVE', children: [] }],
  },
];
const pump = assetRaw({
  id: 503,
  assetCode: 'PUMP-001',
  name: 'Pump 1',
  category: 'PUMP',
  status: 'ACTIVE',
  amc: null,
  statutory: null,
  openWorkOrders: 0,
  isCritical: 0,
});
const base = (extra: Routes = {}): Routes => ({
  'GET /assets': ok([assetRaw(), pump], 'OK', pageOf(2)),
  'GET /locations': ok(LOCATIONS),
  'GET /vendors/options': ok([]),
  'GET /vendor-contracts': ok([], 'OK', pageOf(0)),
  ...extra,
});
function showTab(extra: Routes = {}, perms = VENDORS_ADMIN, features = VENDORS_PREMIUM) {
  signInAs(perms, features);
  const api = mockApi(base(extra));
  render(
    <ToastProvider>
      <AssetsTab />
    </ToastProvider>,
  );
  return api;
}
const lastList = (api: ReturnType<typeof mockApi>) =>
  new URL(
    String(
      api.fn.mock.calls
        .map(c => String(c[0]))
        .filter(u => /\/assets\?/.test(u) && u.includes('limit=24'))
        .at(-1),
    ),
  );

describe('Assets list (S8)', () => {
  it('shows cards with code, status, AMC and statutory badges and open work orders', async () => {
    showTab();
    const cards = await screen.findAllByTestId('asset-card');
    expect(cards).toHaveLength(2);
    const lift = cards[0]!;
    expect(lift).toHaveTextContent('LIFT-002 · Lift');
    expect(within(lift).getByRole('link', { name: 'Lift 2, Tower A' })).toHaveAttribute(
      'href',
      '/admin/assets/502',
    );
    expect(lift).toHaveTextContent('Breakdown');
    expect(lift).toHaveTextContent('Critical');
    expect(lift).toHaveTextContent('AMC till 31 Mar 2027');
    expect(within(lift).getByText('Lift licence · 26 days left')).toHaveClass('text-[#8a1d17]');
    expect(lift).toHaveTextContent('1 open work order');
    expect(cards[1]).toHaveTextContent('No AMC');
    expect(cards[1]).toHaveTextContent('No open work orders');
  });

  it('sends status, category, location and search filters', async () => {
    const api = showTab();
    await screen.findAllByTestId('asset-card');
    await userEvent.click(
      within(screen.getByRole('group', { name: 'Asset status' })).getByRole('button', { name: 'Breakdown' }),
    );
    await waitFor(() => expect(lastList(api).searchParams.get('status')).toBe('BREAKDOWN'));
    await userEvent.click(
      within(screen.getByRole('group', { name: 'Asset category' })).getByRole('button', { name: 'DG set' }),
    );
    await waitFor(() => expect(lastList(api).searchParams.get('category')).toBe('DG_SET'));
    await userEvent.selectOptions(screen.getByLabelText('Location'), '40');
    await waitFor(() => expect(lastList(api).searchParams.get('locationNodeId')).toBe('40'));
    await userEvent.type(screen.getByLabelText(/^Search/), 'li');
    await waitFor(() => expect(lastList(api).searchParams.get('q')).toBe('li'));
  });

  it('shows the empty state with Add asset and the plan prompt', async () => {
    showTab({ 'GET /assets': ok([], 'OK', pageOf(0)) });
    expect(
      await screen.findByText('No assets. Add lifts, DG set, pumps and fire system.'),
    ).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Add asset' }).length).toBeGreaterThan(0);
    resetAll();
    document.body.innerHTML = '';
    showTab({ 'GET /assets': err(402, 'FEATURE_NOT_IN_PLAN') });
    expect(await screen.findByText('Not available in your plan')).toBeInTheDocument();
  });

  const JOB = 'qr-sheet:req_abc123def456';
  const JOB_PATH = `/assets/qr-tags/${encodeURIComponent(JOB)}/pdf-url`;
  const printOne = async () => {
    await screen.findAllByTestId('asset-card');
    expect(screen.getByRole('button', { name: /^Print QR tags/ })).toBeDisabled();
    await userEvent.click(screen.getByLabelText('Select LIFT-002'));
    await userEvent.click(screen.getByRole('button', { name: 'Print QR tags (1)' }));
    await userEvent.selectOptions(screen.getByLabelText('Sheet layout'), 'A4_8');
    await userEvent.click(screen.getByRole('button', { name: 'Prepare PDF' }));
  };

  it('prints QR tags and offers the PDF once it is rendered', async () => {
    qrSheetRetry.ms = 5;
    const api = showTab({
      'POST /assets/qr-tags': ok({ jobId: JOB }),
      [`GET ${JOB_PATH}`]: [
        err(409, 'PDF_NOT_READY'),
        ok({ url: '/api/v1/dev/files/77', expiresAt: '2026-12-05T10:15:00Z', fileId: 77 }),
      ],
    });
    await printOne();
    await waitFor(() =>
      expect(api.last('POST', '/assets/qr-tags')?.body).toEqual({ assetIds: [502], layout: 'A4_8' }),
    );
    const link = await screen.findByRole('link', { name: 'Download the QR sheet' });
    expect(link).toHaveAttribute('href', '/api/v1/dev/files/77');
    expect(api.calls.filter(c => c.path === JOB_PATH)).toHaveLength(2);
    await userEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByText(/QR tags are being prepared/)).toBeNull();
    qrSheetRetry.ms = 3000;
  });

  it('says the bell will announce the QR sheet when it is not ready in time', async () => {
    qrSheetRetry.ms = 1;
    const tries = qrSheetRetry.tries;
    qrSheetRetry.tries = 2;
    showTab({
      'POST /assets/qr-tags': ok({ jobId: JOB }),
      [`GET ${JOB_PATH}`]: err(409, 'PDF_NOT_READY'),
    });
    await printOne();
    expect(await screen.findByText(/still being prepared/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(await screen.findByText(/QR tags are being prepared/)).toBeInTheDocument();
    qrSheetRetry.ms = 3000;
    qrSheetRetry.tries = tries;
  });

  it('shows why the QR sheet cannot be downloaded', async () => {
    showTab({
      'POST /assets/qr-tags': ok({ jobId: JOB }),
      [`GET ${JOB_PATH}`]: err(404, 'FILE_NOT_FOUND', undefined, 'File not found'),
    });
    await printOne();
    expect(await screen.findByRole('dialog', { name: 'Print QR tags' })).toHaveTextContent(/not found/i);
  });

  it('hides Add asset and QR tags without the keys', async () => {
    showTab(
      {},
      ['vendors.assets.view'],
      VENDORS_PREMIUM.filter(k => k !== 'assets.qr_asset_tags'),
    );
    await screen.findAllByTestId('asset-card');
    expect(screen.queryByRole('button', { name: 'Add asset' })).toBeNull();
    expect(screen.queryByRole('button', { name: /Print QR tags/ })).toBeNull();
    expect(screen.queryByLabelText('Select LIFT-002')).toBeNull();
  });

  it('adds an asset and opens it', async () => {
    const api = showTab({
      'POST /assets': ok(
        { id: 504, assetCode: 'LIFT-003', name: 'Lift 3', category: 'LIFT', status: 'ACTIVE', version: 1 },
        'Asset added',
      ),
    });
    await screen.findAllByTestId('asset-card');
    await userEvent.click(screen.getByRole('button', { name: 'Add asset' }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Add asset' }));
    expect(within(dialog).getByText('Enter 2 to 120 characters.')).toBeInTheDocument();
    expect(within(dialog).getByText('Choose a location.')).toBeInTheDocument();
    await userEvent.type(within(dialog).getByLabelText(/^Name/), 'Lift 3');
    await userEvent.selectOptions(within(dialog).getByRole('combobox', { name: /^Location/ }), '40');
    await userEvent.selectOptions(within(dialog).getByLabelText('Certificate type'), 'LIFT_LICENCE');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Add asset' }));
    expect(within(dialog).getByText('Enter the date the certificate is valid until.')).toBeInTheDocument();
    await userEvent.type(within(dialog).getByLabelText(/^Valid until/), '2027-06-30');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Add asset' }));
    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/admin/assets/504'));
    const body = api.last('POST', '/assets')?.body as Record<string, unknown>;
    expect(body).toMatchObject({
      category: 'LIFT',
      name: 'Lift 3',
      locationNodeId: 40,
      locationText: null,
      isCritical: true,
      statutoryType: 'LIFT_LICENCE',
      statutoryValidUntil: '2027-06-30',
      depreciationMethod: 'NONE',
    });
  });
});

describe('asset helpers', () => {
  it('builds the list query', () => {
    expect(assetListQuery({ q: 'l', category: 'all', status: 'all', locationNodeId: null, page: 1 })).toEqual(
      {
        page: 1,
        limit: 24,
      },
    );
    expect(
      assetListQuery({ q: ' lift ', category: 'LIFT', status: 'ACTIVE', locationNodeId: 4, page: 2 }),
    ).toEqual({
      q: 'lift',
      category: 'LIFT',
      status: ['ACTIVE'],
      locationNodeId: 4,
      page: 2,
      limit: 24,
    });
  });

  it('labels AMC and statutory badges', () => {
    expect(amcBadge(null)).toEqual(['No AMC', 'neutral']);
    expect(amcBadge({ contractId: 1, vendorName: null, endDate: '2027-03-31', status: 'EXPIRED' })[0]).toBe(
      'AMC expired',
    );
    expect(
      statutoryBadge({ type: 'FIRE_NOC', validUntil: '2026-12-01', daysLeft: -3, complianceItemId: null }),
    ).toEqual(['Fire NOC · overdue 3 days', 'bad']);
    expect(
      statutoryBadge({
        type: 'FIRE_NOC',
        validUntil: '2027-12-01',
        daysLeft: 90,
        complianceItemId: null,
      })?.[1],
    ).toBe('ok');
  });

  it('follows the 6.6 transitions, breakdown only with its plan key', () => {
    expect(assetTargets('ACTIVE', true)).toEqual(['UNDER_MAINTENANCE', 'STANDBY', 'BREAKDOWN', 'RETIRED']);
    expect(assetTargets('ACTIVE', false)).not.toContain('BREAKDOWN');
    expect(assetTargets('BREAKDOWN', true)).toEqual(['ACTIVE', 'RETIRED']);
    expect(assetTargets('RETIRED', true)).toEqual(['DISPOSED']);
    expect(assetTargets('DISPOSED', true)).toEqual([]);
  });

  it('checks the form and sends plan-gated groups only when allowed', () => {
    const caps = { warrantyAmc: true, lifecycle: true, statutory: true };
    const f = { ...emptyAssetForm('DG_SET'), name: 'DG 1', locationNodeId: 40 };
    expect(f.isCritical).toBe(true);
    expect(assetFormErrors({ ...f, depreciationMethod: 'SLM' }, caps)).toMatchObject({
      purchaseCostPaise: 'Depreciation needs the purchase cost.',
      purchaseDate: 'Depreciation needs the purchase date.',
      usefulLifeYears: 'Enter 1 to 50 years.',
    });
    expect(
      assetFormErrors({ ...f, depreciationMethod: 'WDV', wdvRatePct: '0' }, caps).wdvRatePct,
    ).toBeDefined();
    expect(
      assetFormErrors(
        {
          ...f,
          purchaseCost: '100',
          salvageValue: '200',
          depreciationMethod: 'SLM',
          purchaseDate: '2020-01-01',
          usefulLifeYears: '10',
        },
        caps,
      ),
    ).toEqual({
      salvageValuePaise: 'Salvage cannot be more than the cost.',
    });
    const none = assetBody(
      { ...f, purchaseCost: '1,250.5' },
      { warrantyAmc: false, lifecycle: false, statutory: false },
    );
    expect(none.purchaseCostPaise).toBe(125050);
    expect(none).not.toHaveProperty('statutoryType');
    expect(none).not.toHaveProperty('depreciationMethod');
    expect(none).not.toHaveProperty('amcContractId');
    expect(rate4('15')).toBe('15.0000');
    expect(rate4('13.91')).toBe('13.9100');
    expect(rate4('101')).toBeNull();
  });

  it('reads the detail back into the form', () => {
    const f = assetFormOf(mapAssetDetail(assetDetailRaw()));
    expect(f).toMatchObject({
      locationMode: 'node',
      locationNodeId: 40,
      purchaseCost: '1800000',
      salvageValue: '180000',
      depreciationMethod: 'SLM',
      usefulLifeYears: '20',
      statutoryType: 'LIFT_LICENCE',
      statutoryValidUntil: '2026-12-31',
    });
  });

  it('converts money and India date-times', () => {
    expect(rupeesText('')).toBeNull();
    expect(rupeesText('12.345')).toBeNaN();
    expect(localToIso('2026-11-02T18:00')).toBe('2026-11-02T12:30:00.000Z');
    expect(isoToLocal('2026-11-02T12:30:00.000Z')).toBe('2026-11-02T18:00');
    expect(runningDowntime('2026-11-02T06:30:00.000Z', Date.parse('2026-11-02T08:00:30.000Z'))).toBe(91);
  });
});

describe('Asset detail (S9)', () => {
  const detail = (extra: Routes = {}, perms = VENDORS_ADMIN, features = VENDORS_PREMIUM) => {
    signInAs(perms, features);
    const api = mockApi({ 'GET /assets/502': ok(assetDetailRaw()), ...base(), ...extra });
    render(
      <ToastProvider>
        <AssetDetailScreen assetId={502} />
      </ToastProvider>,
    );
    return api;
  };

  it('shows the header, overview with book value and the other tabs', async () => {
    detail();
    expect(await screen.findByRole('heading', { name: 'LIFT-002 · Lift 2, Tower A' })).toBeInTheDocument();
    const panel = screen.getByRole('tabpanel');
    expect(panel).toHaveTextContent('Johnson Lifts JL-8');
    expect(panel).toHaveTextContent('Speed');
    expect(panel).toHaveTextContent('₹13,86,000');
    expect(panel).toHaveTextContent('Shree Ganesh Lift Services Pvt Ltd');
    await userEvent.click(screen.getByRole('tab', { name: 'Maintenance' }));
    expect(screen.getByRole('link', { name: 'Monthly lift servicing' })).toHaveAttribute(
      'href',
      '/admin/assets?tab=maintenance&open=61',
    );
    expect(screen.getByRole('tabpanel')).toHaveTextContent('Every 1 month on day 5');
    await userEvent.click(screen.getByRole('tab', { name: 'Work orders' }));
    expect(screen.getByRole('link', { name: 'WO/2026-27/000120' })).toHaveAttribute(
      'href',
      '/admin/assets?tab=work-orders&open=9121',
    );
    await userEvent.click(screen.getByRole('tab', { name: 'Compliance' }));
    expect(screen.getByRole('tabpanel')).toHaveTextContent('LL/PUN/2025/1182');
    // Mapper gap (reported): the flat detail `complianceItemId` is dropped when `statutory` is an object.
    expect(screen.getByRole('tabpanel')).toHaveTextContent('Compliance reminder');
    await userEvent.click(screen.getByRole('tab', { name: 'Costs' }));
    expect(screen.getByRole('tabpanel')).toHaveTextContent('₹12,500');
    expect(screen.getByRole('tabpanel')).toHaveTextContent('5h 40m');
    expect(screen.getByRole('tabpanel')).toHaveTextContent('Down since');
  });

  it('hides book value and actions without the keys', async () => {
    detail(
      {},
      ['vendors.assets.view'],
      VENDORS_PREMIUM.filter(k => k !== 'assets.lifecycle_cost_and_replacement_planning'),
    );
    await screen.findByRole('heading', { name: 'LIFT-002 · Lift 2, Tower A' });
    expect(screen.getByRole('tabpanel')).not.toHaveTextContent('Book value');
    for (const name of ['Edit', 'Change status', 'Rotate QR', 'Delete'])
      expect(screen.queryByRole('button', { name })).toBeNull();
  });

  it('brings a broken-down asset back into service', async () => {
    const api = detail({
      'POST /assets/502/status': ok({ id: 502, status: 'ACTIVE', totalDowntimeMinutes: 400, version: 8 }),
    });
    await userEvent.click(await screen.findByRole('button', { name: 'Change status' }));
    const dialog = await screen.findByRole('dialog');
    expect(
      within(dialog)
        .getAllByRole('option')
        .map(o => o.textContent),
    ).toEqual(['Active', 'Retired']);
    await userEvent.click(within(dialog).getByRole('button', { name: 'Back in service' }));
    await waitFor(() =>
      expect(api.last('POST', '/assets/502/status')?.body).toEqual({ status: 'ACTIVE', version: 7 }),
    );
    expect(await screen.findByText('Status changed to active')).toBeInTheDocument();
  });

  it('needs a reason to retire and shows the stale note on a conflict', async () => {
    const api = detail({ 'POST /assets/502/status': err(409, 'STALE_VERSION') });
    await userEvent.click(await screen.findByRole('button', { name: 'Change status' }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.selectOptions(within(dialog).getByLabelText('New status'), 'RETIRED');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Retire' }));
    expect(within(dialog).getByText('Enter 10 to 500 characters.')).toBeInTheDocument();
    expect(api.last('POST', '/assets/502/status')).toBeUndefined();
    await userEvent.type(within(dialog).getByLabelText(/^Reason/), 'Replaced by a new lift');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Retire' }));
    expect(await screen.findByText(/Someone else changed this asset/)).toBeInTheDocument();
    expect(api.last('POST', '/assets/502/status')?.body).toMatchObject({
      status: 'RETIRED',
      reason: 'Replaced by a new lift',
    });
  });

  it('rotates the QR tag and shows the new link', async () => {
    const api = detail({
      'POST /assets/502/qr-token/rotate': ok({
        qrUrl: 'https://work.societyapp.in/a/Zz9xQ2mLp7Wc4Rz1',
        version: 8,
      }),
    });
    await userEvent.click(await screen.findByRole('button', { name: 'Rotate QR' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Issue new tag' }));
    await waitFor(() =>
      expect(api.last('POST', '/assets/502/qr-token/rotate')?.body).toEqual({ version: 7 }),
    );
    expect(await screen.findByText(/Zz9xQ2mLp7Wc4Rz1/)).toBeInTheDocument();
  });

  it('explains a refused delete', async () => {
    detail({ 'DELETE /assets/502': err(409, 'ASSET_IN_USE') });
    await userEvent.click(await screen.findByRole('button', { name: 'Delete' }));
    await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Delete' }));
    expect(await screen.findByText('This asset has open records and cannot be deleted.')).toBeInTheDocument();
    expect(router.push).not.toHaveBeenCalled();
  });

  it('shows not found with a way back', async () => {
    detail({ 'GET /assets/502': err(404, 'ASSET_NOT_FOUND') });
    expect(await screen.findByText('Not found')).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'All assets' }).length).toBeGreaterThan(0);
  });
});
