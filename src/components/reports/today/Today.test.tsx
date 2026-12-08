import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { err, mockApi, navigationMock, ok, resetAll, sampleMe, type Reply } from '@/test/helpers';
import { signInAs } from '@/test/residentsHelpers';
import { setMe } from '@/lib/auth';
import { countsRaw } from '@/test/approvalsFixtures';
import { liveItemRaw } from '@/test/paymentsFixtures';
import {
  REPORTS_COMMITTEE,
  REPORTS_PREMIUM,
  REPORTS_STARTER,
  REPORTS_TREASURER,
  kpiRaw,
  tileRaw,
  todayRaw,
  trendRaw,
} from '@/test/reportsFixtures';
import { mapToday } from '@/services/reportsMappers';
import { KpiTile } from './KpiTile';
import { KpiTrendDrawer } from './KpiTrendDrawer';
import { TodayScreen } from './TodayScreen';
import { secondaryText, tileKpi } from './tiles';

vi.mock('next/navigation', () => navigationMock());

beforeEach(() => resetAll());

const list = (items: unknown[]) =>
  ok(items, 'OK', { pagination: { page: 1, limit: 20, total: items.length, totalPages: 1 } });

/** The other modules' card endpoints, quiet answers. */
const cards = (over: Record<string, Reply | Reply[]> = {}) => ({
  'GET /approvals/counts': ok(countsRaw()),
  'GET /tickets': list([]),
  'GET /collections': list([]),
  'GET /payments/live-feed': ok([liveItemRaw()]),
  'GET /visitors/summary': err(402, 'FEATURE_NOT_IN_PLAN'),
  'GET /society-balance': ok({
    totalPaise: 123640900,
    movements: [
      {
        journalEntryId: 9,
        label: 'Maintenance from A-1203',
        direction: 'IN',
        deltaTotalPaise: 680900,
        changedAt: '2026-10-30T09:58:02.114Z',
      },
    ],
  }),
  'GET /buildings': list([
    { id: 1, name: 'Tower A' },
    { id: 2, name: 'Tower B' },
  ]),
  ...over,
});

const tiles = () => screen.getAllByTestId('kpi-tile').map(t => t.getAttribute('data-key'));
const tile = (key: string) =>
  screen.getAllByTestId('kpi-tile').find(t => t.getAttribute('data-key') === key)!;

describe('KpiTile', () => {
  it('shows the value, the secondary line and links to the drill target', () => {
    signInAs(REPORTS_TREASURER, REPORTS_PREMIUM);
    const t = mapToday(todayRaw()).tiles;
    const { unmount } = render(<KpiTile tile={t[1]} />);
    expect(screen.getByTestId('tile-value')).toHaveTextContent('85.0%');
    expect(screen.getByText('₹2.6 L of ₹3 L')).toBeInTheDocument();
    expect(screen.getByRole('link')).toHaveAttribute(
      'href',
      '/admin/reports/finance.collection_summary?preset=THIS_MONTH',
    );
    unmount();
    render(<KpiTile tile={t[2]} link={false} />);
    expect(screen.getByTestId('tile-value')).toHaveTextContent('₹1.8 L');
    expect(screen.getByText('14 flats overdue')).toBeInTheDocument();
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });

  it('shows an error tile with Retry and no link', async () => {
    const onRetry = vi.fn();
    const t = mapToday(todayRaw()).tiles.find(x => x.key === 'staff.present')!;
    render(<KpiTile tile={t} onRetry={onRetry} />);
    expect(screen.getByRole('alert')).toHaveTextContent('Could not load in time');
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Retry Staff present' }));
    expect(onRetry).toHaveBeenCalled();
  });

  it('says "No bills yet" when efficiency has nothing to divide by', () => {
    const t = mapToday(
      todayRaw({
        tiles: [tileRaw({ key: 'collection.month', value: null, unit: 'PERCENT', secondary: null })],
      }),
    ).tiles[0];
    expect(secondaryText(t)).toBe('No bills yet');
    // bug 14: one flat is singular.
    const one = mapToday(
      todayRaw({
        tiles: [
          tileRaw({
            key: 'dues.outstanding',
            secondary: { label: 'flats overdue', value: 1, unit: 'COUNT' },
          }),
        ],
      }),
    ).tiles[0];
    expect(secondaryText(one)).toBe('1 flat overdue');
    const guard = mapToday(
      todayRaw({
        tiles: [
          tileRaw({
            key: 'visitors.today',
            secondary: { label: 'guards on duty', value: 1, unit: 'COUNT' },
          }),
        ],
      }),
    ).tiles[0];
    expect(secondaryText(guard)).toBe('1 guard on duty');
    expect(tileKpi('dues.outstanding')).toBe('dues.outstanding_paise');
    expect(tileKpi('approvals.pending')).toBeNull();
  });
});

