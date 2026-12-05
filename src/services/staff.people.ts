/** Module 20 FE-A calls: society staff (8.2-8.8) and verifications (8.15). */
import { api } from '@/lib/apiClient';
import type {
  ExitReason,
  LoginRole,
  RegenerateInput,
  StaffInput,
  StaffListQuery,
  StaffPatch,
  VerificationInput,
  VerificationListQuery,
  VerificationPatch,
  VerifyInput,
} from '@/types/staff';
import {
  mapBlacklistResult,
  mapCredential,
  mapDownloadUrl,
  mapExitResult,
  mapLoginInvite,
  mapStaff,
  mapStaffDetail,
  mapStaffFull,
  mapVerification,
} from './staffMappers';
import { del, list, patch, pick, post, type Reason, type Ver } from './staffApi';
import { num, obj } from './visitorsMappers';

export const staffService = {
  /** GET /staff (8.2): default all except EXITED. */
  list: (q: StaffListQuery = {}) => list('/staff', q, mapStaff),
  /** POST /staff (8.3, Idem). */
  create: (body: StaffInput) => post<unknown>('/staff', body, true).then(mapStaffFull),
  /** GET /staff/:id (8.4); `reveal` unmasks the mobiles (needs `residents.contacts.view`, audited). */
  detail: (id: number, reveal = false) =>
    api<unknown>(`/staff/${id}`, reveal ? { query: { reveal: 'contacts' } } : {}).then(mapStaffDetail),
  update: (id: number, body: StaffPatch) => patch<unknown>(`/staff/${id}`, body).then(mapStaffFull),
  /** DELETE /staff/:id (8.4): `204`. */
  remove: (id: number, body: Reason) => del(`/staff/${id}`, body),
  suspend: (id: number, body: Reason) => post<unknown>(`/staff/${id}/suspend`, body).then(mapStaffFull),
  reactivate: (id: number, body: Ver) => post<unknown>(`/staff/${id}/reactivate`, body).then(mapStaffFull),
  /** POST /staff/:id/exit (8.5): counts of what was cancelled. */
  exit: (id: number, body: { exitDate: string; exitReason: ExitReason; reason: string; version: number }) =>
    post<unknown>(`/staff/${id}/exit`, body).then(mapExitResult),
  /** POST /staff/:id/login-invite (8.6, Idem). */
  inviteLogin: (id: number, body: { roleKey: LoginRole; email?: string; version: number }) =>
    post<unknown>(`/staff/${id}/login-invite`, body, true).then(mapLoginInvite),
  endLogin: (id: number, body: Reason) =>
    post<unknown>(`/staff/${id}/login-end`, body).then(d => ({
      staffId: num(obj(d).staffId),
      loginRoleKey: null,
    })),
  /** GET /staff/:id/credential (8.7, never for support access). */
  credential: (id: number) => api<unknown>(`/staff/${id}/credential`).then(mapCredential),
  regenerateCredential: (id: number, body: RegenerateInput) =>
    post<unknown>(`/staff/${id}/credential/regenerate`, body).then(mapCredential),
  /** 8.8 (`staff.blacklist_and_gate_block`). */
  blacklist: (id: number, body: Reason) =>
    post<unknown>(`/staff/${id}/blacklist`, body).then(mapBlacklistResult),
  unblacklist: (id: number, body: Reason) =>
    post<unknown>(`/staff/${id}/unblacklist`, body).then(mapBlacklistResult),
};

export const staffVerificationsService = {
  /** GET /staff/verifications: `current` defaults to true, sorted by `expiresOn` asc. */
  list: (q: VerificationListQuery = {}) => list('/staff/verifications', q, mapVerification),
  create: (body: VerificationInput) =>
    post<unknown>('/staff/verifications', body, true).then(mapVerification),
  update: (id: number, body: VerificationPatch) =>
    patch<unknown>(`/staff/verifications/${id}`, body).then(mapVerification),
  verify: (id: number, body: VerifyInput) =>
    post<unknown>(`/staff/verifications/${id}/verify`, body).then(mapVerification),
  reject: (id: number, body: Reason) =>
    post<unknown>(`/staff/verifications/${id}/reject`, body).then(mapVerification),
  /** Short-lived URL (`noSupportAccess`); `409 FILE_NOT_READY` while the scan runs. */
  documentUrl: (id: number, which: 'document' | 'back' = 'document', disposition?: 'inline' | 'attachment') =>
    api<unknown>(`/staff/verifications/${id}/document-url`, { query: pick({ which, disposition }) }).then(
      mapDownloadUrl,
    ),
};
