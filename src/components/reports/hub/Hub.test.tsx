import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { err, mockApi, navigationMock, ok, resetAll } from '@/test/helpers';
import { signInAs } from '@/test/residentsHelpers';
import {
  REPORTS_COMMITTEE,
  REPORTS_PREMIUM,
  REPORTS_STARTER,
  REPORTS_TREASURER,
  catalogueRaw,
  kpiRaw,
  runRaw,
} from '@/test/reportsFixtures';
import { mapCatalogue } from '@/services/reportsMappers';
import { CatalogueTab, planName, visibleGroups } from './CatalogueTab';
import { ReportsOverview, monthLabel } from './ReportsOverview';

vi.mock('next/navigation', () => navigationMock());

beforeEach(() => resetAll());

const groupTitles = () => screen.getAllByRole('heading', { level: 3 }).map(h => h.textContent);

describe('catalogue', () => {
  it('groups reports in spec order with locks, delegated badges, links and the committee pack', async () => {
    signInAs(REPORTS_TREASURER, REPORTS_PREMIUM);
    mockApi({ 'GET /reports/catalogue': ok(catalogueRaw()) });
    const pack = vi.fn();
    render(<CatalogueTab onCommitteePack={pack} />);
    expect(screen.getByLabelText('Loading reports')).toBeInTheDocument();
    await screen.findByText('Defaulters');
    expect(groupTitles()).toEqual(['Finance', 'Operations', 'Security', 'Advanced']);
    expect(screen.getByRole('link', { name: /Defaulters/ })).toHaveAttribute(
      'href',
      '/admin/reports/finance.defaulters',
    );
    // Delegated module 13 statement.
    const tb = screen.getByRole('link', { name: /Trial balance/ });
    expect(within(tb).getByText('From Accounts')).toBeInTheDocument();
    // Plan-locked: no link, a lock with the plan name (subscription.view holder).
    const locked = screen.getByTestId('locked-report');
    expect(within(locked).getByText('Visitor log')).toBeInTheDocument();
    expect(within(locked).getByText('Standard plan')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Visitor log/ })).not.toBeInTheDocument();
    // PDF-only report opens the committee pack drawer.
    await userEvent.click(screen.getByRole('button', { name: /Monthly committee pack/ }));
    expect(pack).toHaveBeenCalled();
  });

  it('searches by name and description and shows "No match"', async () => {
    signInAs(REPORTS_TREASURER, REPORTS_PREMIUM);
    mockApi({ 'GET /reports/catalogue': ok(catalogueRaw()) });
    render(<CatalogueTab />);
    await screen.findByText('Defaulters');
    await userEvent.type(screen.getByRole('searchbox', { name: 'Search reports' }), 'sla');
    expect(screen.getByText('Helpdesk and SLA')).toBeInTheDocument();
    expect(screen.queryByText('Defaulters')).not.toBeInTheDocument();
    expect(groupTitles()).toEqual(['Operations']);
    await userEvent.clear(screen.getByRole('searchbox'));
    await userEvent.type(screen.getByRole('searchbox'), 'zzz');
    expect(screen.getByText('No match')).toBeInTheDocument();
  });

  it('hides locked reports without subscription.view and the PDF-only report without the drawer', async () => {
    signInAs(REPORTS_COMMITTEE, REPORTS_PREMIUM);
    mockApi({ 'GET /reports/catalogue': ok(catalogueRaw()) });
    render(<CatalogueTab />);
    await screen.findByText('Defaulters');
    expect(screen.queryByText('Visitor log')).not.toBeInTheDocument();
    expect(screen.queryByText('Monthly committee pack')).not.toBeInTheDocument();
    expect(groupTitles()).toEqual(['Finance', 'Operations']);
  });

  it('shows the error with its reference and retries', async () => {
    signInAs(REPORTS_TREASURER, REPORTS_PREMIUM);
    const api = mockApi({
      'GET /reports/catalogue': [err(500, 'INTERNAL_ERROR'), ok(catalogueRaw())],
    });
    render(<CatalogueTab />);
    expect(await screen.findByText('Could not load the reports')).toBeInTheDocument();
    expect(screen.getByText('req_test')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await screen.findByText('Defaulters');
    expect(api.calls.filter(c => c.path === '/reports/catalogue')).toHaveLength(2);
  });

  it('visibleGroups and planName', () => {
    const groups = mapCatalogue({ groups: [...catalogueRaw().groups].reverse() });
    expect(visibleGroups(groups, '', true, true).map(g => g.group)).toEqual([
      'finance',
      'operations',
      'security',
      'advanced',
    ]);
    expect(visibleGroups(groups, '', false, false).map(g => g.group)).toEqual(['finance', 'operations']);
    expect(planName('PREMIUM')).toBe('Premium plan');
    expect(planName(null)).toBe('a higher plan');
    expect(monthLabel('2026-04')).toBe('Apr 2026');
    expect(monthLabel('chargeHead')).toBe('chargeHead');
  });
});

