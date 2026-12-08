import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { err, mockApi, navigationMock, ok, resetAll, router } from '@/test/helpers';
import { signInAs } from '@/test/residentsHelpers';
import { REPORTS_PREMIUM, REPORTS_TREASURER, reconciliationRaw } from '@/test/reportsFixtures';
import { CHECK_REASONS } from '@/types/reports';
import { mapCheck } from '@/services/reportsMappers';
import { CHECK_REASON_TEXT, ChecksScreen, detailLabel, reasonText } from './ChecksScreen';

vi.mock('next/navigation', () => navigationMock());

beforeEach(() => {
  resetAll();
  signInAs(REPORTS_TREASURER, REPORTS_PREMIUM);
});

const failing = () =>
  reconciliationRaw({
    overall: 'FAIL',
    checks: [
      {
        id: 'R6',
        name: 'Ageing equals billing summary',
        status: 'FAIL',
        leftPaise: 4310000,
        rightPaise: 4210000,
        differencePaise: 100000,
        details: [
          { bucket: '1_30', leftPaise: 4310000, rightPaise: 4210000 },
          { bucket: '91_plus', leftPaise: 0, rightPaise: 0 },
        ],
      },
      ...reconciliationRaw().checks.filter(c => c.id !== 'R6'),
      {
        id: 'R5',
        name: 'Cash-book closing equals society balance',
        status: 'ERROR',
        reason: 'REPORT_TIMEOUT',
      },
    ],
  });

