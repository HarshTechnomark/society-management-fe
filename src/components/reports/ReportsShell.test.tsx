import { render, renderHook, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { isValidElement, type ReactElement, type ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { mockApi, navigationMock, ok, resetAll, router, search } from '@/test/helpers';
import { signInAs } from '@/test/residentsHelpers';
import {
  REPORTS_FACILITY,
  REPORTS_PREMIUM,
  REPORTS_COMMITTEE,
  REPORTS_STARTER,
  REPORTS_TREASURER,
  exportJobRaw,
  reconciliationRaw,
  todayRaw,
} from '@/test/reportsFixtures';
import { visibleAdminNav, activeHref } from '@/components/setup/AdminNav';
import { adminLink } from '@/components/notifications/format';
import { entitlementsStore } from '@/lib/entitlements';
import { ApiError } from '@/lib/apiClient';
import { sampleMe } from '@/test/helpers';
import { mapToday } from '@/services/reportsMappers';
import {
  cellText,
  compactMoney,
  dataAsOf,
  dateText,
  dateTimeText,
  drillHref,
  duration,
  freshnessLabel,
  money,
  orderTiles,
  pauseReasonText,
  reportKeyOf,
  reportsError,
  riskBandOf,
  scheduleWhen,
  tileHref,
  unitValue,
} from './format';
import { useExportJob, useReportsCaps, useScheduleUsage, useToday } from './hooks';
import { ReportsPlanGate } from './ReportsPlanGate';
import { ReportsPlaceholder } from './ReportsPlaceholder';
import { ReportsHubScreen } from './hub/ReportsHubScreen';
import { TodayScreen } from './today/TodayScreen';
import { ReportViewerScreen } from './viewer/ReportViewerScreen';
import { ChecksScreen } from './checks/ChecksScreen';

vi.mock('next/navigation', () => ({
  ...navigationMock(),
  redirect: (url: string) => {
    throw new Error(`NEXT_REDIRECT ${url}`);
  },
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND');
  },
}));

import AdminHome from '@/app/(admin)/admin/page';
import TodayPage from '@/app/(admin)/admin/today/page';
import ReportsPage from '@/app/(admin)/admin/reports/page';
import ChecksPage from '@/app/(admin)/admin/reports/checks/page';
import ReportPage from '@/app/(admin)/admin/reports/[reportKey]/page';

beforeEach(() => resetAll());

type GateProps = {
  title: string;
  view?: string | string[];
  feature?: string | readonly string[] | null;
  children: ReactNode;
};
type Gate = ReactElement<GateProps>;
/** The screen inside the gate (unwrapping `<Suspense>`). */
const inner = (g: Gate): ReactElement => {
  const c = g.props.children as ReactElement<{ children?: ReactNode }>;
  return isValidElement(c.props.children) ? (c.props.children as ReactElement) : c;
};

describe('plan gate', () => {
  it('needs every view key, then any feature (read mode); null skips the plan', async () => {
    signInAs(['dashboard.today.view'], []);
    const a = render(
      <ReportsPlanGate>
        <p>inside</p>
      </ReportsPlanGate>,
    );
    expect(await screen.findByText('You do not have access')).toBeInTheDocument();
    a.unmount();
    signInAs(['reports.reports.view'], ['reports.async_exports']);
    const b = render(
      <ReportsPlanGate>
        <p>inside</p>
      </ReportsPlanGate>,
    );
    expect(await screen.findByText(/Reports is not (part of|available in) your/)).toBeInTheDocument();
    b.unmount();
    signInAs(['reports.reports.view'], ['reports.standard_operations_reports']);
    const c = render(
      <ReportsPlanGate>
        <p>inside</p>
      </ReportsPlanGate>,
    );
    expect(await screen.findByText('inside')).toBeInTheDocument();
    c.unmount();
    signInAs(['reports.reports.view'], REPORTS_PREMIUM);
    const d = render(
      <ReportsPlanGate title="Checks" view={['reports.reports.view', 'finance.accounts.view']} feature={null}>
        <p>inside</p>
      </ReportsPlanGate>,
    );
    expect(await screen.findByText('You do not have access')).toBeInTheDocument();
    d.unmount();
    signInAs(['dashboard.today.view'], []);
    render(
      <ReportsPlanGate title="Today" view="dashboard.today.view" feature={null}>
        <p>today</p>
      </ReportsPlanGate>,
    );
    expect(await screen.findByText('today')).toBeInTheDocument();
  });

  it('keeps the stand-in with its owner part', () => {
    render(<ReportsPlaceholder title="Checks" spec="11.5" part="d" />);
    expect(screen.getByTestId('reports-placeholder')).toHaveAttribute('data-part', 'd');
  });
});

describe('route pages', () => {
  it('sends /admin to Today', () => {
    expect(() => AdminHome()).toThrow('NEXT_REDIRECT /admin/today');
  });

  it('gates Today without a plan key and keeps the landing cards', () => {
    const g = TodayPage() as Gate;
    expect(g.props).toMatchObject({ view: 'dashboard.today.view', feature: null });
    expect(inner(g).type).toBe(TodayScreen);
  });

  it('gates the hub, the viewer and checks', async () => {
    const hub = ReportsPage() as Gate;
    expect(hub.props.view).toBeUndefined(); // defaults: reports.reports.view + any report set
    expect(inner(hub).type).toBe(ReportsHubScreen);
    const checks = ChecksPage() as Gate;
    expect(checks.props).toMatchObject({
      view: ['reports.reports.view', 'finance.accounts.view'],
      feature: null,
    });
    expect(checks.props.children).toEqual(<ChecksScreen />);
    const viewer = (await ReportPage({
      params: Promise.resolve({ reportKey: 'finance.defaulters' }),
    })) as Gate;
    expect(inner(viewer).type).toBe(ReportViewerScreen);
    expect(inner(viewer).props).toEqual({ reportKey: 'finance.defaulters' });
    await expect(ReportPage({ params: Promise.resolve({ reportKey: 'Finance;drop' }) })).rejects.toThrow(
      'NEXT_NOT_FOUND',
    );
  });

  it('renders the part b viewer and the part d Checks screen', async () => {
    signInAs(REPORTS_TREASURER, REPORTS_PREMIUM);
    // Part b landed: the viewer is real (its own tests: viewer/Viewer.test.tsx).
    const a = render(<ReportViewerScreen reportKey="finance.defaulters" />);
    expect(screen.queryByTestId('reports-placeholder')).not.toBeInTheDocument();
    a.unmount();
    mockApi({ 'GET /reports/reconciliation': ok(reconciliationRaw()) });
    render(<ChecksScreen />);
    expect(await screen.findByText('All checks agree.')).toBeInTheDocument();
    expect(screen.queryByTestId('reports-placeholder')).not.toBeInTheDocument();
  });
});

describe('reports hub shell', () => {
  it('shows tabs by plan and permission, opens Checks as a route and the committee pack drawer', async () => {
    signInAs(REPORTS_TREASURER, REPORTS_PREMIUM);
    mockApi({
      'GET /reports/exports': ok([], 'OK', { pagination: { page: 1, limit: 50, total: 0, totalPages: 1 } }),
      'GET /reports/schedules': ok([]),
      'GET /roles': ok([]),
    });
    render(<ReportsHubScreen />);
    const tabs = screen.getByRole('tablist', { name: 'Reports' });
    expect(
      within(tabs)
        .getAllByRole('tab')
        .map(t => t.textContent),
    ).toEqual(['Reports', 'Saved', 'Scheduled', 'Checks']);
    // Parts b (overview + catalogue) and c (exports) landed: no placeholders left on Overview.
    expect(screen.getByRole('heading', { name: 'All reports' })).toBeInTheDocument();
    expect(screen.queryByTestId('reports-placeholder')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'My exports' })).toBeInTheDocument(); // part c
    await userEvent.click(within(tabs).getByRole('tab', { name: 'Scheduled' }));
    expect(screen.queryByTestId('reports-placeholder')).not.toBeInTheDocument();
    expect(await screen.findByText('No scheduled reports yet')).toBeInTheDocument(); // part c
    await userEvent.click(within(tabs).getByRole('tab', { name: 'Checks' }));
    expect(router.push).toHaveBeenCalledWith('/admin/reports/checks');
    await userEvent.click(screen.getByRole('button', { name: 'Committee pack' }));
    expect(screen.getByRole('dialog', { name: 'Committee pack' })).toBeInTheDocument();
  });

  it('has no tabs and no committee pack for a Starter committee member, and opens ?export=', async () => {
    search.current = new URLSearchParams('export=rx_01JB3K9X7QH2&tab=saved');
    signInAs(REPORTS_COMMITTEE, REPORTS_STARTER);
    mockApi({ 'GET /reports/exports': ok([exportJobRaw()]) });
    render(<ReportsHubScreen />);
    expect(screen.queryByRole('tablist')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Committee pack' })).not.toBeInTheDocument();
    expect(await screen.findByTestId('export-job')).toHaveAttribute('aria-current', 'true'); // part c
  });
});

