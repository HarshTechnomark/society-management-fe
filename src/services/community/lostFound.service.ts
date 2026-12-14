/** Module 26 lost and found calls (spec 8.22): browse, report, edit and the claim flow. */
import type { LostFoundInput, LostFoundListQuery, LostFoundPatch } from '@/types/community';
import { C, del, enc, get, idem, page, patch, post } from './api';
import { mapLostFound } from './mappers';

const i = (id: number) => `${C}/lost-found/${enc(id)}`;

export const lostFoundService = {
  /** Default status filter: OPEN, CLAIM_PENDING and CLAIM_ACCEPTED together. */
  list: (q: LostFoundListQuery = {}) => page(`${C}/lost-found`, q, mapLostFound),
  get: (id: number) => get<unknown>(i(id)).then(mapLostFound),
  /** Write (Idem). */
  create: (body: LostFoundInput) => idem<unknown>(`${C}/lost-found`, body).then(mapLostFound),
  update: (id: number, body: LostFoundPatch) => patch<unknown>(i(id), body).then(mapLostFound),
  remove: (id: number) => del(i(id)).then(() => undefined),
  /** "This is mine" / "I found this" (Idem); `409 LOSTFOUND_CLAIM_PENDING`. */
  claim: (id: number, body: { message: string; unitId?: number }) =>
    idem<unknown>(`${i(id)}/claim`, body).then(mapLostFound),
  accept: (id: number, version: number) =>
    post<unknown>(`${i(id)}/claim/accept`, { version }).then(mapLostFound),
  reject: (id: number, version: number, note?: string) =>
    post<unknown>(`${i(id)}/claim/reject`, note ? { version, note } : { version }).then(mapLostFound),
  withdraw: (id: number, version: number) =>
    post<unknown>(`${i(id)}/claim/withdraw`, { version }).then(mapLostFound),
  returned: (id: number, version: number, note?: string) =>
    post<unknown>(`${i(id)}/returned`, note ? { version, note } : { version }).then(mapLostFound),
  close: (id: number, version: number) => post<unknown>(`${i(id)}/close`, { version }).then(mapLostFound),
};
