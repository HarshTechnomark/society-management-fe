import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { err, mockApi, navigationMock, ok, resetAll, router, search } from '@/test/helpers';
import { signInAs } from '@/test/residentsHelpers';
import {
  REPORTS_COMMITTEE,
  REPORTS_PREMIUM,
  REPORTS_TREASURER,
  catalogueRaw,
  definitionRaw,
  runRaw,
} from '@/test/reportsFixtures';
import { ToastProvider } from '@/components/ui/Toast';
import {
  ReportViewerScreen,
  isOwnColumnsView,
  missingRequired,
  periodText,
  viewErrors,
} from './ReportViewerScreen';
import {
  fyOptions,
  paiseToRupees,
  parseView,
  rowLinks,
  runQueryOf,
  rupeesToPaise,
  setupOf,
  fillRoute,
  todayIn,
  totalChip,
} from './viewState';
import { enumOptions } from './FilterFields';
import { cellText, enumLabel, plural } from '../format';
import { filterLabel, mapDefinition } from '@/services/reportsMappers';

vi.mock('next/navigation', () => navigationMock());

beforeEach(() => resetAll());
afterEach(() => vi.unstubAllGlobals());

const DEF = 'GET /reports/finance.defaulters';
const RUN = 'GET /reports/finance.defaulters/run';

/** Query strings of every run call, in order. */
const runQueries = (fn: { mock: { calls: unknown[][] } }, key = 'finance.defaulters') =>
  fn.mock.calls
    .map(c => new URL(String(c[0])))
    .filter(u => u.pathname.endsWith(`/reports/${key}/run`))
    .map(u => Object.fromEntries(u.searchParams));

const phone = (on: boolean) =>
  vi.stubGlobal(
    'matchMedia',
    vi.fn(() => ({ matches: on, addEventListener: vi.fn(), removeEventListener: vi.fn() })),
  );