describe('reports hub deep links', () => {
  it('opens the Scheduled tab from ?tab=scheduled, also when the address changes on an open hub', async () => {
    signInAs(REPORTS_TREASURER, REPORTS_PREMIUM);
    mockApi({
      'GET /reports/exports': ok([], 'OK', { pagination: { page: 1, limit: 50, total: 0, totalPages: 1 } }),
      'GET /reports/schedules': ok([]),
      'GET /roles': ok([]),
    });
    search.current = new URLSearchParams('tab=scheduled');
    const a = render(<ReportsHubScreen />);
    expect(await screen.findByText('No scheduled reports yet')).toBeInTheDocument();
    a.unmount();
    search.current = new URLSearchParams();
    const b = render(<ReportsHubScreen />);
    const tabs = screen.getByRole('tablist', { name: 'Reports' });
    await userEvent.click(within(tabs).getByRole('tab', { name: 'Saved' }));
    expect(router.replace).toHaveBeenLastCalledWith('/admin/reports?tab=saved', { scroll: false });
    // The bell opens /admin/reports?tab=scheduled while the hub shows Saved.
    search.current = new URLSearchParams('tab=scheduled');
    b.rerender(<ReportsHubScreen />);
    expect(await screen.findByText('No scheduled reports yet')).toBeInTheDocument();
  });

  it('ignores ?pack=1 when the Committee pack button is hidden', () => {
    search.current = new URLSearchParams('pack=1');
    signInAs(REPORTS_COMMITTEE, REPORTS_PREMIUM);
    mockApi({ 'GET /reports/exports': ok([]) });
    render(<ReportsHubScreen />);
    expect(screen.queryByRole('button', { name: 'Committee pack' })).not.toBeInTheDocument();
    expect(screen.queryByRole('dialog', { name: 'Committee pack' })).not.toBeInTheDocument();
  });
});