describe('BE 24.1 tile shapes', () => {
  it('maps drill null, the staff "scheduled" secondary, error codes and a null balance', () => {
    const v = mapToday(
      todayRaw({
        balance: null,
        tiles: [
          tileRaw({
            key: 'issues.open',
            label: 'Open issues',
            value: 4,
            unit: 'COUNT',
            secondary: undefined,
            drill: null,
          }),
          tileRaw({
            key: 'staff.present',
            label: 'Staff present',
            value: 9,
            unit: 'COUNT',
            secondary: { label: 'scheduled', value: 12 },
            drill: null,
          }),
          {
            key: 'dues.outstanding',
            label: 'Outstanding dues',
            state: 'ERROR',
            errorCode: 'VALIDATION_FAILED',
          },
        ],
      }),
    );
    expect(v.balance).toBeNull();
    expect(v.tiles[0].drill).toBeNull();
    expect(secondaryText(v.tiles[1])).toBe('of 12 scheduled');
    expect(v.tiles[2]).toMatchObject({ state: 'ERROR', errorCode: 'VALIDATION_FAILED', value: null });
    render(<KpiTile tile={v.tiles[0]} />);
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });
});

describe('TodayScreen', () => {
  it('treasurer: balance card, tiles in the money-first order, partial failure and drill links', async () => {
    signInAs(REPORTS_TREASURER, REPORTS_PREMIUM);
    const api = mockApi({ 'GET /dashboards/today': ok(todayRaw()), ...cards() });
    render(<TodayScreen />);
    expect(await screen.findByTestId('balance-total')).toHaveTextContent('₹12,36,409.00');
    expect(screen.getByText('Updated 15:35')).toBeInTheDocument();
    expect(await screen.findByText('Maintenance from A-1203')).toBeInTheDocument();
    expect(tiles()).toEqual([
      'collection.today',
      'collection.month',
      'dues.outstanding',
      'approvals.pending',
      'issues.open',
      'visitors.today',
      'staff.present',
      'compliance.expiring',
    ]);
    expect(within(tile('dues.outstanding')).getByRole('link')).toHaveAttribute(
      'href',
      '/admin/reports/finance.ageing_by_unit?asOf=TODAY',
    );
    expect(within(tile('issues.open')).getByRole('link')).toHaveAttribute('href', '/admin/issues');
    expect(within(tile('staff.present')).getByRole('alert')).toHaveTextContent('Could not load');
    expect(screen.getByTestId('today-freshness')).toHaveTextContent(
      'Data as of 30 Oct 2026 15:35 (Asia/Kolkata)',
    );
    // money cards first for the treasurer
    const order = [...screen.getByTestId('today-cards').querySelectorAll('[data-card]')].map(c =>
      c.getAttribute('data-card'),
    );
    expect(order.slice(0, 2)).toEqual(['livePayments', 'collections']);
    // header buttons need their own permissions (the treasurer holds neither)
    expect(screen.queryByRole('button', { name: 'New notice' })).not.toBeInTheDocument();

    await userEvent.click(within(tile('staff.present')).getByRole('button', { name: 'Retry Staff present' }));
    await waitFor(() => expect(api.calls.filter(c => c.path === '/dashboards/today').length).toBe(2));
  });

  it('chairman layout puts approvals and issues first; header shows name, society, role and actions', async () => {
    setMe(
      sampleMe({
        permissions: REPORTS_COMMITTEE,
        features: REPORTS_PREMIUM,
        memberships: [
          {
            societyId: 1,
            societyName: 'Sky Heights',
            city: 'Pune',
            societyStatus: 'ACTIVE',
            memberId: 7,
            roleKey: 'committee_member',
            roleName: 'Committee member',
            roleScope: 'SOCIETY',
            status: 'ACTIVE',
          },
        ],
      }),
    );
    mockApi({ 'GET /dashboards/today': ok(todayRaw({ layout: 'CHAIRMAN', balance: null })), ...cards() });
    render(<TodayScreen />);
    await screen.findAllByTestId('kpi-tile');
    expect(tiles().slice(0, 2)).toEqual(['approvals.pending', 'issues.open']);
    expect(screen.queryByTestId('today-balance')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(/, Rajesh$/);
    expect(screen.getByText('Sky Heights')).toBeInTheDocument();
    expect(screen.getByText('Committee member')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Report issue' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'New notice' })).toBeInTheDocument();
    const order = [...screen.getByTestId('today-cards').querySelectorAll('[data-card]')].map(c =>
      c.getAttribute('data-card'),
    );
    expect(order.slice(0, 2)).toEqual(['decisions', 'issues']);
  });

  it('security layout puts the gate first', async () => {
    signInAs(['dashboard.today.view'], REPORTS_PREMIUM);
    mockApi({ 'GET /dashboards/today': ok(todayRaw({ layout: 'SECURITY', balance: null })), ...cards() });
    render(<TodayScreen />);
    await screen.findAllByTestId('kpi-tile');
    expect(tiles()[0]).toBe('visitors.today');
    expect(screen.getByTestId('today-cards').querySelector('[data-card]')).toHaveAttribute(
      'data-card',
      'gate',
    );
  });

  it('shows plan-locked tiles with a link to the plans', async () => {
    signInAs(REPORTS_TREASURER, REPORTS_STARTER);
    mockApi({
      'GET /dashboards/today': ok(
        todayRaw({
          tiles: [tileRaw()],
          locked: [{ key: 'visitors.today', featureKey: 'visitor.gate_dashboard' }],
        }),
      ),
      ...cards(),
    });
    render(<TodayScreen />);
    await screen.findAllByTestId('kpi-tile');
    const locked = tile('visitors.today');
    expect(locked).toHaveAttribute('data-state', 'LOCKED');
    expect(within(locked).getByText('Not in your plan')).toBeInTheDocument();
    expect(within(locked).getByRole('link')).toHaveAttribute('href', '/admin/settings/subscription');
  });

  it('does not ask for the gate card without the gate dashboard in the plan (bug 10)', async () => {
    signInAs([...REPORTS_TREASURER, 'security.visitors.view'], REPORTS_STARTER);
    const api = mockApi({ 'GET /dashboards/today': ok(todayRaw()), ...cards() });
    render(<TodayScreen />);
    await screen.findAllByTestId('kpi-tile');
    await screen.findByTestId('today-balance');
    expect(api.fn.mock.calls.some(c => String(c[0]).includes('/visitors/summary'))).toBe(false);
  });

  it('shows "Could not load" for a missing balance the member should see (bug 18)', async () => {
    signInAs(REPORTS_TREASURER, REPORTS_PREMIUM);
    const api = mockApi({
      'GET /dashboards/today': [ok(todayRaw({ balance: null })), ok(todayRaw())],
      ...cards(),
    });
    render(<TodayScreen />);
    const card = await screen.findByTestId('today-balance-error');
    expect(within(card).getByText(/Could not load/)).toBeInTheDocument();
    await userEvent.click(within(card).getByRole('button', { name: 'Retry' }));
    expect(await screen.findByTestId('balance-total')).toBeInTheDocument();
    expect(api.fn.mock.calls.filter(c => String(c[0]).includes('/dashboards/today'))).toHaveLength(2);
  });

  it('tiles are not links without kpi drill-down and have no trend without the KPI registry', async () => {
    signInAs(REPORTS_TREASURER, ['accounting.live_society_balance']);
    mockApi({ 'GET /dashboards/today': ok(todayRaw({ balance: null })), ...cards() });
    render(<TodayScreen />);
    await screen.findAllByTestId('kpi-tile');
    expect(within(tile('dues.outstanding')).queryByRole('link')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Trend for/ })).not.toBeInTheDocument();
  });

  it('shows skeletons, then the error with its reference and Try again', async () => {
    signInAs(REPORTS_TREASURER, REPORTS_PREMIUM);
    const api = mockApi({
      'GET /dashboards/today': [err(500, 'INTERNAL_ERROR'), ok(todayRaw({ balance: null }))],
      ...cards(),
    });
    render(<TodayScreen />);
    expect(screen.getAllByTestId('tile-skeleton')).toHaveLength(8);
    expect(await screen.findByText('Today could not be loaded')).toBeInTheDocument();
    expect(screen.getByText('req_test')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await screen.findAllByTestId('kpi-tile');
    expect(api.calls.filter(c => c.path === '/dashboards/today').length).toBe(2);
  });

  it('polls and keeps the figures when a refresh fails', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      signInAs(REPORTS_TREASURER, REPORTS_PREMIUM);
      const api = mockApi({
        'GET /dashboards/today': [
          ok(todayRaw({ balance: null })),
          err(500, 'INTERNAL_ERROR'),
          ok(todayRaw({ balance: null, asOf: '2026-10-30T10:06:11.204Z' })),
        ],
        ...cards(),
      });
      render(<TodayScreen pollMs={1000} />);
      await screen.findAllByTestId('kpi-tile');
      await vi.advanceTimersByTimeAsync(1000);
      expect(await screen.findByTestId('today-stale')).toHaveTextContent(
        'Could not refresh. Showing figures from 15:35.',
      );
      expect(screen.getAllByTestId('kpi-tile')).toHaveLength(8);
      await vi.advanceTimersByTimeAsync(1000);
      await waitFor(() => expect(screen.queryByTestId('today-stale')).not.toBeInTheDocument());
      expect(screen.getByTestId('today-freshness')).toHaveTextContent('15:36');
      expect(api.calls.filter(c => c.path === '/dashboards/today').length).toBe(3);
    } finally {
      vi.useRealTimers();
    }
  });

  it('opens the KPI trend from a tile', async () => {
    signInAs(REPORTS_TREASURER, REPORTS_PREMIUM);
    mockApi({
      'GET /dashboards/today': ok(todayRaw({ balance: null })),
      'GET /dashboards/kpis': ok([kpiRaw()]),
      'GET /dashboards/kpis/dues.outstanding_paise/trend': ok(trendRaw()),
      ...cards(),
    });
    render(<TodayScreen />);
    await screen.findAllByTestId('kpi-tile');
    expect(within(tile('staff.present')).queryByRole('button', { name: /Trend/ })).not.toBeInTheDocument();
    expect(
      within(tile('approvals.pending')).queryByRole('button', { name: /Trend/ }),
    ).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Trend for Outstanding dues' }));
    const drawer = await screen.findByRole('dialog');
    expect(await within(drawer).findByTestId('trend-chart')).toBeInTheDocument();
    expect(within(drawer).getByText('All open invoices (billing summary outstanding).')).toBeInTheDocument();
  });
});

