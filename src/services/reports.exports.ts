/** Module 24 part c: export jobs (spec 8.5, 8.6). */
import { api } from '@/lib/apiClient';
import type { ExportInput, ExportJobQuery } from '@/types/reports';
import { enc, list, post } from './reportsApi';
import { mapDownloadUrl, mapExportJob } from './reportsMappers';

const j = (jobId: string) => `/reports/exports/${enc(jobId)}`;

export const exportsService = {
  /** POST (Idem) → 202 `{ jobId, status: QUEUED, … }`. `unmasked: true` needs a recent login (step-up via the client). */
  start: (reportKey: string, body: ExportInput) =>
    post<unknown>(`/reports/${enc(reportKey)}/export`, body, true).then(mapExportJob),
  /** My jobs of the last 7 days, newest first. */
  list: (q: ExportJobQuery = {}) => list('/reports/exports', q, mapExportJob),
  /** Polled every 1.5 s by the progress toast; background calls do not bump the idle timer. */
  get: (jobId: string, background = false) =>
    api<unknown>(j(jobId), background ? { activity: false } : {}).then(mapExportJob),
  /** 5-minute URL (audited `reports.export.downloaded`); 409 EXPORT_NOT_READY, 410 EXPORT_EXPIRED. */
  downloadUrl: (jobId: string) => api<unknown>(`${j(jobId)}/download-url`).then(mapDownloadUrl),
  /** QUEUED only (else 409 INVALID_STATE). */
  cancel: (jobId: string) => post<unknown>(`${j(jobId)}/cancel`).then(mapExportJob),
};
