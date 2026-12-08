import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { err, mockApi, navigationMock, ok, resetAll } from '@/test/helpers';
import { signInAs } from '@/test/residentsHelpers';
import {
  REPORTS_COMMITTEE,
  REPORTS_PREMIUM,
  REPORTS_TREASURER,
  doneJobRaw,
  exportJobRaw,
  pageOf,
} from '@/test/reportsFixtures';
import type { ReportSetup } from '@/types/reports';
import { ExportJobsList } from './ExportJobsList';
import { ExportMenu } from './ExportMenu';
import { ExportProgress } from './ExportProgress';
import { fittingFormats, isFileRef, matchesRef, sizeText } from './exportParts';
import { mapExportJob } from '@/services/reportsMappers';
import { ApiError } from '@/lib/apiClient';
import { ToastProvider } from '@/components/ui/Toast';

vi.mock('next/navigation', () => navigationMock());
const download = vi.hoisted(() => vi.fn());
vi.mock('./exportParts', async orig => ({
  ...(await orig<typeof import('./exportParts')>()),
  openDownload: download,
}));

beforeEach(() => {
  resetAll();
  download.mockReset();
});

const setup: ReportSetup = {
  reportKey: 'finance.defaulters',
  params: { minDaysOverdue: 90, minAmountPaise: 500000, page: 2, limit: 20, buildingId: null },
  columns: ['unitLabel', 'overduePaise'],
  sortBy: 'overduePaise',
  sortDir: 'DESC',
  savedReportId: null,
};

describe('export helpers', () => {
  it('reads the deep link as a job id or a file id and lists the formats that fit', () => {
    expect(isFileRef('9001')).toBe(true);
    expect(isFileRef('rx_01JB3K9X7QH2')).toBe(false);
    const job = mapExportJob(doneJobRaw());
    expect(matchesRef(job, '9001')).toBe(true);
    expect(matchesRef(job, 'rx_01JB3K9X7QH2')).toBe(true);
    expect(matchesRef(job, '9002')).toBe(false);
    expect(matchesRef(job, null)).toBe(false);
    const e = new ApiError(422, 'EXPORT_TOO_LARGE', 'x', [
      { field: 'format', message: 'fits', format: 'CSV' },
      { field: 'format', message: 'fits', format: 'XLSX' },
    ]);
    expect(fittingFormats(e, ['CSV', 'PDF'])).toEqual(['CSV']);
    expect(fittingFormats(new Error('x'), ['CSV'])).toEqual([]);
    expect(sizeText(182_400)).toBe('178 KB');
    expect(sizeText(3 * 1024 * 1024)).toBe('3.0 MB');
  });
});

