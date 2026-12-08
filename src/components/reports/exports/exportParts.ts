/**
 * Part c helpers for exports: the `?export=` deep link (the export job id `rx_…` of `reports.export_ready` and
 * `reports.scheduled_delivery`; an old numeric file id is only matched in the list), the formats that would fit after
 * `422 EXPORT_TOO_LARGE`, file sizes and the browser download.
 */
import { ApiError } from '@/lib/apiClient';
import type { ExportFormat, ExportJob, ReportSetup } from '@/types/reports';
import { REPORTS_ERROR_TEXT } from '../format';

/** 403 on an export or a scheduled delivery: the person lost the rights to the report. */
export const NO_LONGER_TEXT = 'You can no longer open this report.';

/** A plain number is a file id (never sent to the API, which takes job ids only); anything else is a job id. */
export const isFileRef = (ref: string) => /^[1-9]\d{0,19}$/.test(ref);

/** Whether a job is the one the deep link points at (by job id, or by its file id). */
export const matchesRef = (job: ExportJob, ref: string | null) =>
  !!ref && (job.jobId === ref || (isFileRef(ref) && job.fileId === Number(ref)));

/** 8.5: `errors[]` of `EXPORT_TOO_LARGE` lists the formats that would fit. */
export function fittingFormats(e: unknown, offered: ExportFormat[]): ExportFormat[] {
  if (!(e instanceof ApiError) || e.code !== 'EXPORT_TOO_LARGE') return [];
  const out: ExportFormat[] = [];
  for (const x of e.errors ?? []) {
    const f = String(x.format ?? '').toUpperCase() as ExportFormat;
    if (offered.includes(f) && !out.includes(f)) out.push(f);
  }
  return out;
}

/** The export body of the viewer's setup: same filters, columns and sort as the screen, never paging (BR-24-16). */
export function exportParams(setup: ReportSetup): Record<string, unknown> {
  const params: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(setup.params)) {
    if (k === 'page' || k === 'limit' || v === null || v === undefined || v === '') continue;
    params[k] = v;
  }
  return params;
}

/** `182 KB`, `1.4 MB`. */
export function sizeText(bytes: number | null): string {
  if (bytes === null || bytes < 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** Why a job failed, in words (job result codes plus section 12). */
export const jobErrorText = (code: string | null) =>
  (code && REPORTS_ERROR_TEXT[code]) || 'The export failed. Start it again.';

/** Starts the browser download of a short-lived URL from the API (same tab; the file is an attachment). */
export function openDownload(url: string) {
  const a = document.createElement('a');
  a.href = url;
  a.rel = 'noopener';
  a.download = '';
  document.body.appendChild(a);
  a.click();
  a.remove();
}
