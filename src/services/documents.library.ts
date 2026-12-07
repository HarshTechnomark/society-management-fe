/**
 * Module 23 part FE-a calls (library, BE README 3.1): folders (8.3), documents and versions (8.4), packs, storage,
 * expiring list and the resident `/me/society-documents`. Legal hold set / release answers `401 REAUTH_REQUIRED`
 * first; the API client's step-up hook retries after the dialog.
 */
import { api } from '@/lib/apiClient';
import type {
  ArchiveInput,
  DocumentInput,
  DocumentListQuery,
  DocumentPatch,
  DownloadQuery,
  FolderInput,
  FolderPatch,
  HoldInput,
  PackInput,
  PageQuery,
  ResidentDocumentQuery,
  RestoreInput,
  Ver,
  VersionInput,
} from '@/types/documents';
import { del, list, patch, pick, post } from './documentsApi';
import {
  mapAccessLog,
  mapDocument,
  mapDocumentDetail,
  mapDownloadUrl,
  mapExpiring,
  mapFolder,
  mapFolderTree,
  mapPack,
  mapResidentDocument,
  mapStorage,
  mapVersions,
} from './documentsMappers';

const f = (id: number) => `/document-folders/${id}`;
const d = (id: number) => `/documents/${id}`;

export const foldersService = {
  /** The tree the caller may see (BR-23-2): roots with nested `children`. */
  tree: () => api<unknown>('/document-folders').then(mapFolderTree),
  /** POST (Idem). */
  create: (body: FolderInput) => post<unknown>('/document-folders', body, true).then(r => mapFolder(r)),
  update: (id: number, body: FolderPatch) => patch<unknown>(f(id), body).then(r => mapFolder(r)),
  /** Empty folders only (`409 FOLDER_NOT_EMPTY`). */
  remove: (id: number, body?: Partial<Ver>) => del(f(id), body),
  /** Step-up; reason 10-300. */
  hold: (id: number, body: HoldInput) => post<unknown>(`${f(id)}/legal-hold`, body).then(r => mapFolder(r)),
  release: (id: number, body: HoldInput) =>
    api<unknown>(`${f(id)}/legal-hold`, { method: 'DELETE', body }).then(r => mapFolder(r)),
};

export const documentsService = {
  list: (q: DocumentListQuery = {}) => list('/documents', q, mapDocument),
  detail: (id: number) => api<unknown>(d(id)).then(mapDocumentDetail),
  /** POST (Idem): a document with its first version (`fileId` of purpose `DOCUMENT`). */
  create: (body: DocumentInput) => post<unknown>('/documents', body, true).then(mapDocumentDetail),
  update: (id: number, body: DocumentPatch) => patch<unknown>(d(id), body).then(mapDocumentDetail),
  /** POST (Idem): at most 50 versions (`422 VERSION_LIMIT_REACHED`). */
  addVersion: (id: number, body: VersionInput) =>
    post<unknown>(`${d(id)}/versions`, body, true).then(mapDocumentDetail),
  versions: (id: number) => api<unknown>(`${d(id)}/versions`).then(mapVersions),
  /** A new version pointing at the old file (BR-23-6). */
  restore: (id: number, versionNo: number, body: RestoreInput) =>
    post<unknown>(`${d(id)}/versions/${versionNo}/restore`, body).then(mapDocumentDetail),
  /** 5-minute link (audited); `410 DOCUMENT_PURGED`, `409 FILE_NOT_READY`. */
  downloadUrl: (id: number, q: DownloadQuery = {}) =>
    api<unknown>(`${d(id)}/download-url`, { query: pick(q) }).then(mapDownloadUrl),
  archive: (id: number, body: ArchiveInput) =>
    post<unknown>(`${d(id)}/archive`, body).then(mapDocumentDetail),
  unarchive: (id: number, body: Ver) => post<unknown>(`${d(id)}/unarchive`, body).then(mapDocumentDetail),
  hold: (id: number, body: HoldInput) => post<unknown>(`${d(id)}/legal-hold`, body).then(mapDocumentDetail),
  release: (id: number, body: HoldInput) =>
    api<unknown>(`${d(id)}/legal-hold`, { method: 'DELETE', body }).then(mapDocumentDetail),
  accessLog: (id: number, q: PageQuery = {}) => list(`${d(id)}/access-log`, q, mapAccessLog),
  storage: () => api<unknown>('/documents/storage').then(mapStorage),
  /** `documents.expiry_tracking`; `days` 1-365 (default 60); past ones too, sorted by `validUntil`. */
  expiring: (q: { days?: number; page?: number; limit?: number } = {}) =>
    list('/documents/expiring', q, r => mapExpiring(r)),
};

export const packsService = {
  /** POST (Idem), 202 QUEUED; `409 PACK_ALREADY_RUNNING`. */
  start: (body: PackInput) => post<unknown>('/documents/packs', body, true).then(mapPack),
  /** `url` only when READY (5-minute link). */
  get: (id: number) => api<unknown>(`/documents/packs/${id}`).then(mapPack),
};

export const meDocumentsService = {
  /** ACTIVE documents the resident may see, newest first (BR-23-15). */
  list: (q: ResidentDocumentQuery = {}) => list('/me/society-documents', q, mapResidentDocument),
  /** Current version only. */
  downloadUrl: (id: number) => api<unknown>(`/me/society-documents/${id}/download-url`).then(mapDownloadUrl),
};