describe('report viewer', () => {
  it('shows the result with data-as-of, freshness, totals, masking note, drill links and actions', async () => {
    signInAs(REPORTS_TREASURER, REPORTS_PREMIUM);
    const api = mockApi({ [DEF]: ok(definitionRaw()), [RUN]: ok(runRaw()) });
    render(<ReportViewerScreen reportKey="finance.defaulters" />);
    expect(screen.getByLabelText('Loading report')).toBeInTheDocument();
    expect(await screen.findByText('Rajesh Mehta')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Defaulters');
    expect(screen.getByText('Data as of 30 Oct 2026 15:35 (Asia/Kolkata)')).toBeInTheDocument();
    expect(screen.getByText('Cached 15:34')).toBeInTheDocument();
    expect(screen.getAllByTestId('total-chip').map(c => c.textContent)).toEqual([
      'Flats 3',
      'Overdue ₹23,900.00',
    ]);
    expect(screen.getByTestId('mask-note')).toHaveTextContent('Exports hide phone numbers');
    expect(screen.getByText('98XXXXX111')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open A-101' })).toHaveAttribute(
      'href',
      '/admin/reports/finance.ageing_by_unit?unitId=101',
    );
    // Sort arrows only on whitelisted columns; the default sort is marked.
    const table = screen.getByRole('table', { name: 'Defaulters' });
    expect(within(table).getByRole('button', { name: /Overdue/ })).toBeInTheDocument();
    expect(within(table).queryByRole('button', { name: /Owner/ })).not.toBeInTheDocument();
    expect(within(table).getByRole('columnheader', { name: /Overdue/ })).toHaveAttribute(
      'aria-sort',
      'descending',
    );
    // Part c slots and the module 11 reminder.
    for (const name of ['Export', 'Save report', 'Columns', 'Schedule', 'Remind all listed'])
      expect(screen.getByRole('button', { name })).toBeInTheDocument();
    // Filters show the definition defaults without sending them.
    expect(screen.getByLabelText('Min days overdue')).toHaveValue(90);
    expect(screen.getByLabelText('Min amount (₹)')).toHaveValue('5000');
    expect(runQueries(api.fn)[0]).toEqual({ page: '1', limit: '20' });
  });

  it('reruns 400 ms after a filter change and keeps the URL in sync', async () => {
    signInAs(REPORTS_TREASURER, REPORTS_PREMIUM);
    const api = mockApi({ [DEF]: ok(definitionRaw()), [RUN]: ok(runRaw()) });
    render(<ReportViewerScreen reportKey="finance.defaulters" />);
    await screen.findByText('Rajesh Mehta');
    const amount = screen.getByLabelText('Min amount (₹)');
    await userEvent.clear(amount);
    await userEvent.type(amount, '3000');
    await waitFor(() =>
      expect(runQueries(api.fn).at(-1)).toEqual({ page: '1', limit: '20', minAmountPaise: '300000' }),
    );
    // Debounced: one run for the whole typing, not one per key.
    expect(runQueries(api.fn)).toHaveLength(2);
    expect(router.replace).toHaveBeenLastCalledWith(
      '/admin/reports/finance.defaulters?minAmountPaise=300000',
      {
        scroll: false,
      },
    );
    await userEvent.type(amount, 'x');
    expect(await screen.findByText(/Enter an amount in rupees/)).toBeInTheDocument();
  });

  it('sorts by whitelisted columns and pages by 20', async () => {
    signInAs(REPORTS_TREASURER, REPORTS_PREMIUM);
    const api = mockApi({
      [DEF]: ok(definitionRaw()),
      [RUN]: ok(runRaw({ pagination: { page: 1, limit: 20, total: 45, totalPages: 3 } })),
    });
    render(<ReportViewerScreen reportKey="finance.defaulters" />);
    await screen.findByText('Rajesh Mehta');
    expect(screen.getByText('1 to 20 of 45')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /Overdue/ }));
    await waitFor(() =>
      expect(runQueries(api.fn).at(-1)).toMatchObject({ sortBy: 'overduePaise', sortDir: 'ASC' }),
    );
    await screen.findByText('Rajesh Mehta');
    await userEvent.click(screen.getByRole('button', { name: 'Next' }));
    await waitFor(() =>
      expect(runQueries(api.fn).at(-1)).toMatchObject({ page: '2', sortBy: 'overduePaise' }),
    );
    expect(router.replace).toHaveBeenLastCalledWith(
      '/admin/reports/finance.defaulters?sortBy=overduePaise&sortDir=ASC&page=2',
      { scroll: false },
    );
  });

  it('opens a drill link or saved report from the URL', async () => {
    search.current = new URLSearchParams('unitId=101&savedReportId=31&sortBy=daysOverdue&sortDir=DESC');
    signInAs(REPORTS_TREASURER, REPORTS_PREMIUM);
    const api = mockApi({
      [DEF]: ok(definitionRaw()),
      [RUN]: ok(runRaw()),
      'GET /reports/saved/31': ok({
        id: 31,
        name: 'Big defaulters',
        reportKey: 'finance.defaulters',
        isMine: true,
      }),
    });
    render(<ReportViewerScreen reportKey="finance.defaulters" />);
    expect(await screen.findByText('Saved view: Big defaulters')).toBeInTheDocument();
    expect(runQueries(api.fn)[0]).toEqual({
      unitId: '101',
      savedReportId: '31',
      sortBy: 'daysOverdue',
      sortDir: 'DESC',
      page: '1',
      limit: '20',
    });
    expect(router.replace).not.toHaveBeenCalled();
  });

  it('uses date presets, checks a custom range and shows the resolved period', async () => {
    signInAs(REPORTS_TREASURER, REPORTS_PREMIUM);
    const def = definitionRaw({
      key: 'finance.payments_register',
      dateMode: 'RANGE',
      presets: ['TODAY', 'THIS_MONTH', 'LAST_MONTH', 'THIS_FY', 'CUSTOM'],
      defaultPreset: 'THIS_MONTH',
      filters: [{ name: 'method', type: 'ENUM', enum: ['UPI', 'CASH', 'BANK_TRANSFER'] }],
      drill: [],
    });
    const api = mockApi({
      'GET /reports/finance.payments_register': ok(def),
      'GET /reports/finance.payments_register/run': ok(
        runRaw({ reportKey: 'finance.payments_register', from: '2026-10-01', to: '2026-10-30' }),
      ),
    });
    render(<ReportViewerScreen reportKey="finance.payments_register" />);
    await screen.findByText('Rajesh Mehta');
    expect(screen.getByText('1 Oct 2026 to 30 Oct 2026')).toBeInTheDocument();
    const range = screen.getByLabelText('Date range');
    expect(range).toHaveValue('THIS_MONTH');
    await userEvent.selectOptions(range, 'LAST_MONTH');
    const q = () => runQueries(api.fn, 'finance.payments_register').at(-1);
    await waitFor(() => expect(q()).toMatchObject({ preset: 'LAST_MONTH' }));
    await userEvent.selectOptions(screen.getByLabelText('Method'), 'BANK_TRANSFER');
    await waitFor(() => expect(q()).toMatchObject({ preset: 'LAST_MONTH', method: 'BANK_TRANSFER' }));
    expect(screen.getByRole('option', { name: 'Bank transfer' })).toBeInTheDocument();
    await userEvent.selectOptions(range, 'CUSTOM');
    expect(screen.getByText('Pick a start date.')).toBeInTheDocument();
    const before = runQueries(api.fn, 'finance.payments_register').length;
    await userEvent.type(screen.getByLabelText('From'), '2026-10-10');
    await userEvent.type(screen.getByLabelText('To'), '2026-10-01');
    expect(screen.getByText('The end date is before the start date.')).toBeInTheDocument();
    await new Promise(r => setTimeout(r, 500));
    expect(runQueries(api.fn, 'finance.payments_register')).toHaveLength(before);
  });

  it('shows the empty, timeout and validation states inside the card', async () => {
    signInAs(REPORTS_TREASURER, REPORTS_PREMIUM);
    mockApi({
      [DEF]: ok(definitionRaw()),
      [RUN]: [ok(runRaw({ rows: [], totals: { flats: 0, overduePaise: 0 } })), err(504, 'REPORT_TIMEOUT')],
    });
    search.current = new URLSearchParams('minDaysOverdue=900');
    render(<ReportViewerScreen reportKey="finance.defaulters" />);
    expect(await screen.findByText('Nothing matches these filters')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Remind all listed' })).not.toBeInTheDocument();
    await userEvent.click(screen.getAllByRole('button', { name: 'Reset filters' })[0]);
    expect(await screen.findByText('This is taking too long. Narrow the date range.')).toBeInTheDocument();
    expect(screen.getByText('req_test')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
    // Filters stay usable.
    expect(screen.getByLabelText('Min days overdue')).toBeInTheDocument();
  });

  it('shows the plan-locked page with the plan name, or "Not available" without subscription.view', async () => {
    signInAs(REPORTS_TREASURER, REPORTS_PREMIUM);
    mockApi({
      'GET /reports/security.visitor_log': err(402, 'FEATURE_NOT_IN_PLAN'),
      'GET /reports/security.visitor_log/run': err(402, 'FEATURE_NOT_IN_PLAN'),
      'GET /reports/catalogue': ok(catalogueRaw()),
    });
    const a = render(<ReportViewerScreen reportKey="security.visitor_log" />);
    expect(
      await screen.findByText('Visitor log needs the Standard plan.', { exact: false }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'See plans' })).toBeInTheDocument();
    a.unmount();
    signInAs(REPORTS_COMMITTEE, REPORTS_PREMIUM);
    render(<ReportViewerScreen reportKey="security.visitor_log" />);
    expect(await screen.findByText('Not available')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'See plans' })).not.toBeInTheDocument();
  });

  it('names the missing feature and plans from the 402 (bug 12)', async () => {
    signInAs(REPORTS_TREASURER, REPORTS_PREMIUM);
    mockApi({
      [DEF]: ok(definitionRaw()),
      [RUN]: err(402, 'FEATURE_NOT_IN_PLAN', [
        { field: 'entitlementKey', message: 'reports.saved_filters_and_views', availableIn: ['PREMIUM'] },
      ]),
      'GET /reports/catalogue': ok(catalogueRaw()),
    });
    render(<ReportViewerScreen reportKey="finance.defaulters" />);
    expect(
      await screen.findByText(/This view uses saved filters and views, part of the Premium plan\./),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Defaulters needs/)).not.toBeInTheDocument();
  });

  it('picks a building by name and keeps its id in the run (bug 6)', async () => {
    signInAs(REPORTS_TREASURER, REPORTS_PREMIUM);
    const api = mockApi({
      [DEF]: ok(definitionRaw()),
      [RUN]: ok(runRaw()),
      'GET /buildings': ok([
        { id: 1, name: 'A wing' },
        { id: 2, name: 'B wing' },
      ]),
    });
    render(<ReportViewerScreen reportKey="finance.defaulters" />);
    await screen.findByText('Rajesh Mehta');
    const building = await screen.findByRole('combobox', { name: 'Building' });
    await screen.findByRole('option', { name: 'B wing' });
    await userEvent.selectOptions(building, '2');
    await waitFor(() => expect(runQueries(api.fn).at(-1)).toMatchObject({ buildingId: '2' }));
  });

  it('shows not found, no access and PDF-only states', async () => {
    signInAs(REPORTS_COMMITTEE, REPORTS_PREMIUM);
    mockApi({
      'GET /reports/finance.nope': err(404, 'REPORT_NOT_FOUND'),
      'GET /reports/finance.nope/run': err(404, 'REPORT_NOT_FOUND'),
      [DEF]: ok(definitionRaw()),
      [RUN]: err(403, 'PERMISSION_DENIED'),
      'GET /reports/advanced.committee_pack': ok(
        definitionRaw({ key: 'advanced.committee_pack', name: 'Monthly committee pack', runnable: false }),
      ),
    });
    const a = render(<ReportViewerScreen reportKey="finance.nope" />);
    expect(await screen.findByText('Not found')).toBeInTheDocument();
    expect(screen.getByText('This report does not exist.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to reports' })).toHaveAttribute('href', '/admin/reports');
    a.unmount();
    const b = render(<ReportViewerScreen reportKey="finance.defaulters" />);
    expect(await screen.findByText('No access to this report')).toBeInTheDocument();
    b.unmount();
    const c = render(<ReportViewerScreen reportKey="advanced.committee_pack" />);
    expect(await screen.findByText('This report is a PDF only')).toBeInTheDocument();
    // The Committee Member cannot open the pack drawer, so no link to it.
    expect(screen.queryByRole('link', { name: 'Open committee pack' })).not.toBeInTheDocument();
    c.unmount();
    signInAs(REPORTS_TREASURER, REPORTS_PREMIUM);
    render(<ReportViewerScreen reportKey="advanced.committee_pack" />);
    expect(await screen.findByText('This report is a PDF only')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open committee pack' })).toHaveAttribute(
      'href',
      '/admin/reports?pack=1',
    );
  });

  it('hides actions without rights, masks the note and skips drill links without drill-down', async () => {
    signInAs(REPORTS_COMMITTEE, ['reports.standard_finance_reports']);
    mockApi({ [DEF]: ok(definitionRaw()), [RUN]: ok(runRaw()) });
    render(<ReportViewerScreen reportKey="finance.defaulters" />);
    await screen.findByText('Rajesh Mehta');
    for (const name of ['Export', 'Save report', 'Columns', 'Schedule', 'Remind all listed'])
      expect(screen.queryByRole('button', { name })).not.toBeInTheDocument();
    expect(screen.getByTestId('mask-note')).toHaveTextContent('Phone numbers and emails are partly hidden.');
    expect(screen.queryByRole('link', { name: 'Open A-101' })).not.toBeInTheDocument();
  });

  it('reminds exactly the listed flats through module 11, never the bulk overdue reminder', async () => {
    search.current = new URLSearchParams('buildingId=3');
    signInAs(REPORTS_TREASURER, REPORTS_PREMIUM);
    const api = mockApi({
      [DEF]: ok(definitionRaw()),
      [RUN]: ok(runRaw({ totals: { flats: 25, overduePaise: 2390000 } })),
      'GET /invoices': [ok([{ id: 11 }, { id: 12 }]), ok([{ id: 21 }]), ok([])],
      'POST /invoices/11/remind': ok({ sentAt: '2026-10-30T10:00:00Z' }),
      'POST /invoices/12/remind': err(409, 'REMINDER_TOO_SOON'),
      'POST /invoices/21/remind': ok({ sentAt: '2026-10-30T10:00:00Z' }),
    });
    render(
      <ToastProvider>
        <ReportViewerScreen reportKey="finance.defaulters" />
      </ToastProvider>,
    );
    await screen.findByText('Rajesh Mehta');
    await userEvent.click(screen.getByRole('button', { name: 'Remind all listed' }));
    expect(screen.getByText('Remind 3 flats?')).toBeInTheDocument();
    expect(screen.getByText(/listed on this page \(other pages are not reminded\)/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Send reminders' }));
    expect(await screen.findByText('Reminders sent to 2 flats (2 bills).')).toBeInTheDocument();
    const units = api.fn.mock.calls
      .map(([u]) => new URL(String(u)))
      .filter(u => u.pathname.endsWith('/invoices'))
      .map(u => u.searchParams.get('unitId'));
    expect(units).toEqual(['101', '204', '302']);
    expect(api.last('POST', '/billing/reminders')).toBeUndefined();
  });

  it('hides "Remind all listed" without the module 11 reminder right', async () => {
    signInAs(
      REPORTS_TREASURER.filter(k => k !== 'finance.billing.edit'),
      REPORTS_PREMIUM,
    );
    mockApi({ [DEF]: ok(definitionRaw()), [RUN]: ok(runRaw()) });
    render(<ReportViewerScreen reportKey="finance.defaulters" />);
    await screen.findByText('Rajesh Mehta');
    expect(screen.queryByRole('button', { name: 'Remind all listed' })).not.toBeInTheDocument();
  });

  it('draws risk scores with RiskBand, delegated notes, warnings and extras', async () => {
    signInAs(REPORTS_TREASURER, REPORTS_PREMIUM);
    mockApi({
      'GET /reports/advanced.default_risk': ok(
        definitionRaw({ key: 'advanced.default_risk', name: 'Default risk by flat', filters: [], drill: [] }),
      ),
      'GET /reports/advanced.default_risk/run': ok(
        runRaw({
          reportKey: 'advanced.default_risk',
          title: 'Default risk by flat',
          columns: [
            { key: 'unitLabel', label: 'Flat', type: 'TEXT' },
            { key: 'score', label: 'Score', type: 'INT' },
          ],
          rows: [{ unitLabel: 'A-101', score: 82, band: 'HIGH' }],
          totals: {},
          warnings: ["Filter 'x' is no longer available"],
          extras: { topCategories: [{ name: 'Plumbing', count: 4 }] },
        }),
      ),
      'GET /reports/finance.trial_balance': ok(definitionRaw({ key: 'finance.trial_balance', filters: [] })),
      'GET /reports/finance.trial_balance/run': ok(runRaw({ reportKey: 'finance.trial_balance' })),
    });
    const a = render(<ReportViewerScreen reportKey="advanced.default_risk" />);
    const cell = await screen.findByText('82');
    expect(cell.closest('[data-testid="risk-band"]')).toHaveTextContent(/82\s*High\s*risk\s*Advisory only/);
    expect(screen.getByText("Filter 'x' is no longer available")).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Top categories' })).toBeInTheDocument();
    expect(screen.getByText('Plumbing')).toBeInTheDocument();
    a.unmount();
    render(<ReportViewerScreen reportKey="finance.trial_balance" />);
    expect(await screen.findByRole('link', { name: 'Open it in Accounts' })).toHaveAttribute(
      'href',
      '/admin/accounts/reports',
    );
  });

  it('asks for the fund before running a fund statement, then runs with it', async () => {
    signInAs(REPORTS_TREASURER, REPORTS_PREMIUM);
    const api = mockApi({
      'GET /reports/finance.fund_statement': ok(
        definitionRaw({
          key: 'finance.fund_statement',
          name: 'Fund statement',
          dateMode: 'RANGE',
          presets: ['THIS_FY'],
          defaultPreset: 'THIS_FY',
          filters: [{ name: 'fundId', type: 'ID', required: true }],
          drill: [],
        }),
      ),
      'GET /accounts/funds': ok([{ id: 7, name: 'Sinking fund', fundType: 'SINKING', status: 'ACTIVE' }]),
      'GET /reports/finance.fund_statement/run': ok(
        runRaw({ reportKey: 'finance.fund_statement', title: 'Fund statement' }),
      ),
    });
    render(<ReportViewerScreen reportKey="finance.fund_statement" />);
    expect(await screen.findByText('Choose a fund to see this report')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Export/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Schedule' })).not.toBeInTheDocument();
    const pick = await screen.findByRole('combobox', { name: /Fund/ });
    await waitFor(() =>
      expect(within(pick).getByRole('option', { name: 'Sinking fund' })).toBeInTheDocument(),
    );
    expect(runQueries(api.fn, 'finance.fund_statement')).toHaveLength(0);
    await userEvent.selectOptions(pick, '7');
    await waitFor(() => expect(runQueries(api.fn, 'finance.fund_statement')).toHaveLength(1));
    expect(runQueries(api.fn, 'finance.fund_statement')[0]).toMatchObject({ fundId: '7' });
  });

  it('knows the required picks before the definition arrives and reads the definition after', () => {
    expect(missingRequired('finance.general_ledger', null, {})).toEqual(['ledgerAccountId']);
    expect(missingRequired('finance.general_ledger', null, { ledgerAccountId: '12' })).toEqual([]);
    expect(missingRequired('finance.defaulters', null, {})).toEqual([]);
    const def = mapDefinition(definitionRaw({ filters: [{ name: 'vendorId', type: 'ID', required: true }] }));
    expect(missingRequired('x.y', def, {})).toEqual(['vendorId']);
  });

  it('renders the run columns of a view and offers no column choice for it', async () => {
    signInAs(REPORTS_TREASURER, REPORTS_PREMIUM);
    mockApi({
      'GET /reports/ops.helpdesk_sla': ok(
        definitionRaw({
          key: 'ops.helpdesk_sla',
          name: 'Helpdesk SLA',
          filters: [{ name: 'view', type: 'ENUM', required: false, enum: ['summary', 'monthly'] }],
          drill: [],
        }),
      ),
      'GET /reports/ops.helpdesk_sla/run': ok(
        runRaw({
          reportKey: 'ops.helpdesk_sla',
          title: 'Helpdesk SLA',
          columns: [
            { key: 'month', label: 'Month', type: 'TEXT' },
            { key: 'raised', label: 'Raised', type: 'INT' },
          ],
          rows: [{ month: '2026-11', raised: 14 }],
          totals: {},
          extras: { month: '2026-11', today: { date: '2026-12-08', present: 5, staffId: 9 } },
        }),
      ),
    });
    render(<ReportViewerScreen reportKey="ops.helpdesk_sla" />);
    expect(await screen.findByRole('columnheader', { name: /Raised/ })).toBeInTheDocument();
    expect(screen.queryByRole('columnheader', { name: /Owner/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Columns' })).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Today' })).toBeInTheDocument();
    expect(screen.getByText('Present')).toBeInTheDocument();
    expect(screen.queryByText(/Staff/)).not.toBeInTheDocument();
    const def = mapDefinition(definitionRaw());
    expect(isOwnColumnsView({ columns: [{ key: 'unitLabel', label: 'Flat', type: 'TEXT' }] }, def)).toBe(
      false,
    );
    expect(isOwnColumnsView({ columns: [{ key: 'raised', label: 'R', type: 'INT' }] }, def)).toBe(true);
  });

  it('shows cards and a filter bottom sheet on a phone', async () => {
    phone(true);
    signInAs(REPORTS_TREASURER, REPORTS_PREMIUM);
    const api = mockApi({ [DEF]: ok(definitionRaw()), [RUN]: ok(runRaw()) });
    render(<ReportViewerScreen reportKey="finance.defaulters" />);
    await screen.findByText('Rajesh Mehta');
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    const cards = screen.getAllByTestId('result-card');
    expect(cards).toHaveLength(3);
    expect(within(cards[0]).getByRole('link')).toHaveAttribute(
      'href',
      '/admin/reports/finance.ageing_by_unit?unitId=101',
    );
    expect(cards[0]).toHaveTextContent('A-101OwnerRajesh Mehta');
    expect(screen.queryByLabelText('Min days overdue')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Filters' }));
    const sheet = screen.getByRole('dialog', { name: 'Filters' });
    await userEvent.clear(within(sheet).getByLabelText('Min days overdue'));
    await userEvent.type(within(sheet).getByLabelText('Min days overdue'), '120');
    await userEvent.click(within(sheet).getByRole('button', { name: 'Done' }));
    await waitFor(() => expect(runQueries(api.fn).at(-1)).toMatchObject({ minDaysOverdue: '120' }));
    expect(screen.getByRole('button', { name: 'Filters (1)' })).toBeInTheDocument();
    await userEvent.selectOptions(screen.getByLabelText('Sort by'), 'unitLabel:ASC');
    await waitFor(() =>
      expect(runQueries(api.fn).at(-1)).toMatchObject({ sortBy: 'unitLabel', sortDir: 'ASC' }),
    );
  });
});

describe('viewer helpers', () => {
  it('parses and rebuilds the view, run query and setup', () => {
    const v = parseView(
      new URLSearchParams('preset=THIS_FY&page=3&columns=a,b&savedReportId=7&sortBy=x&sortDir=asc&limit=99'),
    );
    expect(v).toEqual({
      filters: { preset: 'THIS_FY' },
      sortBy: 'x',
      sortDir: 'ASC',
      page: 3,
      columns: ['a', 'b'],
      savedReportId: 7,
    });
    expect(runQueryOf(v)).toMatchObject({ preset: 'THIS_FY', page: 3, limit: 20, columns: ['a', 'b'] });
    expect(parseView(new URLSearchParams('page=-1&savedReportId=x')).page).toBe(1);
    expect(setupOf('finance.defaulters', v, { minDaysOverdue: 90, buildingId: null, preset: 'X' })).toEqual({
      reportKey: 'finance.defaulters',
      params: { minDaysOverdue: 90, preset: 'THIS_FY' },
      columns: ['a', 'b'],
      sortBy: 'x',
      sortDir: 'ASC',
      savedReportId: 7,
    });
  });

  it('converts rupees and paise exactly, lists financial years and today in the society zone', () => {
    expect(rupeesToPaise('5,000')).toBe('500000');
    expect(rupeesToPaise('1234.5')).toBe('123450');
    expect(rupeesToPaise('0.07')).toBe('7');
    expect(rupeesToPaise('')).toBe('');
    expect(rupeesToPaise('12.345')).toBeNull();
    expect(rupeesToPaise('-5')).toBeNull();
    expect(paiseToRupees(500000)).toBe('5000');
    expect(paiseToRupees('123450')).toBe('1234.5');
    expect(paiseToRupees(7)).toBe('0.07');
    expect(fyOptions('2026-10-30', 3)).toEqual(['2026-27', '2025-26', '2024-25']);
    expect(fyOptions('2027-03-31', 1)).toEqual(['2026-27']);
    expect(fyOptions('2099-04-01', 1)).toEqual(['2099-00']);
    // 19:00 UTC on 30 Oct is 00:30 IST on 31 Oct (edge case 3).
    expect(todayIn('Asia/Kolkata', new Date('2026-10-30T19:00:00Z'))).toBe('2026-10-31');
  });

  it('builds drill links from rows, rules and LINK columns, never outside addresses', () => {
    const rules = mapDefinition(
      definitionRaw({
        drill: [
          { column: 'overduePaise', reportKey: 'finance.payments_register', params: ['unitId'] },
          { reportKey: 'finance.ageing_by_unit', params: ['unitId'] },
          { column: 'x', route: '/issues', params: [] },
        ],
      }),
    ).drill;
    const cols = [{ key: 'link', type: 'LINK' }];
    expect(rowLinks({ unitId: 5, link: '/gate' }, rules, cols)).toEqual({
      row: '/admin/reports/finance.ageing_by_unit?unitId=5',
      cells: {
        overduePaise: '/admin/reports/finance.payments_register?unitId=5',
        x: '/admin/issues',
        link: '/admin/visitors',
      },
    });
    expect(rowLinks({ link: '//evil.example' }, rules, cols)).toEqual({
      row: null,
      cells: { x: '/admin/issues' },
    });
  });

  it('fills route placeholders of drill rules from the row (bug 2)', () => {
    const rules = mapDefinition(
      definitionRaw({
        drill: [
          { route: '/billing/dues?unitId=:unitId', params: ['unitId'] },
          {
            column: 'headName',
            route: '/accounts/cash-book?ledgerAccountId=:ledgerAccountId',
            params: ['ledgerAccountId'],
          },
        ],
      }),
    ).drill;
    expect(rowLinks({ unitId: 101, ledgerAccountId: 7 }, rules, [])).toEqual({
      row: '/admin/billing/dues?unitId=101',
      cells: { headName: '/admin/accounts/cash-book?ledgerAccountId=7' },
    });
    // A missing value skips the rule instead of linking a half-filled address.
    expect(rowLinks({ unitId: null }, rules, []).row).toBeNull();
    expect(fillRoute('/x/:id?b=:name', { id: 3, name: 'A B' })).toBe('/x/3?b=A%20B');
    expect(fillRoute('/x/:id', {})).toBeNull();
  });

  it('labels breakdown totals, raw keys and months (bugs 5, 15)', () => {
    expect(totalChip('byType', { GUEST: 5, DELIVERY: 3, CAB: 1 }, [])).toEqual({
      label: 'By type',
      text: 'Guest 5 · Delivery 3 · Cab 1',
    });
    expect(totalChip('bySeverity', {}, []).text).toBe('-');
    expect(totalChip('csatCount', 4, []).label).toBe('CSAT responses');
    expect(totalChip('expiring30', 2, []).label).toBe('Expiring in 30 days');
    expect(totalChip('avgReadPct', '61.5', [])).toEqual({ label: 'Average read', text: '61.5%' });
    expect(totalChip('avgAckPct', '40', []).label).toBe('Average acknowledged');
    expect(totalChip('month', '2026-04', []).text).toBe('Apr 2026');
    expect(filterLabel('q')).toBe('Search');
    expect(filterLabel('minDaysOverdue')).toBe('Min days overdue');
    expect(cellText('2026-04', 'TEXT')).toBe('Apr 2026');
    expect(cellText('A-101', 'TEXT')).toBe('A-101');
    // bug 14: export progress and My exports say "1 row".
    expect(plural(1, 'row')).toBe('1 row');
    expect(plural(1200, 'row')).toBe('1,200 rows');
  });

  it('humanises enum values and lists enum options once (bug 8)', () => {
    expect(enumLabel('ALL')).toBe('All');
    expect(enumLabel('LOW')).toBe('Low');
    expect(enumLabel('CAB')).toBe('Cab');
    expect(enumLabel('NEFT')).toBe('NEFT');
    expect(enumLabel('UPI')).toBe('UPI');
    expect(enumLabel('UPI_AUTOPAY')).toBe('UPI autopay');
    expect(enumLabel('UPI_TO_BANK')).toBe('UPI to bank');
    expect(enumLabel('ENACH')).toBe('eNACH');
    expect(enumLabel('DUE_SOON')).toBe('Due soon');
    expect(enumLabel('chargeHead')).toBe('Charge head');
    expect(enumLabel('month')).toBe('Month');
    expect(enumLabel('Sky Heights')).toBe('Sky Heights');
    const withDefault = { enum: ['EFFECTIVE', 'REVERSED', 'ALL'], required: false, default: 'EFFECTIVE' };
    expect(enumOptions(withDefault)).toEqual([
      { value: 'EFFECTIVE', label: 'Effective' },
      { value: 'REVERSED', label: 'Reversed' },
      { value: 'ALL', label: 'All' },
    ]);
    expect(enumOptions({ enum: ['LOW', 'HIGH'], required: false, default: null })).toEqual([
      { value: '', label: 'All' },
      { value: 'LOW', label: 'Low' },
      { value: 'HIGH', label: 'High' },
    ]);
    expect(enumOptions({ enum: ['OPEN', 'ALL'], required: false, default: null })[0]).toEqual({
      value: '',
      label: 'Report default',
    });
  });

  it('labels totals, checks ranges and writes the period', () => {
    const cols = [{ key: 'overduePaise', label: 'Overdue', type: 'MONEY' }];
    expect(totalChip('overduePaise', 2390000, cols)).toEqual({ label: 'Overdue', text: '₹23,900.00' });
    expect(totalChip('flats', 3, cols)).toEqual({ label: 'Flats', text: '3' });
    expect(totalChip('amountPaise', 150, [])).toEqual({ label: 'Amount', text: '₹1.50' });
    expect(totalChip('efficiencyPct', '84.5', [])).toEqual({ label: 'Efficiency', text: '84.5%' });
    const v = parseView(new URLSearchParams('preset=CUSTOM&from=2026-10-10&to=2026-11-01'));
    expect(viewErrors(v, '2026-10-30')).toEqual({ to: 'Pick a date that is not in the future.' });
    expect(periodText({ from: null, to: null, asOf: '2026-10-30' }, { dateMode: 'AS_OF' })).toBe(
      'As of 30 Oct 2026',
    );
    expect(periodText({ from: null, to: null, asOf: '2026-10-30' }, { dateMode: 'NONE' })).toBe('');
  });
});
