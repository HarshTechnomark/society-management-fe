/** Module 24 part c: saved reports (spec 8.7) and schedules (spec 8.8). */
import { api } from '@/lib/apiClient';
import type {
  SavedReportInput,
  SavedReportPatch,
  SavedReportQuery,
  ScheduleInput,
  SchedulePatch,
  ScheduleQuery,
} from '@/types/reports';
import { del, list, patch, post } from './reportsApi';
import { mapSavedReport, mapSchedule } from './reportsMappers';

const s = (id: number) => `/reports/saved/${id}`;
const sc = (id: number) => `/reports/schedules/${id}`;

export const savedReportsService = {
  list: (q: SavedReportQuery = {}) => list('/reports/saved', q, mapSavedReport),
  /** POST (Idem). `columns` needs `reports.custom_report_builder`, `SHARED` needs `reports.reports.export`. */
  create: (body: SavedReportInput) => post<unknown>('/reports/saved', body, true).then(mapSavedReport),
  /** Upgraded to the current definition (`warnings`, `unavailable`). */
  get: (id: number) => api<unknown>(s(id)).then(mapSavedReport),
  update: (id: number, body: SavedReportPatch) => patch<unknown>(s(id), body).then(mapSavedReport),
  remove: (id: number) => del(s(id)),
};

export const schedulesService = {
  list: (q: ScheduleQuery = {}) => list('/reports/schedules', q, mapSchedule),
  /** POST (Idem); consumes `limit.scheduled_reports` (402 USAGE_LIMIT_EXCEEDED when full). */
  create: (body: ScheduleInput) => post<unknown>('/reports/schedules', body, true).then(mapSchedule),
  get: (id: number) => api<unknown>(sc(id)).then(mapSchedule),
  update: (id: number, body: SchedulePatch) => patch<unknown>(sc(id), body).then(mapSchedule),
  pause: (id: number) => post<unknown>(`${sc(id)}/pause`).then(mapSchedule),
  resume: (id: number) => post<unknown>(`${sc(id)}/resume`).then(mapSchedule),
  /** POST (Idem): once now to the same recipients; 3 per hour per schedule. */
  runNow: (id: number) => post<unknown>(`${sc(id)}/run-now`, {}, true).then(mapSchedule),
  /** Releases the limit. */
  remove: (id: number) => del(sc(id)),
};