describe('ExportMenu', () => {
  it('is hidden without export permission', () => {
    signInAs(REPORTS_COMMITTEE, REPORTS_PREMIUM);
    const { container } = render(<ExportMenu setup={setup} formats={['CSV', 'XLSX', 'PDF']} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('is hidden without the async exports plan key', () => {
    signInAs(
      REPORTS_TREASURER,
      REPORTS_PREMIUM.filter(f => f !== 'reports.async_exports'),
    );
    const { container } = render(<ExportMenu setup={setup} formats={['CSV']} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('starts an export with the screen setup (no paging), unmasked on request, then shows progress', async () => {
    signInAs(REPORTS_TREASURER, REPORTS_PREMIUM);
    const api = mockApi({
      'POST /reports/finance.defaulters/export': ok(
        exportJobRaw({ jobId: 'rx_9', reportKey: 'finance.defaulters' }),
      ),
      'GET /reports/exports/rx_9': ok(doneJobRaw({ jobId: 'rx_9', reportName: 'Defaulters' })),
      'GET /reports/exports/rx_9/download-url': ok({ url: 'https://files.test/x', expiresAt: null }),
    });
    render(<ExportMenu setup={setup} formats={['CSV', 'XLSX']} />);
    await userEvent.click(screen.getByRole('button', { name: 'Export' }));
    const menu = screen.getByRole('group', { name: 'Export' });
    expect(within(menu).queryByRole('button', { name: 'PDF' })).not.toBeInTheDocument();
    await userEvent.click(within(menu).getByRole('switch', { name: 'Show phone numbers' }));
    await userEvent.click(within(menu).getByRole('button', { name: 'Excel' }));
    expect(api.last('POST', '/reports/finance.defaulters/export')?.body).toEqual({
      format: 'XLSX',
      params: { minDaysOverdue: 90, minAmountPaise: 500000 },
      columns: ['unitLabel', 'overduePaise'],
      sortBy: 'overduePaise',
      sortDir: 'DESC',
      unmasked: true,
    });
    const progress = await screen.findByTestId('export-progress');
    expect(await within(progress).findByText('Your file is ready')).toBeInTheDocument();
    await userEvent.click(within(progress).getByRole('button', { name: 'Download' }));
    await waitFor(() => expect(download).toHaveBeenCalledWith('https://files.test/x'));
    await userEvent.click(within(progress).getByRole('button', { name: 'Close export progress' }));
    expect(screen.queryByTestId('export-progress')).not.toBeInTheDocument();
  });

  it('has no phone switch without contacts permission and offers the formats that fit when too large', async () => {
    signInAs(
      REPORTS_TREASURER.filter(p => p !== 'residents.contacts.view'),
      REPORTS_PREMIUM,
    );
    const api = mockApi({
      'POST /reports/finance.defaulters/export': (body: unknown) =>
        (body as { format: string }).format === 'PDF'
          ? err(422, 'EXPORT_TOO_LARGE', [{ field: 'format', message: 'fits', format: 'CSV' }])
          : ok(exportJobRaw({ jobId: 'rx_10' })),
      'GET /reports/exports/rx_10': ok(exportJobRaw({ jobId: 'rx_10', status: 'RUNNING', progressPct: 30 })),
    });
    render(<ExportMenu setup={setup} formats={['CSV', 'PDF']} />);
    await userEvent.click(screen.getByRole('button', { name: 'Export' }));
    expect(screen.queryByRole('switch')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'PDF' }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Too many rows for this format');
    expect(alert).toHaveTextContent('CSV would fit.');
    await userEvent.click(within(alert).getByRole('button', { name: 'Export as CSV' }));
    expect(api.last('POST', '/reports/finance.defaulters/export')?.body).toMatchObject({ format: 'CSV' });
    expect(api.last('POST', '/reports/finance.defaulters/export')?.body).not.toHaveProperty('unmasked');
    expect(await screen.findByRole('progressbar', { name: 'Progress' })).toHaveAttribute(
      'aria-valuenow',
      '30',
    );
  });

  it('shows rate-limit and plan errors in words', async () => {
    signInAs(REPORTS_TREASURER, REPORTS_PREMIUM);
    mockApi({ 'POST /reports/finance.defaulters/export': err(429, 'RATE_LIMITED') });
    render(<ExportMenu setup={setup} formats={['CSV']} />);
    await userEvent.click(screen.getByRole('button', { name: 'Export' }));
    await userEvent.click(screen.getByRole('button', { name: 'CSV' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Too many requests');
  });
});

describe('ExportProgress', () => {
  it('renders nothing without a job', () => {
    const { container } = render(<ExportProgress jobId={null} onClose={() => {}} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('cancels a queued job', async () => {
    signInAs(REPORTS_TREASURER, REPORTS_PREMIUM);
    const api = mockApi({
      'GET /reports/exports/rx_1': [
        ok(exportJobRaw({ jobId: 'rx_1' })),
        ok(exportJobRaw({ jobId: 'rx_1', status: 'CANCELLED' })),
      ],
      'POST /reports/exports/rx_1/cancel': ok(exportJobRaw({ jobId: 'rx_1', status: 'CANCELLED' })),
    });
    render(<ExportProgress jobId="rx_1" onClose={() => {}} />);
    expect(await screen.findByText('Waiting to start')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(api.last('POST', '/reports/exports/rx_1/cancel')).toBeTruthy();
    expect(await screen.findByText('Export cancelled')).toBeInTheDocument();
  });

  it('shows the failure and the committee pack sections that were unavailable', async () => {
    mockApi({
      'GET /reports/exports/rx_2': ok(
        exportJobRaw({
          jobId: 'rx_2',
          status: 'FAILED',
          errorCode: 'EXPORT_TOO_LARGE',
          failedSections: ['helpdesk', 'visitors'],
        }),
      ),
    });
    render(<ExportProgress jobId="rx_2" onClose={() => {}} inline />);
    expect(await screen.findByText('The export failed')).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('Too many rows for this format');
    expect(screen.getByText('Data unavailable: Helpdesk, Visitors.')).toBeInTheDocument();
  });

  it('says when the file expired at download time', async () => {
    mockApi({
      'GET /reports/exports/rx_3': ok(doneJobRaw({ jobId: 'rx_3' })),
      'GET /reports/exports/rx_3/download-url': err(410, 'EXPORT_EXPIRED'),
    });
    render(<ExportProgress jobId="rx_3" onClose={() => {}} />);
    await userEvent.click(await screen.findByRole('button', { name: 'Download' }));
    await waitFor(() => expect(download).not.toHaveBeenCalled());
  });
});

describe('ExportJobsList', () => {
  it('lists my exports with chips, download and cancel', async () => {
    signInAs(REPORTS_TREASURER, REPORTS_PREMIUM);
    const api = mockApi({
      'GET /reports/exports': ok(
        [
          doneJobRaw({ jobId: 'rx_a', reportName: 'Payments register' }),
          exportJobRaw({ jobId: 'rx_b', reportName: 'Defaulters', status: 'QUEUED' }),
          exportJobRaw({
            jobId: 'rx_c',
            reportName: 'Visitors',
            status: 'FAILED',
            errorCode: 'PERMISSION_DENIED',
          }),
        ],
        'OK',
        pageOf(3),
      ),
      'GET /reports/exports/rx_a/download-url': ok({ url: 'https://files.test/a', expiresAt: null }),
      'POST /reports/exports/rx_b/cancel': ok(exportJobRaw({ jobId: 'rx_b', status: 'CANCELLED' })),
    });
    render(<ExportJobsList openJobId={null} />);
    const items = await screen.findAllByTestId('export-job');
    expect(items).toHaveLength(3);
    expect(within(items[0]).getByText('Ready')).toBeInTheDocument();
    expect(within(items[1]).getByText('Queued')).toBeInTheDocument();
    expect(within(items[2]).getByText('You do not have access to this.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Download Payments register' }));
    await waitFor(() => expect(download).toHaveBeenCalledWith('https://files.test/a'));
    await userEvent.click(screen.getByRole('button', { name: 'Cancel Defaulters' }));
    expect(api.last('POST', '/reports/exports/rx_b/cancel')).toBeTruthy();
  });

  it('highlights the job of the export_ready link and the job holding the file of a scheduled delivery', async () => {
    mockApi({
      'GET /reports/exports': ok([doneJobRaw({ jobId: 'rx_a', fileId: 9001 })], 'OK', pageOf(1)),
    });
    const a = render(<ExportJobsList openJobId="rx_a" />);
    expect(await screen.findByTestId('export-job')).toHaveAttribute('aria-current', 'true');
    a.unmount();
    render(<ExportJobsList openJobId="9001" />);
    expect(await screen.findByTestId('export-job')).toHaveAttribute('aria-current', 'true');
  });

  it('reads a linked job that is not in my list on its own, and says when it is gone', async () => {
    const api = mockApi({
      'GET /reports/exports': ok([], 'OK', pageOf(0)),
      'GET /reports/exports/rx_s': ok(doneJobRaw({ jobId: 'rx_s', reportName: 'Monday defaulters' })),
      'GET /reports/exports/rx_gone': err(404, 'NOT_FOUND'),
    });
    const a = render(<ExportJobsList openJobId="rx_s" />);
    const item = await screen.findByTestId('export-job');
    expect(item).toHaveAttribute('aria-current', 'true');
    expect(within(item).getByText('Monday defaulters')).toBeInTheDocument();
    expect(api.calls.some(c => c.path === '/reports/exports/rx_s')).toBe(true);
    a.unmount();
    render(<ExportJobsList openJobId="rx_gone" />);
    expect(await screen.findByText(/This file is not available to you/)).toBeInTheDocument();
    expect(screen.getByText(/No exports in the last 7 days/)).toBeInTheDocument();
  });

  it('never sends a numeric file id to the API (job ids only)', async () => {
    const api = mockApi({ 'GET /reports/exports': ok([], 'OK', pageOf(0)) });
    render(<ExportJobsList openJobId="9100" />);
    expect(await screen.findByText(/This file is not available to you/)).toBeInTheDocument();
    expect(api.calls.some(c => c.path === '/reports/exports/9100')).toBe(false);
  });

  it('lets a view-only recipient of a scheduled delivery download it, and words a lost right', async () => {
    signInAs(REPORTS_COMMITTEE, REPORTS_PREMIUM);
    mockApi({
      'GET /reports/exports': ok([], 'OK', pageOf(0)),
      'GET /reports/exports/rx_del': ok(doneJobRaw({ jobId: 'rx_del', reportName: 'Weekly defaulters' })),
      'GET /reports/exports/rx_del/download-url': [
        ok({ url: 'https://files.test/del', expiresAt: null }),
        err(403, 'PERMISSION_DENIED'),
      ],
      'GET /reports/exports/rx_lost': err(403, 'PERMISSION_DENIED'),
    });
    const a = render(
      <ToastProvider>
        <ExportJobsList openJobId="rx_del" />
      </ToastProvider>,
    );
    const btn = await screen.findByRole('button', { name: 'Download Weekly defaulters' });
    await userEvent.click(btn);
    await waitFor(() => expect(download).toHaveBeenCalledWith('https://files.test/del'));
    await userEvent.click(btn);
    expect(await screen.findByText('You can no longer open this report.')).toBeInTheDocument();
    a.unmount();
    render(<ExportJobsList openJobId="rx_lost" />);
    expect(await screen.findByText('You can no longer open this report.')).toBeInTheDocument();
  });

  it('shows an error with the request id and retries', async () => {
    mockApi({ 'GET /reports/exports': [err(500, 'INTERNAL_ERROR'), ok([], 'OK', pageOf(0))] });
    render(<ExportJobsList openJobId={null} />);
    expect(await screen.findByText('Could not load your exports')).toBeInTheDocument();
    expect(screen.getByText('req_test')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText(/No exports in the last 7 days/)).toBeInTheDocument();
  });
});
