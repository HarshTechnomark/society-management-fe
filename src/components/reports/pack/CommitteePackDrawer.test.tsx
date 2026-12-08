import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { err, mockApi, navigationMock, ok, resetAll } from '@/test/helpers';
import { signInAs } from '@/test/residentsHelpers';
import {
  REPORTS_COMMITTEE,
  REPORTS_PREMIUM,
  REPORTS_TREASURER,
  doneJobRaw,
  exportJobRaw,
} from '@/test/reportsFixtures';
import { CommitteePackDrawer, monthOf } from './CommitteePackDrawer';

vi.mock('next/navigation', () => navigationMock());
const download = vi.hoisted(() => vi.fn());
vi.mock('../exports/exportParts', async orig => ({
  ...(await orig<typeof import('../exports/exportParts')>()),
  openDownload: download,
}));

/** Premium plus the source features of every pack section. */
const FULL = [
  ...REPORTS_PREMIUM,
  'payments.collection_efficiency_analytics',
  'helpdesk.helpdesk_analytics',
  'visitor.visitor_analytics',
];
const packJob = (over: Record<string, unknown> = {}) =>
  exportJobRaw({
    jobId: 'rx_pack1',
    reportKey: 'advanced.committee_pack',
    reportName: 'Monthly committee pack',
    format: 'PDF',
    ...over,
  });