const collectionRun = runRaw({
  reportKey: 'finance.collection_summary',
  columns: [],
  rows: [
    {
      group: '2026-09',
      collectedPaise: 25000000,
      drill: {
        reportKey: 'finance.payments_register',
        params: { preset: 'CUSTOM', from: '2026-09-01', to: '2026-09-30' },
      },
    },
    { group: '2026-10', collectedPaise: 12000000 },
  ],
  totals: {},
});
const ageingRun = runRaw({
  reportKey: 'finance.ageing_by_unit',
  rows: [],
  totals: { d1_30Paise: 4210000, d31_60Paise: 1000000, d61_90Paise: 0, d91PlusPaise: 2390000 },
});
const expenseRun = runRaw({
  reportKey: 'finance.expense_by_head',
  rows: [{ headCode: '5100', headName: 'Security', amountPaise: 54000000 }],
  totals: { expenseCount: 12, amountPaise: 81000000 },
});

const overviewApi = (over: Record<string, ReturnType<typeof ok>> = {}) =>
  mockApi({
    'GET /dashboards/kpis': ok([
      kpiRaw({ key: 'collection.month_efficiency_bp', label: 'x', unit: 'BASIS_POINTS', value: 8450 }),
      kpiRaw(),
      kpiRaw({ key: 'dues.overdue_flats', unit: 'COUNT', value: 14 }),
    ]),
    'GET /reports/finance.collection_summary/run': ok(collectionRun),
    'GET /reports/finance.ageing_by_unit/run': ok(ageingRun),
    'GET /reports/finance.expense_by_head/run': ok(expenseRun),
    ...over,
  });

describe('overview', () => {
  it('shows the four KPIs and three charts with drill links', async () => {
    signInAs(REPORTS_TREASURER, REPORTS_PREMIUM);
    overviewApi();
    render(<ReportsOverview />);
    await waitFor(() => expect(screen.getAllByTestId('overview-kpi')).toHaveLength(4));
    const kpis = screen.getAllByTestId('overview-kpi').map(k => k.textContent);
    expect(kpis).toEqual([
      'Collection efficiency84.5%',
      'Outstanding₹1.8 L',
      'Defaulters14',
      'Spent this FY₹8.1 L',
    ]);
    expect(screen.getByRole('link', { name: /Outstanding/ })).toHaveAttribute(
      'href',
      '/admin/reports/finance.ageing_by_unit?asOf=TODAY',
    );
    const collected = screen.getByRole('list', { name: 'Maintenance collected' });
    expect(within(collected).getByRole('link', { name: /Sep 2026/ })).toHaveAttribute(
      'href',
      '/admin/reports/finance.payments_register?preset=CUSTOM&from=2026-09-01&to=2026-09-30',
    );
    expect(within(collected).getByRole('link', { name: /Oct 2026/ })).toHaveAttribute(
      'href',
      '/admin/reports/finance.collection_summary?preset=THIS_FY',
    );
    const age = screen.getByRole('list', { name: 'Overdue by age' });
    expect(
      within(age)
        .getAllByRole('link')
        .map(l => l.textContent),
    ).toEqual(['1 to 30 days₹42.1 K', '31 to 60 days₹10 K', '61 to 90 days₹0', 'Over 90 days₹23.9 K']);
    expect(within(age).getByRole('link', { name: /Over 90/ })).toHaveAttribute(
      'href',
      '/admin/reports/finance.ageing_by_unit?sortBy=d91PlusPaise&sortDir=DESC',
    );
    expect(
      within(screen.getByRole('list', { name: 'Where the money went' })).getByText('Security'),
    ).toBeInTheDocument();
  });

  it('hides a chart the plan or role does not allow and offers retry on other errors', async () => {
    signInAs(REPORTS_TREASURER, REPORTS_STARTER);
    overviewApi({
      'GET /reports/finance.collection_summary/run': err(402, 'FEATURE_NOT_IN_PLAN'),
      'GET /reports/finance.expense_by_head/run': err(504, 'REPORT_TIMEOUT'),
    });
    render(<ReportsOverview />);
    await screen.findByRole('list', { name: 'Overdue by age' });
    expect(screen.queryByText('Maintenance collected')).not.toBeInTheDocument();
    expect(await screen.findByText(/This is taking too long/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });

  it('renders nothing without a report set or KPIs', () => {
    signInAs(['dashboard.today.view', 'reports.reports.view'], []);
    const { container } = render(<ReportsOverview />);
    expect(container).toBeEmptyDOMElement();
  });
});
