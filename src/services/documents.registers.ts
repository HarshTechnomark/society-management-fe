/**
 * Module 23 part FE-c calls (registers, share certificates, nominations, BE README 3.3, spec 8.6 / 8.7). Cease,
 * import and export answer `401 REAUTH_REQUIRED` first (step-up hook).
 */
import { api } from '@/lib/apiClient';
import type {
  CeaseInput,
  DuplicateInput,
  MemberImportInput,
  MemberInput,
  MemberListQuery,
  MemberPatch,
  NominationInput,
  RegisterExportInput,
  ShareCancelInput,
  ShareInput,
  ShareListQuery,
  SharePatch,
  Ver,
} from '@/types/documents';
import { list, patch, post } from './documentsApi';
import {
  mapCeaseResult,
  mapDownloadUrl,
  mapImportResult,
  mapMemberEntry,
  mapMemberEntryDetail,
  mapMyMembership,
  mapNominationSet,
  mapNominationSets,
  mapRegisterExport,
  mapShareCertificate,
  mapShareCertificateDetail,
} from './documentsMappers';

const r = (id: number) => `/registers/members/${id}`;
const s = (id: number) => `/share-certificates/${id}`;

export const memberRegisterService = {
  /** `asOn` shows the register as it stood that day (BR-23-36). */
  list: (q: MemberListQuery = {}) => list('/registers/members', q, mapMemberEntry),
  detail: (id: number) => api<unknown>(r(id)).then(mapMemberEntryDetail),
  /** POST (Idem): `registerNo` is allocated by the server. */
  admit: (body: MemberInput) => post<unknown>('/registers/members', body, true).then(mapMemberEntryDetail),
  /** BR-23-33 fields only. */
  update: (id: number, body: MemberPatch) => patch<unknown>(r(id), body).then(mapMemberEntryDetail),
  /** Step-up; `promoteEntryId` when JOINT members stay (`422 PRIMARY_MEMBER_REQUIRED`). */
  cease: (id: number, body: CeaseInput) => post<unknown>(`${r(id)}/cease`, body).then(mapCeaseResult),
  /** Step-up; dry run first; the real run is all-or-nothing (`422 IMPORT_INVALID`). */
  import: (body: MemberImportInput) => post<unknown>('/registers/members/import', body).then(mapImportResult),
};

export const nominationsService = {
  list: (entryId: number) => api<unknown>(`${r(entryId)}/nominations`).then(mapNominationSets),
  /** POST (Idem): the previous ACTIVE set becomes SUPERSEDED. */
  record: (entryId: number, body: NominationInput) =>
    post<unknown>(`${r(entryId)}/nominations`, body, true).then(mapNominationSet),
  revoke: (entryId: number, body: { reason: string }) =>
    post<unknown>(`${r(entryId)}/nominations/revoke`, body).then(mapNominationSet),
};

export const registerExportsService = {
  /** POST (Idem, step-up), 202 QUEUED; 10 an hour per user. */
  start: (body: RegisterExportInput) =>
    post<unknown>('/registers/exports', body, true).then(mapRegisterExport),
  get: (id: number) => api<unknown>(`/registers/exports/${id}`).then(mapRegisterExport),
};

export const shareCertificatesService = {
  list: (q: ShareListQuery = {}) => list('/share-certificates', q, mapShareCertificate),
  detail: (id: number) => api<unknown>(s(id)).then(mapShareCertificateDetail),
  /** POST (Idem): a DRAFT; share numbers are allocated by the server (BR-23-37). */
  create: (body: ShareInput) =>
    post<unknown>('/share-certificates', body, true).then(mapShareCertificateDetail),
  update: (id: number, body: SharePatch) => patch<unknown>(s(id), body).then(mapShareCertificateDetail),
  /** Creates the `SHARE_CERTIFICATE_ACTION` approval (ISSUE). */
  submit: (id: number, body: Ver) => post<unknown>(`${s(id)}/submit`, body).then(mapShareCertificateDetail),
  discard: (id: number, body: Ver) => post<unknown>(`${s(id)}/discard`, body).then(mapShareCertificateDetail),
  /** POST (Idem): returns the NEW duplicate (DRAFT or PENDING_APPROVAL). */
  duplicate: (id: number, body: DuplicateInput) =>
    post<unknown>(`${s(id)}/duplicate`, body, true).then(mapShareCertificateDetail),
  /** ISSUED only, through approval (BR-23-40); reason 10-300. */
  cancel: (id: number, body: ShareCancelInput) =>
    post<unknown>(`${s(id)}/cancel`, body).then(mapShareCertificateDetail),
  /** `documents.digital_share_certificates`; `409 FILE_NOT_READY` while the PDF renders. */
  downloadUrl: (id: number) => api<unknown>(`${s(id)}/download-url`).then(mapDownloadUrl),
};

export const meMembershipService = {
  /** Owned and co-owned units only. */
  get: () => api<unknown>('/me/membership').then(mapMyMembership),
  shareDownloadUrl: (id: number) =>
    api<unknown>(`/me/membership/share-certificates/${id}/download-url`).then(mapDownloadUrl),
};