describe('KpiTrendDrawer', () => {
  it('loads 90 days, switches period and building, marks the anomaly', async () => {
    signInAs(REPORTS_TREASURER, REPORTS_PREMIUM);
    const api = mockApi({
      'GET /dashboards/kpis': ok([kpiRaw()]),
      'GET /dashboards/kpis/dues.outstanding_paise/trend': ok(trendRaw()),
      ...cards(),
    });
    const onClose = vi.fn();
    render(<KpiTrendDrawer kpiKey="dues.outstanding_paise" open onClose={onClose} />);
    const drawer = await screen.findByRole('dialog', { name: 'Outstanding dues' });
    await within(drawer).findByTestId('trend-chart');
    const urls = () => api.fn.mock.calls.map(c => String(c[0])).filter(u => u.includes('/trend'));
    expect(urls()[0]).toContain('days=90');
    expect(urls()[0]).not.toContain('dimensionKey');
    expect(within(drawer).getByTestId('anomaly-mark')).toBeInTheDocument();
    expect(within(drawer).getByRole('img').getAttribute('aria-label')).toContain('flagged as unusual');
    // part d's note (placeholder until part d lands) gets the anomaly
    expect(
      within(drawer).getByText('Outstanding dues is ₹4.2 L above its 6-month average'),
    ).toBeInTheDocument();
    expect(within(drawer).getByRole('link', { name: 'Open the report' })).toHaveAttribute(
      'href',
      '/admin/reports/finance.ageing_by_unit?asOf=TODAY',
    );

    await userEvent.click(within(drawer).getByRole('button', { name: '30 days' }));
    await waitFor(() => expect(urls().at(-1)).toContain('days=30'));
    expect(within(drawer).getByRole('button', { name: '30 days' })).toHaveAttribute('aria-pressed', 'true');

    await userEvent.selectOptions(await within(drawer).findByRole('combobox'), 'building:2');
    await waitFor(() => expect(urls().at(-1)).toContain('dimensionKey=building%3A2'));

    await userEvent.click(within(drawer).getByRole('button', { name: 'Close' }));
    expect(onClose).toHaveBeenCalled();
  });

  it('shows the empty trend and the API error with Try again', async () => {
    signInAs(REPORTS_TREASURER, REPORTS_PREMIUM);
    mockApi({
      'GET /dashboards/kpis': ok([kpiRaw({ key: 'issues.open', label: 'Open issues', unit: 'COUNT' })]),
      'GET /dashboards/kpis/issues.open/trend': ok(
        trendRaw({ kpiKey: 'issues.open', points: [], anomaly: null }),
      ),
      'GET /dashboards/kpis/staff.present/trend': err(404, 'KPI_NOT_FOUND'),
      ...cards(),
    });
    const { unmount } = render(<KpiTrendDrawer kpiKey="issues.open" open onClose={() => {}} />);
    expect(await screen.findByText(/No figures for this period yet/)).toBeInTheDocument();
    unmount();
    render(<KpiTrendDrawer kpiKey="staff.present" open onClose={() => {}} />);
    expect(await screen.findByText('This figure is not available to you.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });

  it('offers Building only for KPIs kept per building (bug 9)', async () => {
    signInAs(REPORTS_TREASURER, REPORTS_PREMIUM);
    const api = mockApi({
      'GET /dashboards/kpis': ok([
        kpiRaw({ key: 'collection.today_paise', label: 'Collected today' }),
        kpiRaw({ key: 'visitors.entries', label: 'Visitors', unit: 'COUNT', dimensions: ['building'] }),
      ]),
      'GET /dashboards/kpis/collection.today_paise/trend': ok(trendRaw({ kpiKey: 'collection.today_paise' })),
      'GET /dashboards/kpis/visitors.entries/trend': ok(trendRaw({ kpiKey: 'visitors.entries' })),
      ...cards(),
    });
    const a = render(<KpiTrendDrawer kpiKey="collection.today_paise" open onClose={() => {}} />);
    const drawer = await screen.findByRole('dialog', { name: 'Collected today' });
    await within(drawer).findByTestId('trend-chart');
    expect(within(drawer).queryByRole('combobox')).not.toBeInTheDocument();
    expect(api.fn.mock.calls.some(c => String(c[0]).includes('/buildings'))).toBe(false);
    a.unmount();
    // The API's `dimensions` wins over the fixed list.
    render(<KpiTrendDrawer kpiKey="visitors.entries" open onClose={() => {}} />);
    const d2 = await screen.findByRole('dialog', { name: 'Visitors' });
    expect(await within(d2).findByRole('combobox')).toBeInTheDocument();
  });

  it('renders nothing without the KPI registry in the plan', () => {
    signInAs(REPORTS_TREASURER, []);
    mockApi(cards());
    render(<KpiTrendDrawer kpiKey="issues.open" open onClose={() => {}} />);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});

describe('Live payments card', () => {
  it('shows the latest payments for payment viewers with instant payments', async () => {
    signInAs([...REPORTS_TREASURER], [...REPORTS_PREMIUM, 'payments.instant_payment_to_society_balance']);
    mockApi({ 'GET /dashboards/today': ok(todayRaw({ balance: null })), ...cards() });
    render(<TodayScreen />);
    expect(await screen.findByTestId('live-payment')).toHaveTextContent('A-1203 paid ₹6,809.00');
  });
});