describe('Checks (11.5)', () => {
  it('shows a skeleton, then every check in R order with chips, rupees, details and the last run', async () => {
    const api = mockApi({ 'GET /reports/reconciliation': ok(reconciliationRaw()) });
    render(<ChecksScreen />);
    expect(screen.getAllByTestId('check-skeleton').length).toBeGreaterThan(0);
    expect(await screen.findByText('All checks agree.')).toBeInTheDocument();
    const list = screen.getByRole('list', { name: 'Reconciliation checks' });
    expect(
      within(list)
        .getAllByRole('heading')
        .map(h => h.textContent),
    ).toEqual([
      'Society balance equals money ledgers',
      'Ageing equals billing summary',
      'Fund statements equal fund balances',
    ]);
    const r1 = screen.getByTestId('check-R1');
    expect(within(r1).getByText('Pass')).toBeInTheDocument();
    expect(within(r1).getAllByText('₹12,36,409.00')).toHaveLength(2);
    expect(within(r1).getByText('Module 13 money ledgers')).toBeInTheDocument();
    // A passing row has no owner line or report link.
    expect(within(r1).queryByText('Open the report')).not.toBeInTheDocument();
    expect(within(screen.getByTestId('check-R6')).getByText('1 to 30 days')).toBeInTheDocument();
    const r8 = screen.getByTestId('check-R8');
    expect(within(r8).getByText('Skipped')).toBeInTheDocument();
    expect(within(r8).getByText('Not part of your plan, so this check does not apply.')).toBeInTheDocument();
    expect(screen.getByTestId('checks-last-run')).toHaveTextContent(
      'Last run 30 Oct 2026 15:37 · figures as of 30 Oct 2026',
    );
    expect(api.calls).toHaveLength(1);
  });

  it('names the owners of a Fail or Error row, links the report and shows the signed difference', async () => {
    mockApi({ 'GET /reports/reconciliation': ok(failing()) });
    render(<ChecksScreen />);
    expect(await screen.findByText(/2 checks need a look/)).toBeInTheDocument();
    const r6 = screen.getByTestId('check-R6');
    expect(within(r6).getByText('Fail')).toBeInTheDocument();
    // Owners fall back to the spec 5.9 table when the API leaves them out.
    expect(within(r6).getByText('Ageing report, Module 11 billing summary')).toBeInTheDocument();
    expect(within(r6).getByText('+₹1,000.00')).toBeInTheDocument();
    expect(within(r6).getByText('(₹1,000.00)')).toBeInTheDocument();
    expect(within(r6).getByText('91 days or more')).toBeInTheDocument();
    expect(within(r6).getByRole('link', { name: 'Open the report for R6' })).toHaveAttribute(
      'href',
      '/admin/reports/finance.ageing_by_unit',
    );
    const r5 = screen.getByTestId('check-R5');
    expect(within(r5).getByText('Error')).toBeInTheDocument();
    expect(within(r5).getByText('A source did not answer in time. Run again.')).toBeInTheDocument();
    expect(within(r5).getByRole('link', { name: 'Open the report for R5' })).toHaveAttribute(
      'href',
      '/admin/reports/finance.income_vs_expense',
    );
    // Checks follow R1…R9 whatever order the API used.
    expect(screen.getAllByTestId(/^check-R/).map(e => e.dataset.testid)).toEqual([
      'check-R1',
      'check-R5',
      'check-R6',
      'check-R8',
    ]);
  });

  it('runs again on demand and keeps the old answer while it runs', async () => {
    const api = mockApi({
      'GET /reports/reconciliation': [ok(reconciliationRaw()), ok(failing())],
    });
    render(<ChecksScreen />);
    await screen.findByText('All checks agree.');
    await userEvent.click(screen.getByRole('button', { name: 'Run again' }));
    expect(await screen.findByText(/2 checks need a look/)).toBeInTheDocument();
    expect(api.calls.filter(c => c.path === '/reports/reconciliation')).toHaveLength(2);
  });

  it('keeps the last good results when Run again is refused, and shows the hub tabs (bug 19)', async () => {
    mockApi({
      'GET /reports/reconciliation': [ok(reconciliationRaw()), err(429, 'RATE_LIMITED')],
    });
    render(<ChecksScreen />);
    await screen.findByText('All checks agree.');
    const tabs = screen.getByRole('tablist', { name: 'Reports' });
    expect(within(tabs).getByRole('tab', { name: 'Checks' })).toHaveAttribute('aria-selected', 'true');
    await userEvent.click(screen.getByRole('button', { name: 'Run again' }));
    expect(await screen.findByTestId('checks-rerun-error')).toHaveTextContent(
      'Too many requests. Wait a little and try again.',
    );
    expect(screen.getByText('All checks agree.')).toBeInTheDocument();
    expect(screen.queryByText('The checks could not run')).not.toBeInTheDocument();
    await userEvent.click(within(tabs).getByRole('tab', { name: 'Scheduled' }));
    expect(router.push).toHaveBeenCalledWith('/admin/reports?tab=scheduled');
  });

  it('shows the timeout text with the request id and retries', async () => {
    mockApi({
      'GET /reports/reconciliation': [err(504, 'REPORT_TIMEOUT'), ok(reconciliationRaw())],
    });
    render(<ChecksScreen />);
    expect(await screen.findByText('This is taking too long. Narrow the date range.')).toBeInTheDocument();
    expect(screen.getByText('req_test')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('All checks agree.')).toBeInTheDocument();
  });

  it('shows an empty state when no check applies', async () => {
    mockApi({ 'GET /reports/reconciliation': ok(reconciliationRaw({ checks: [] })) });
    render(<ChecksScreen />);
    expect(await screen.findByText('No checks to show')).toBeInTheDocument();
  });

  it('labels detail rows', () => {
    expect(detailLabel('31_60')).toBe('31 to 60 days');
    expect(detailLabel('91_plus')).toBe('91 days or more');
    expect(detailLabel('issues.open')).toBe('Open issues');
    expect(detailLabel('Sinking fund')).toBe('Sinking fund');
    expect(detailLabel('collection.month_collected_paise')).toBe('Collected this month');
    expect(detailLabel('dues.outstanding_paise')).toBe('Outstanding dues');
  });

  it('words every reason of the closed BE list', () => {
    for (const r of CHECK_REASONS) {
      expect(CHECK_REASON_TEXT[r]).toBeTruthy();
      expect(reasonText(r)).toBe(CHECK_REASON_TEXT[r]);
    }
    expect(reasonText('SOURCE_ERROR')).toMatch(/could not be read/);
  });

  it('maps the R6, R8 and R9 detail shapes and shows R1 parts mismatch and source errors', async () => {
    expect(
      mapCheck({
        id: 'R8',
        status: 'PASS',
        details: [{ fundId: 3, name: 'Sinking fund', leftPaise: 1, rightPaise: 1 }],
      }).details[0],
    ).toMatchObject({ label: 'Sinking fund', fundId: 3 });
    mockApi({
      'GET /reports/reconciliation': ok(
        reconciliationRaw({
          overall: 'FAIL',
          checks: [
            {
              id: 'R1',
              name: 'Balance equals the ledgers',
              status: 'FAIL',
              leftPaise: 500000,
              rightPaise: 500000,
              differencePaise: 0,
              reason: 'BALANCE_PARTS_MISMATCH',
            },
            { id: 'R4', name: 'Payments', status: 'ERROR', reason: 'SOURCE_ERROR' },
            {
              id: 'R6',
              name: 'Ageing',
              status: 'FAIL',
              leftPaise: 300,
              rightPaise: 200,
              differencePaise: 100,
              details: [{ bucket: '91_plus', leftPaise: 300, rightPaise: 200 }],
            },
            {
              id: 'R8',
              name: 'Funds',
              status: 'PASS',
              leftPaise: 100,
              rightPaise: 100,
              differencePaise: 0,
              details: [{ fundId: 3, name: 'Sinking fund', leftPaise: 100, rightPaise: 100 }],
            },
            {
              id: 'R9',
              name: 'Tiles',
              status: 'FAIL',
              leftPaise: 9,
              rightPaise: 7,
              differencePaise: 2,
              details: [{ tile: 'issues.open', leftPaise: 9, rightPaise: 7 }],
            },
          ],
        }),
      ),
    });
    render(<ChecksScreen />);
    expect(await screen.findByTestId('reason-R1')).toHaveTextContent(/bank \+ clearing \+ cash \+ cheques/);
    expect(screen.getByTestId('reason-R4')).toHaveTextContent('One side could not be read');
    const r6 = within(screen.getByTestId('check-R6'));
    expect(r6.getByText('91 days or more')).toBeInTheDocument();
    expect(within(screen.getByTestId('check-R8')).getByText('Sinking fund')).toBeInTheDocument();
    const r9 = within(screen.getByTestId('check-R9'));
    expect(r9.getByText('Open issues')).toBeInTheDocument();
    expect(r9.getByText(/^9 vs 7/)).toBeInTheDocument();
  });
});
