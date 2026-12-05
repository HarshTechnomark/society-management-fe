/** Module 20 FE-D calls: resident daily help (8.19-8.22). */
import { api } from '@/lib/apiClient';
import type {
  AbsenceInput,
  LinkInput,
  MyHelpAddInput,
  ResidentVerificationInput,
  ReviewInput,
} from '@/types/staff';
import {
  mapAbsence,
  mapCredential,
  mapLookup,
  mapMyHelpAdded,
  mapMyHelpDetail,
  mapMyHelpLink,
  mapMyReview,
  mapVerification,
  mapVisitLite,
} from './staffMappers';
import { del, items, patch, pick, post, type Ver } from './staffApi';

export const meDomesticHelpService = {
  list: (q: { unitId?: number; includeEnded?: boolean } = {}) =>
    api<unknown>('/me/domestic-help', { query: pick(q) }).then(d => items(d).map(mapMyHelpLink)),
  detail: (linkId: number) => api<unknown>(`/me/domestic-help/links/${linkId}`).then(mapMyHelpDetail),
  /** POST /me/domestic-help/lookup (8.20): never returns the units served. */
  lookup: (mobile: string) => post<unknown>('/me/domestic-help/lookup', { mobile }).then(mapLookup),
  /** POST /me/domestic-help (8.21, Idem): either `domesticHelpId` or `newHelp`. */
  add: (body: MyHelpAddInput) => post<unknown>('/me/domestic-help', body, true).then(mapMyHelpAdded),
  update: (linkId: number, body: Omit<LinkInput, 'unitId'> & Ver) =>
    patch<unknown>(`/me/domestic-help/links/${linkId}`, body).then(mapMyHelpLink),
  end: (linkId: number, body: Ver) =>
    post<unknown>(`/me/domestic-help/links/${linkId}/end`, body).then(mapMyHelpLink),
  /** 8.22 visits: range ≤ 31 days, ≥ today − 90. */
  visits: (linkId: number, q: { fromDate: string; toDate: string }) =>
    api<unknown>(`/me/domestic-help/links/${linkId}/visits`, { query: pick(q) }).then(d =>
      items(d).map(mapVisitLite),
    ),
  credential: (linkId: number) =>
    api<unknown>(`/me/domestic-help/links/${linkId}/credential`).then(mapCredential),
  addAbsence: (linkId: number, body: AbsenceInput) =>
    post<unknown>(`/me/domestic-help/links/${linkId}/absences`, body, true).then(mapAbsence),
  cancelAbsence: (absenceId: number) => del(`/me/domestic-help/absences/${absenceId}`),
  review: (linkId: number, body: ReviewInput) =>
    api<unknown>(`/me/domestic-help/links/${linkId}/review`, { method: 'PUT', body }).then(mapMyReview),
  deleteReview: (linkId: number) => del(`/me/domestic-help/links/${linkId}/review`),
  uploadVerification: (linkId: number, body: ResidentVerificationInput) =>
    post<unknown>(`/me/domestic-help/links/${linkId}/verifications`, body, true).then(mapVerification),
};
