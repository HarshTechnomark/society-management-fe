'use client';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { cx } from '@/components/ui/cx';
import { PACK_SECTIONS, type PackSection } from '@/types/reports';
import { useExportJob } from '../hooks';
import {
  EXPORT_STATUS_CHIP,
  FORMAT_LABEL,
  PACK_SECTION_LABEL,
  plural,
  dateTimeText,
  isExportRunning,
  reportsError,
} from '../format';
import { jobErrorText, sizeText } from './exportParts';
import { useExportActions } from './useExportActions';

const sectionLabel = (s: string) =>
  (PACK_SECTIONS as readonly string[]).includes(s) ? PACK_SECTION_LABEL[s as PackSection] : s;

/**
 * Spec 11.3 progress toast "Preparing your file": `useExportJob(jobId)` polls every 1.5 s while QUEUED or RUNNING,
 * then "Download" (a fresh 5-minute URL). FAILED shows the error text; a committee pack lists `failedSections` as
 * "Data unavailable". Cancel while QUEUED. Bottom of the screen on phones, bottom right on desktop; `inline` renders
 * it in place (inside a drawer or a list).
 */
export function ExportProgress({
  jobId,
  onClose,
  inline = false,
}: {
  jobId: string | null;
  onClose: () => void;
  inline?: boolean;
}) {
  const load = useExportJob(jobId);
  const actions = useExportActions(load.reload);
  if (!jobId) return null;
  const job = load.data;
  const running = !job || isExportRunning(job.status);
  const title = !job
    ? load.error != null
      ? 'Export not available'
      : 'Preparing your file'
    : job.status === 'DONE'
      ? 'Your file is ready'
      : running
        ? 'Preparing your file'
        : job.status === 'FAILED'
          ? 'The export failed'
          : `Export ${EXPORT_STATUS_CHIP[job.status][0].toLowerCase()}`;

  return (
    <section
      role="status"
      aria-live="polite"
      aria-label="Export progress"
      data-testid="export-progress"
      className={cx(
        'rounded-[18px] bg-white p-4 text-ink',
        inline
          ? 'mb-3 border border-[var(--line)]'
          : 'fixed inset-x-3 bottom-3 z-50 shadow-[0_12px_40px_rgba(14,37,51,0.22)] sm:left-auto sm:right-4 sm:w-[380px]',
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-bold">{title}</p>
          {job && (
            <p className="truncate text-[12.5px] text-muted">
              {[
                job.reportName || job.reportKey,
                FORMAT_LABEL[job.format],
                job.rows !== null ? plural(job.rows, 'row') : '',
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {job && <Chip tone={EXPORT_STATUS_CHIP[job.status][1]}>{EXPORT_STATUS_CHIP[job.status][0]}</Chip>}
          <button
            type="button"
            onClick={onClose}
            aria-label="Close export progress"
            className="flex h-8 w-8 items-center justify-center rounded-full text-[18px] text-muted hover:bg-black/5"
          >
            ×
          </button>
        </div>
      </div>

      {load.error != null && !job && <p className="mt-2 text-[13px] text-bad">{reportsError(load.error)}</p>}

      {running && load.error == null && (
        <div className="mt-3">
          <div
            role="progressbar"
            aria-label="Progress"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={job?.progressPct ?? 0}
            className="h-2 w-full overflow-hidden rounded-full bg-[rgba(20,35,44,0.1)]"
          >
            <div
              className="h-full bg-navy transition-all"
              style={{ width: `${Math.max(4, job?.progressPct ?? 0)}%` }}
            />
          </div>
          <div className="mt-2 flex items-center justify-between gap-2 text-[12.5px] text-muted">
            <span>{!job || job.status === 'QUEUED' ? 'Waiting to start' : `${job.progressPct}% done`}</span>
            {job?.status === 'QUEUED' && (
              <Button
                size="xs"
                variant="ghost"
                loading={actions.busy === `cancel:${job.jobId}`}
                onClick={() => actions.cancel(job.jobId)}
              >
                Cancel
              </Button>
            )}
          </div>
        </div>
      )}

      {job?.status === 'DONE' && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <p className="min-w-0 text-[12.5px] text-muted">
            {job.fileName && <span className="block truncate">{job.fileName}</span>}
            {[sizeText(job.sizeBytes), job.expiresAt ? `available until ${dateTimeText(job.expiresAt)}` : '']
              .filter(Boolean)
              .join(' · ')}
          </p>
          <Button
            size="sm"
            loading={actions.busy === `download:${job.jobId}`}
            onClick={() => actions.download(job.jobId)}
          >
            Download
          </Button>
        </div>
      )}

      {job?.status === 'FAILED' && (
        <Alert tone="bad" className="mt-3 !mb-0">
          {jobErrorText(job.errorCode)}
        </Alert>
      )}
      {job?.status === 'EXPIRED' && (
        <p className="mt-2 text-[13px] text-muted">This file has expired. Export the report again.</p>
      )}
      {job && job.failedSections.length > 0 && (
        <p className="mt-2 text-[13px] text-[#6f4200]">
          Data unavailable: {job.failedSections.map(sectionLabel).join(', ')}.
        </p>
      )}
    </section>
  );
}
