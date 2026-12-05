/** Module 20 FE-B calls: domestic help admin, links, absences (8.9-8.13) and reviews (8.14). */
import { api } from '@/lib/apiClient';
import type {
  AbsenceInput,
  HelpInput,
  HelpListQuery,
  HelpPatch,
  LinkInput,
  RegenerateInput,
  ReviewListQuery,
} from '@/types/staff';
import {
  mapAbsence,
  mapBlacklistResult,
  mapCredential,
  mapHelp,
  mapHelpDetail,
  mapHelpLink,
  mapReview,
} from './staffMappers';
import { del, list, patch, post, type Reason, type Ver } from './staffApi';

export const domesticHelpService = {
  /** GET /domestic-help (8.9): default all except REJECTED. */
  list: (q: HelpListQuery = {}) => list('/domestic-help', q, mapHelp),
  detail: (id: number, reveal = false) =>
    api<unknown>(`/domestic-help/${id}`, reveal ? { query: { reveal: 'contacts' } } : {}).then(mapHelpDetail),
  /** POST /domestic-help (8.10, Idem): ACTIVE with links, else INACTIVE. */
  create: (body: HelpInput) => post<unknown>('/domestic-help', body, true).then(mapHelpDetail),
  update: (id: number, body: HelpPatch) => patch<unknown>(`/domestic-help/${id}`, body).then(mapHelpDetail),
  remove: (id: number, body: Reason) => del(`/domestic-help/${id}`, body),
  approve: (id: number, body: Ver) => post<unknown>(`/domestic-help/${id}/approve`, body).then(mapHelpDetail),
  reject: (id: number, body: Reason) =>
    post<unknown>(`/domestic-help/${id}/reject`, body).then(mapHelpDetail),
  suspend: (id: number, body: Reason) =>
    post<unknown>(`/domestic-help/${id}/suspend`, body).then(mapHelpDetail),
  reactivate: (id: number, body: Ver) =>
    post<unknown>(`/domestic-help/${id}/reactivate`, body).then(mapHelpDetail),
  /** 8.11 (`staff.multi_flat_help_linking`). */
  addLink: (id: number, body: LinkInput & { unitId: number; slot1From: string; slot1To: string }) =>
    post<unknown>(`/domestic-help/${id}/links`, body, true).then(mapHelpLink),
  updateLink: (linkId: number, body: Omit<LinkInput, 'unitId'> & Ver) =>
    patch<unknown>(`/domestic-help/links/${linkId}`, body).then(mapHelpLink),
  endLink: (linkId: number, body: Reason) =>
    post<unknown>(`/domestic-help/links/${linkId}/end`, body).then(mapHelpLink),
  credential: (id: number) => api<unknown>(`/domestic-help/${id}/credential`).then(mapCredential),
  regenerateCredential: (id: number, body: RegenerateInput) =>
    post<unknown>(`/domestic-help/${id}/credential/regenerate`, body).then(mapCredential),
  blacklist: (id: number, body: Reason) =>
    post<unknown>(`/domestic-help/${id}/blacklist`, body).then(mapBlacklistResult),
  unblacklist: (id: number, body: Reason) =>
    post<unknown>(`/domestic-help/${id}/unblacklist`, body).then(mapBlacklistResult),
  /** POST /domestic-help/:id/absences (8.13, Idem, Premium `staff.help_leave_intimation`). */
  addAbsence: (id: number, body: AbsenceInput) =>
    post<unknown>(`/domestic-help/${id}/absences`, body, true).then(mapAbsence),
  /** GET /domestic-help/reviews (8.14, Premium): default PENDING. */
  reviews: (q: ReviewListQuery = {}) => list('/domestic-help/reviews', q, mapReview),
  publishReview: (linkId: number, body: Ver) =>
    post<unknown>(`/domestic-help/reviews/${linkId}/publish`, body).then(mapReview),
  hideReview: (linkId: number, body: { note: string; version: number }) =>
    post<unknown>(`/domestic-help/reviews/${linkId}/hide`, body).then(mapReview),
};
