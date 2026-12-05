/** Module 20 FE-C calls: roster (8.16), attendance register (8.17) and leave (8.18). */
import { api } from '@/lib/apiClient';
import type {
  ExportInput,
  GenerateInput,
  LeaveInput,
  LeaveQuery,
  ManualVisitInput,
  ShiftInput,
  ShiftPatch,
  ShiftQuery,
  SummaryQuery,
  VisitQuery,
} from '@/types/staff';
import {
  mapGenerateResult,
  mapInside,
  mapLeave,
  mapShift,
  mapShiftTemplates,
  mapSummary,
  mapVisit,
} from './staffMappers';
import { items, list, patch, pick, post, type Reason } from './staffApi';
import { arr, num, obj, str } from './visitorsMappers';

/** Spec 7.7 default of `staff.shiftTemplates`, used when the setting cannot be read. */
export const DEFAULT_SHIFT_TEMPLATES = [
  { name: 'Morning', start: '06:00', end: '14:00' },
  { name: 'Evening', start: '14:00', end: '22:00' },
  { name: 'Night', start: '22:00', end: '06:00' },
  { name: 'General', start: '09:00', end: '18:00' },
];

export const rosterService = {
  /** `staff.shiftTemplates` from module 08 (`/society/settings?namespace=staff`); the spec default when unreadable. */
  shiftTemplates: async () => {
    try {
      const d = await api<unknown>('/society/settings', { query: { namespace: 'staff' } });
      const hit = items(d)
        .map(obj)
        .find(s => s.key === 'staff.shiftTemplates' || s.key === 'shiftTemplates');
      const t = hit ? mapShiftTemplates(hit.value) : [];
      return t.length ? t : DEFAULT_SHIFT_TEMPLATES;
    } catch {
      return DEFAULT_SHIFT_TEMPLATES;
    }
  },
  /** GET /staff/shifts: range ≤ 31 days, no pagination. */
  list: (q: ShiftQuery) =>
    api<unknown>('/staff/shifts', { query: pick(q) }).then(d => items(d).map(mapShift)),
  /** POST /staff/shifts (8.16, Idem): 1-200 rows, all or nothing (`errors[]` name the row index). */
  create: (shifts: ShiftInput[], publish = false) =>
    post<unknown>('/staff/shifts', { shifts, publish }, true).then(d => {
      const o = obj(d);
      return { created: num(o.created), items: arr(o.items).map(mapShift) };
    }),
  update: (id: number, body: ShiftPatch) => patch<unknown>(`/staff/shifts/${id}`, body).then(mapShift),
  cancel: (id: number, body: Reason) => post<unknown>(`/staff/shifts/${id}/cancel`, body).then(mapShift),
  generate: (body: GenerateInput) =>
    post<unknown>('/staff/shifts/generate', body, true).then(mapGenerateResult),
  publish: (body: { fromDate: string; toDate: string; staffIds?: number[] }) =>
    post<unknown>('/staff/shifts/publish', body).then(d => ({ published: num(obj(d).published) })),
};

// ---------------------------------------------------------------- 8.17 attendance

export const attendanceService = {
  /** GET /staff/attendance: range ≤ 62 days. */
  list: (q: VisitQuery) => list('/staff/attendance', q, mapVisit),
  inside: () => api<unknown>('/staff/attendance/inside').then(mapInside),
  addVisit: (body: ManualVisitInput) => post<unknown>('/staff/attendance/visits', body, true).then(mapVisit),
  correctVisit: (id: number, body: { inAt?: string; outAt?: string; reason: string; version: number }) =>
    patch<unknown>(`/staff/attendance/visits/${id}`, body).then(mapVisit),
  voidVisit: (id: number, body: Reason) =>
    post<unknown>(`/staff/attendance/visits/${id}/void`, body).then(mapVisit),
  summary: (q: SummaryQuery) =>
    api<unknown>('/staff/attendance/summary', { query: pick(q) }).then(mapSummary),
  /** POST /staff/attendance/exports (Idem): `202 { jobId }`; the file arrives by notification. */
  export: (body: ExportInput) =>
    post<unknown>('/staff/attendance/exports', body, true).then(d => ({ jobId: str(obj(d).jobId) })),
};

// ---------------------------------------------------------------- 8.18 leave

export const leaveService = {
  /** GET /staff/leave: `personType` defaults to STAFF; HELP lists help absences. */
  list: (q: LeaveQuery = {}) => list('/staff/leave', q, mapLeave),
  create: (body: LeaveInput) => post<unknown>('/staff/leave', body, true).then(mapLeave),
  approve: (id: number, body: { note?: string; version: number }) =>
    post<unknown>(`/staff/leave/${id}/approve`, body).then(mapLeave),
  reject: (id: number, body: { note: string; version: number }) =>
    post<unknown>(`/staff/leave/${id}/reject`, body).then(mapLeave),
  cancel: (id: number, body: Reason) => post<unknown>(`/staff/leave/${id}/cancel`, body).then(mapLeave),
};
