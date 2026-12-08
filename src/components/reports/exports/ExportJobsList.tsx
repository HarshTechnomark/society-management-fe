'use client';
import { useEffect, useRef } from 'react';
import { ErrorState } from '@/components/common/ErrorState';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { cx } from '@/components/ui/cx';
import type { ExportJob } from '@/types/reports';
import { useEvery, useExportJob, useExportJobs } from '../hooks';
import {
  EXPORT_STATUS_CHIP,
  FORMAT_LABEL,
  plural,
  dateTimeText,
  isExportRunning,
  isNotFound,
  isPermissionError,
  plainReportsError,
  reportsError,
} from '../format';
import { NO_LONGER_TEXT, isFileRef, jobErrorText, matchesRef, sizeText } from './exportParts';
import { useExportActions } from './useExportActions';

/** The list refreshes while a job in it is still being prepared. */
const LIST_POLL_MS = 3_000;

/**
 * My exports of the last 7 days (spec 8.6), newest first: status chip, progress, Download (DONE), Cancel (QUEUED).
 * `openJobId` comes from `?export=`: the export JOB id of `/reports/exports/rx_…`, both for `reports.export_ready` and
 * for `reports.scheduled_delivery` (a scheduled run records a DONE export for the owner and every recipient). A match
 * in the list is highlighted; otherwise the job is read on its own (`GET /reports/exports/:jobId`) and shown on top.
 * Download is never hidden behind `reports.reports.export`: a recipient with view rights only may download a delivered
 * file (the API checks `reports.reports.view` + the report's rights and answers 403 when they were lost). An old
 * numeric file id is matched in the list only (the API does not accept file ids).
 */
export function ExportJobsList({ openJobId }: { openJobId: string | null }) {
  const list = useExportJobs({ limit: 50 });
  const jobs = list.data?.items ?? [];
  const inList = jobs.find(j => matchesRef(j, openJobId)) ?? null;
  const lookup = list.data && openJobId && !inList && !isFileRef(openJobId) ? openJobId : null;
  const single = useExportJob(lookup);
  const fileGone = !!(list.data && openJobId && !inList && isFileRef(openJobId));
  const actions = useExportActions(() => {
    list.reload();
    if (single.data) single.reload();
  });
  useEvery(
    list.reload,
    LIST_POLL_MS,
    jobs.some(j => isExportRunning(j.status)),
  );

  const focused = useRef<HTMLLIElement>(null);
  const focusKey = inList?.jobId ?? null;
  useEffect(() => {
    if (focusKey) focused.current?.scrollIntoView?.({ block: 'center' });
  }, [focusKey]);

  const extra = !inList && single.data ? single.data : null;
  const shown = extra ? [extra, ...jobs] : jobs;

  return (
    <section aria-labelledby="my-exports" className="mt-6">
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="my-exports" className="text-[16px] font-bold">
          My exports
        </h2>
        <p className="text-[12.5px] text-muted">Files are kept for 7 days.</p>
      </div>

      {(fileGone || (lookup && single.error != null)) && (
        <Alert tone="bad">
          {fileGone || isNotFound(single.error)
            ? 'This file is not available to you. It may have expired or belong to someone else.'
            : isPermissionError(single.error)
              ? NO_LONGER_TEXT
              : reportsError(single.error)}
        </Alert>
      )}

      {list.loading && !list.data ? (
        <div aria-busy="true" aria-label="Loading exports">
          {[0, 1].map(i => (
            <div key={i} className="skeleton mb-2 h-16 w-full" data-testid="skeleton-row" />
          ))}
        </div>
      ) : list.error != null && !list.data ? (
        <ErrorState
          error={plainReportsError(list.error)}
          title="Could not load your exports"
          action={
            <Button size="sm" variant="glass" onClick={list.reload}>
              Retry
            </Button>
          }
        />
      ) : shown.length === 0 ? (
        <p className="rounded-[14px] bg-white/50 px-4 py-5 text-center text-[13.5px] text-muted">
          No exports in the last 7 days. Open a report and use Export.
        </p>
      ) : (
        <ul className="flex flex-col gap-2" aria-label="My exports">
          {shown.map(job => {
            const open = matchesRef(job, openJobId);
            return (
              <li
                key={job.jobId}
                ref={open && job === inList ? focused : undefined}
                aria-current={open ? 'true' : undefined}
                data-testid="export-job"
                className={cx('rounded-[14px] bg-white/70 px-3.5 py-3', open && 'ring-2 ring-[#c9a961]')}
              >
                <JobRow job={job} actions={actions} />
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function JobRow({ job, actions }: { job: ExportJob; actions: ReturnType<typeof useExportActions> }) {
  const [label, tone] = EXPORT_STATUS_CHIP[job.status];
  const running = isExportRunning(job.status);
  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0">
        <p className="truncate font-semibold">
          {job.reportName || job.reportKey}{' '}
          <span className="font-normal text-muted">· {FORMAT_LABEL[job.format]}</span>
        </p>
        <p className="text-[12.5px] text-muted">
          {[
            job.requestedAt ? `Asked ${dateTimeText(job.requestedAt)}` : '',
            job.rows !== null ? plural(job.rows, 'row') : '',
            job.status === 'DONE' ? sizeText(job.sizeBytes) : '',
            job.status === 'DONE' && job.expiresAt ? `until ${dateTimeText(job.expiresAt)}` : '',
          ]
            .filter(Boolean)
            .join(' · ')}
        </p>
        {job.status === 'FAILED' && <p className="text-[12.5px] text-bad">{jobErrorText(job.errorCode)}</p>}
        {job.failedSections.length > 0 && (
          <p className="text-[12.5px] text-[#6f4200]">Some sections show &quot;Data unavailable&quot;.</p>
        )}
        {running && (
          <div
            role="progressbar"
            aria-label={`Progress of ${job.reportName || job.reportKey}`}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={job.progressPct}
            className="mt-1.5 h-1.5 w-full max-w-[220px] overflow-hidden rounded-full bg-[rgba(20,35,44,0.1)]"
          >
            <div className="h-full bg-navy" style={{ width: `${Math.max(4, job.progressPct)}%` }} />
          </div>
        )}
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <Chip tone={tone}>{label}</Chip>
        {job.status === 'DONE' && (
          <Button
            size="xs"
            loading={actions.busy === `download:${job.jobId}`}
            onClick={() => actions.download(job.jobId)}
            aria-label={`Download ${job.reportName || job.reportKey}`}
          >
            Download
          </Button>
        )}
        {job.status === 'QUEUED' && (
          <Button
            size="xs"
            variant="ghost"
            loading={actions.busy === `cancel:${job.jobId}`}
            onClick={() => actions.cancel(job.jobId)}
            aria-label={`Cancel ${job.reportName || job.reportKey}`}
          >
            Cancel
          </Button>
        )}
      </div>
    </div>
  );
}
