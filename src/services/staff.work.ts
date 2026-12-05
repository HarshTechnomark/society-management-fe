/** Module 20 calls of the staff app (8.25); its screens are module 28 (spec 11.4). */
import { api } from '@/lib/apiClient';
import type { Direction, WorkLeaveInput } from '@/types/staff';
import { mapEntryResult, mapLeave, mapShift, mapWorkAttendance, mapWorkMe } from './staffMappers';
import { items, list, pick, post, type Ver } from './staffApi';

export const workStaffService = {
  me: () => api<unknown>('/work/staff/me').then(mapWorkMe),
  shifts: (q: { fromDate: string; toDate: string }) =>
    api<unknown>('/work/staff/shifts', { query: pick(q) }).then(d => items(d).map(mapShift)),
  /** Self check-in or check-out by the scanned gate code (BR-20-32, BR-20-33). */
  checkIn: (body: { clientEventId: string; direction: Direction; checkinCode: string }) =>
    post<unknown>('/work/staff/attendance', body).then(mapEntryResult),
  attendance: (month: string) =>
    api<unknown>('/work/staff/attendance', { query: { month } }).then(d => mapWorkAttendance(d, month)),
  /** `data[]` of LeaveDto + `pagination`, newest first. */
  leave: (q: { page?: number; limit?: number } = {}) => list('/work/staff/leave', q, mapLeave),
  applyLeave: (body: WorkLeaveInput) => post<unknown>('/work/staff/leave', body, true).then(mapLeave),
  cancelLeave: (id: number, body: Ver) =>
    post<unknown>(`/work/staff/leave/${id}/cancel`, body).then(mapLeave),
};