describe('navigation and deep links', () => {
  it('lists Today for every role and Reports with a report set in the plan', () => {
    signInAs(REPORTS_FACILITY, REPORTS_STARTER);
    entitlementsStore.set(null);
    const me = sampleMe({ permissions: REPORTS_FACILITY, features: REPORTS_STARTER });
    const overview = visibleAdminNav(me).find(g => g.title === 'Overview');
    expect(overview?.items.map(i => i.href)).toEqual(['/admin/today', '/admin/reports']);
    signInAs(REPORTS_FACILITY, ['reports.kpi_registry']);
    const noSets = sampleMe({ permissions: REPORTS_FACILITY, features: ['reports.kpi_registry'] });
    expect(
      visibleAdminNav(noSets)
        .find(g => g.title === 'Overview')
        ?.items.map(i => i.label),
    ).toEqual(['Today']);
    expect(activeHref('/admin/reports/finance.defaulters')).toBe('/admin/reports');
    expect(activeHref('/admin/reports/checks')).toBe('/admin/reports');
    expect(activeHref('/admin/accounts/reports')).toBe('/admin/accounts/reports');
  });

  it('maps the module 24 notification links', () => {
    expect(adminLink('/reports/exports/rx_01JB3K9X7QH2')).toBe('/admin/reports?export=rx_01JB3K9X7QH2');
    expect(adminLink('/reports/checks')).toBe('/admin/reports/checks');
    expect(adminLink('/reports?tab=scheduled')).toBe('/admin/reports?tab=scheduled');
    expect(adminLink('/reports/schedules')).toBe('/admin/reports?tab=scheduled');
    expect(adminLink('/today')).toBe('/admin/today');
  });
});