beforeEach(() => {
  resetAll();
  vi.useFakeTimers({ shouldAdvanceTime: true, now: new Date('2026-10-30T10:00:00.000Z') });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const box = (name: string) => screen.getByRole('checkbox', { name: new RegExp(`^${name}`) });

describe('Committee pack (11.6)', () => {
  it('works out months in the society time zone', () => {
    expect(monthOf(-1, new Date('2026-10-30T10:00:00Z'))).toBe('2026-09');
    // 31 Dec 20:00 UTC is already 1 Jan in India.
    expect(monthOf(0, new Date('2026-12-31T20:00:00Z'))).toBe('2027-01');
    expect(monthOf(-1, new Date('2027-01-05T10:00:00Z'))).toBe('2026-12');
  });

  it('renders nothing while closed', () => {
    signInAs(REPORTS_TREASURER, FULL);
    render(<CommitteePackDrawer open={false} onClose={() => {}} />);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('defaults to last month, disables sections the plan or permissions do not allow, and generates the PDF', async () => {
    // Treasurer has no security.visitors.view / documents.compliance.view; Premium fixture lacks helpdesk analytics.
    signInAs(REPORTS_TREASURER, [...REPORTS_PREMIUM, 'payments.collection_efficiency_analytics']);
    const api = mockApi({
      'POST /reports/advanced.committee_pack/export': ok(packJob()),
      'GET /reports/exports/rx_pack1': [
        ok(packJob({ status: 'RUNNING', progressPct: 40 })),
        ok(
          doneJobRaw({
            jobId: 'rx_pack1',
            reportKey: 'advanced.committee_pack',
            format: 'PDF',
            fileName: 'committee_pack_2026-09.pdf',
            failedSections: ['helpdesk'],
          }),
        ),
      ],
      'GET /reports/exports/rx_pack1/download-url': ok({
        url: 'https://files.example/pack.pdf',
        expiresAt: null,
      }),
    });
    render(<CommitteePackDrawer open onClose={() => {}} />);
    const month = screen.getByLabelText(/Month/);
    expect(month).toHaveValue('2026-09');
    expect(month).toHaveAttribute('max', '2026-10');
    expect(box('Society balance')).toBeChecked();
    expect(box('Collection')).toBeChecked();
    expect(box('Helpdesk')).toBeDisabled();
    expect(box('Helpdesk')).not.toBeChecked();
    expect(screen.getAllByText('Not in your plan').length).toBeGreaterThan(0);
    expect(box('Visitors')).toBeDisabled();
    expect(box('Compliance')).toBeDisabled();
    // Treasurer has the compliance feature but not the permission.
    expect(
      within(box('Compliance').closest('label')!).getByText('You do not have access to this section'),
    ).toBeInTheDocument();

    await userEvent.click(box('Expense by head'));
    await userEvent.click(screen.getByRole('button', { name: 'Generate PDF' }));
    expect(api.last('POST', '/reports/advanced.committee_pack/export')?.body).toEqual({
      format: 'PDF',
      params: { month: '2026-09', sections: ['balance', 'collection', 'ageing', 'defaulters_top10'] },
    });
    expect(await screen.findByRole('progressbar', { name: 'Progress' })).toHaveAttribute(
      'aria-valuenow',
      '40',
    );
    expect(screen.getByText('Preparing your file')).toBeInTheDocument();
    await vi.advanceTimersByTimeAsync(1600);
    expect(await screen.findByText('committee_pack_2026-09.pdf')).toBeInTheDocument();
    expect(screen.getByText('Ready')).toBeInTheDocument();
    expect(screen.getByText('Data unavailable: Helpdesk.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Download' }));
    await waitFor(() => expect(download).toHaveBeenCalledWith('https://files.example/pack.pdf'));
    await userEvent.click(screen.getByRole('button', { name: 'Make another pack' }));
    expect(screen.getByRole('button', { name: 'Generate PDF' })).toBeInTheDocument();
  });

  it('refuses a future month and an empty section list without calling the API', async () => {
    signInAs(REPORTS_TREASURER, FULL);
    const api = mockApi({});
    render(<CommitteePackDrawer open onClose={() => {}} />);
    const month = screen.getByLabelText(/Month/);
    await userEvent.clear(month);
    await userEvent.type(month, '2026-12');
    await userEvent.click(screen.getByRole('button', { name: 'Generate PDF' }));
    expect(screen.getByText('Pick this month or an earlier one.')).toBeInTheDocument();
    await userEvent.clear(month);
    await userEvent.type(month, '2026-10');
    for (const s of [
      'Society balance',
      'Collection',
      'Ageing',
      'Top 10 defaulters',
      'Expense by head',
      'Helpdesk',
    ])
      await userEvent.click(box(s));
    await userEvent.click(screen.getByRole('button', { name: 'Generate PDF' }));
    expect(screen.getByText('Pick at least one section.')).toBeInTheDocument();
    expect(api.calls).toHaveLength(0);
  });

  it('shows the API error and a failed job', async () => {
    signInAs(REPORTS_TREASURER, FULL);
    mockApi({
      'POST /reports/advanced.committee_pack/export': [err(429, 'RATE_LIMITED'), ok(packJob())],
      'GET /reports/exports/rx_pack1': ok(packJob({ status: 'FAILED', errorCode: 'REPORT_TIMEOUT' })),
    });
    render(<CommitteePackDrawer open onClose={() => {}} />);
    await userEvent.click(screen.getByRole('button', { name: 'Generate PDF' }));
    expect(await screen.findByText('Too many requests. Wait a little and try again.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Generate PDF' }));
    expect(await screen.findByText('This is taking too long. Narrow the date range.')).toBeInTheDocument();
    expect(screen.getByText('Failed')).toBeInTheDocument();
  });

  it('cannot generate when exports are not in the plan', () => {
    signInAs(
      REPORTS_TREASURER,
      FULL.filter(f => f !== 'reports.async_exports'),
    );
    render(<CommitteePackDrawer open onClose={() => {}} />);
    expect(screen.getByText(/Exports are not part of your plan/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Generate PDF' })).toBeDisabled();
  });

  it('names the real reason the pack cannot be made (bug 11)', () => {
    signInAs(REPORTS_COMMITTEE, FULL);
    const a = render(<CommitteePackDrawer open onClose={() => {}} />);
    expect(screen.getByText(/needs the rights to export reports/)).toBeInTheDocument();
    expect(screen.queryByText(/Exports are not part of your plan/)).not.toBeInTheDocument();
    a.unmount();
    signInAs(
      REPORTS_TREASURER,
      FULL.filter(f => f !== 'reports.monthly_committee_pack_pdf'),
    );
    render(<CommitteePackDrawer open onClose={() => {}} />);
    expect(screen.getByText(/part of the Premium plan/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Generate PDF' })).toBeDisabled();
  });

  it('closes and forgets the job', async () => {
    signInAs(REPORTS_TREASURER, FULL);
    const onClose = vi.fn();
    render(<CommitteePackDrawer open onClose={onClose} />);
    await userEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(onClose).toHaveBeenCalled();
  });
});
