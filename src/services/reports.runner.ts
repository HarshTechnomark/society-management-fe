/** Module 24 part b: catalogue, definition and run (spec 8.3, 8.4). */
import { api, apiEnvelope } from '@/lib/apiClient';
import type { ReportRunQuery } from '@/types/reports';
import { enc, pick } from './reportsApi';
import { mapCatalogue, mapDefinition, mapReportResult } from './reportsMappers';

/** The run query as URL params: empty filters dropped, `columns` as a comma list, booleans as `true`. */
export const runQuery = (q: ReportRunQuery) => pick(q);

export const reportsService = {
  /** 8.3: reports the viewer may run, grouped; plan-locked ones only for `settings.subscription.view`. */
  catalogue: () => api<unknown>('/reports/catalogue').then(mapCatalogue),
  /** 8.3: filters, columns, sort whitelist, formats, row limits. */
  definition: (reportKey: string) => api<unknown>(`/reports/${enc(reportKey)}`).then(mapDefinition),
  /** 8.4: one page of rows plus totals over all pages. `plan: false`: the viewer shows its own locked state. */
  run: (reportKey: string, q: ReportRunQuery = {}) =>
    apiEnvelope(`/reports/${enc(reportKey)}/run`, { query: runQuery(q), plan: false }).then(env =>
      mapReportResult(env.data, env.pagination),
    ),
};