describe('format helpers', () => {
  it('formats paise exactly, compact tiles, units and durations', () => {
    expect(money(12345650)).toBe('₹1,23,456.50');
    expect(money(-5)).toBe('-₹0.05');
    expect(money(null)).toBe('-');
    expect(compactMoney(123640900)).toBe('₹12.4 L');
    expect(compactMoney(1_500_000_000)).toBe('₹1.5 Cr');
    expect(compactMoney(8_550_000)).toBe('₹85.5 K');
    expect(compactMoney(95_000)).toBe('₹950');
    expect(unitValue('85.0', 'PERCENT')).toBe('85.0%');
    expect(unitValue(8450, 'BASIS_POINTS')).toBe('84.5%');
    expect(unitValue(1234, 'COUNT')).toBe('1,234');
    expect(unitValue(null, 'PAISE')).toBe('-');
    expect(duration(130)).toBe('2 h 10 m');
    expect(duration(45)).toBe('45 m');
    expect(duration(1500)).toBe('1 d 1 h');
  });

  it('shows dates in the society time zone and the freshness label', () => {
    expect(dateText('2026-10-30')).toBe('30 Oct 2026');
    expect(dateTimeText('2026-10-30T04:35:11.204Z')).toBe('30 Oct 2026 10:05');
    expect(dateTimeText('2026-10-30T19:00:00.000Z')).toBe('31 Oct 2026 00:30');
    expect(dataAsOf('2026-10-30T04:35:11.204Z')).toBe('Data as of 30 Oct 2026 10:05 (Asia/Kolkata)');
    expect(freshnessLabel({ mode: 'LIVE', cachedAt: null, lagSeconds: null })).toBe('Live');
    expect(freshnessLabel({ mode: 'CACHED', cachedAt: '2026-10-30T04:34:40.000Z', lagSeconds: 120 })).toBe(
      'Cached 10:04 (about 2 min behind)',
    );
  });

  it('formats cells by column type', () => {
    expect(cellText(1200000, 'MONEY')).toBe('₹12,000.00');
    expect(cellText('84.5', 'PCT')).toBe('84.5%');
    expect(cellText('2026-07-27', 'DATE')).toBe('27 Jul 2026');
    expect(cellText(130, 'DURATION')).toBe('2 h 10 m');
    expect(cellText('DUE_SOON', 'ENUM')).toBe('Due soon');
    expect(cellText('UPI', 'ENUM')).toBe('UPI');
    expect(cellText('98XXXXX111', 'PHONE')).toBe('98XXXXX111');
    expect(cellText(null, 'TEXT')).toBe('-');
  });

  it('builds drill links and never leaves the app', () => {
    expect(
      drillHref({ type: 'REPORT', reportKey: 'finance.ageing_by_unit', params: { unitId: 101, x: null } }),
    ).toBe('/admin/reports/finance.ageing_by_unit?unitId=101');
    expect(drillHref({ type: 'ROUTE', route: '/money?tab=balance' })).toBe('/admin/accounts?tab=balance');
    expect(drillHref({ type: 'ROUTE', route: '/issues' })).toBe('/admin/issues');
    expect(drillHref({ type: 'ROUTE', route: '//evil.test' })).toBeNull();
    expect(drillHref({ type: 'ROUTE', route: 'https://evil.test' })).toBeNull();
    const t = mapToday(todayRaw());
    expect(tileHref(t.tiles.find(x => x.key === 'staff.present')!)).toBeNull();
  });

  it('orders tiles by layout and words schedules, risk bands and pause reasons', () => {
    const t = mapToday(todayRaw());
    expect(
      orderTiles(t.tiles, 'CHAIRMAN')
        .slice(0, 2)
        .map(x => x.key),
    ).toEqual(['approvals.pending', 'issues.open']);
    expect(orderTiles(t.tiles, 'SECURITY')[0].key).toBe('visitors.today');
    expect(scheduleWhen({ frequency: 'WEEKLY', dayOfWeek: 1, dayOfMonth: null, timeOfDay: '09:00' })).toBe(
      'Every Monday 09:00',
    );
    expect(scheduleWhen({ frequency: 'MONTHLY', dayOfWeek: null, dayOfMonth: 2, timeOfDay: '07:30' })).toBe(
      'Every month on the 2nd 07:30',
    );
    expect(scheduleWhen({ frequency: 'DAILY', dayOfWeek: null, dayOfMonth: null, timeOfDay: '06:00' })).toBe(
      'Every day 06:00',
    );
    expect([riskBandOf(70), riskBandOf(69), riskBandOf(39)]).toEqual(['HIGH', 'MEDIUM', 'LOW']);
    expect(pauseReasonText('OWNER_LOST')).toMatch(/lost access/);
    expect(reportKeyOf('finance.defaulters')).toBe('finance.defaulters');
    expect(reportKeyOf('finance')).toBeNull();
  });

  it('turns section 12 errors into plain text', () => {
    expect(reportsError(new ApiError(504, 'REPORT_TIMEOUT', 'x'))).toBe(
      'This is taking too long. Narrow the date range.',
    );
    expect(
      reportsError(
        new ApiError(422, 'EXPORT_TOO_LARGE', 'x', [{ field: 'format', message: 'fits', format: 'CSV' }]),
      ),
    ).toMatch(/CSV would fit\.$/);
    expect(
      reportsError(
        new ApiError(400, 'VALIDATION_FAILED', 'x', [{ field: 'minAmountPaise', message: 'too big' }]),
      ),
    ).toBe('Min amount: too big.');
    expect(reportsError(new ApiError(418, 'ODD', 'Server words'))).toBe('Server words');
  });
});

