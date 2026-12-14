/** Module 26 marketplace calls (spec 8.20). Prices are paise. No payments: deals happen between neighbours. */
import type { InterestInput, ListingInput, ListingListQuery, ListingPatch } from '@/types/community';
import { C, del, enc, get, idem, page, patch, post } from './api';
import { mapListing } from './mappers';
import { obj } from '../visitorsMappers';

const l = (id: number) => `${C}/listings/${enc(id)}`;

export const listingsService = {
  list: (q: ListingListQuery = {}) => page(`${C}/listings`, q, mapListing),
  get: (id: number) => get<unknown>(l(id)).then(mapListing),
  /** Write (Idem); `contactMode CONTACT_REQUEST` needs Premium (`402`). */
  create: (body: ListingInput) => idem<unknown>(`${C}/listings`, body).then(mapListing),
  update: (id: number, body: ListingPatch) => patch<unknown>(l(id), body).then(mapListing),
  /** ACTIVE → SOLD; `{ version }` required (D12). */
  markSold: (id: number, version: number) =>
    post<unknown>(`${l(id)}/mark-sold`, { version }).then(mapListing),
  /** At most 2 renewals (`409 LISTING_RENEW_LIMIT`); `{ version }` required (D12). */
  renew: (id: number, version: number) => post<unknown>(`${l(id)}/renew`, { version }).then(mapListing),
  remove: (id: number) => del(l(id)).then(() => undefined),
  /** Masked contact request (Premium, Idem); once per 24 h. */
  interest: (id: number, body: InterestInput) =>
    idem<unknown>(`${l(id)}/interest`, body).then(d => ({ sent: obj(d).sent !== false })),
};