describe('hooks', () => {
  it('derives caps for a Premium treasurer and a Starter committee member', () => {
    signInAs(REPORTS_TREASURER, REPORTS_PREMIUM);
    const t = renderHook(() => useReportsCaps()).result.current;
    expect(t.exports).toEqual({ read: true, start: true, unmasked: true });
    expect(t.saved).toMatchObject({ read: true, create: true, share: true, columns: true });
    expect(t.schedules.edit).toBe(true);
    expect(t.checks.read).toBe(true);
    expect(t.pack.generate).toBe(true);
    expect(t.reports.security).toBe(true); // the set key only; per-report `requires` is the catalogue's job
    signInAs(REPORTS_COMMITTEE, REPORTS_STARTER);
    const a = renderHook(() => useReportsCaps()).result.current;
    expect(a.reports).toMatchObject({ read: true, finance: true, security: false });
    expect(a.exports.start).toBe(false);
    expect(a.saved.read).toBe(false);
    expect(a.schedules.read).toBe(false);
    expect(a.checks.read).toBe(false);
    expect(a.today).toMatchObject({ read: true, reportIssue: true, newNotice: true });
  });

  it('reads the schedule usage meter from the entitlements snapshot', () => {
    entitlementsStore.set({
      planCode: 'PREMIUM',
      status: 'ACTIVE',
      generation: 1,
      features: REPORTS_PREMIUM,
      readOnlyFeatures: [],
      flags: {},
      limits: { 'limit.scheduled_reports': { limit: 20, used: 7 } },
    });
    expect(renderHook(() => useScheduleUsage()).result.current).toEqual({ used: 7, limit: 20 });
  });

  it('polls Today and keeps the last good answer when a refresh fails', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const api = mockApi({
        'GET /dashboards/today': [
          ok(todayRaw()),
          { status: 500, code: 'INTERNAL_ERROR' },
          ok(todayRaw({ layout: 'CHAIRMAN' })),
        ],
      });
      const { result } = renderHook(() => useToday(1000));
      await waitFor(() => expect(result.current.data?.layout).toBe('TREASURER'));
      await vi.advanceTimersByTimeAsync(1000);
      await waitFor(() => expect(result.current.error).toBeTruthy());
      expect(result.current.data?.layout).toBe('TREASURER');
      await vi.advanceTimersByTimeAsync(1000);
      await waitFor(() => expect(result.current.data?.layout).toBe('CHAIRMAN'));
      expect(api.calls.length).toBe(3);
    } finally {
      vi.useRealTimers();
    }
  });

  it('polls an export job while it runs and stops when it is done', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const api = mockApi({
        'GET /reports/exports/rx_1': [
          ok(exportJobRaw({ jobId: 'rx_1', status: 'RUNNING', progressPct: 40 })),
          ok(exportJobRaw({ jobId: 'rx_1', status: 'DONE' })),
        ],
      });
      const { result } = renderHook(() => useExportJob('rx_1', 100));
      await waitFor(() => expect(result.current.data?.progressPct).toBe(40));
      await vi.advanceTimersByTimeAsync(100);
      await waitFor(() => expect(result.current.data?.status).toBe('DONE'));
      const n = api.calls.length;
      await vi.advanceTimersByTimeAsync(500);
      expect(api.calls.length).toBe(n);
    } finally {
      vi.useRealTimers();
    }
  });
});
