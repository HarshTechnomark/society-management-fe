/** Module 26 events calls (spec 8.13-8.19): list, create, edit, state routes, RSVP, attendees and the gallery. */
import type {
  AttendeeQuery,
  CursorQuery,
  EventInput,
  EventListQuery,
  EventPatch,
  EventPhotosInput,
  RsvpInput,
} from '@/types/community';
import { api } from '@/lib/apiClient';
import { C, cursor, del, enc, get, idem, page, patch, post } from './api';
import { mapAttendee, mapEvent, mapPost, mapRsvpResult } from './mappers';

const e = (id: number) => `${C}/events/${enc(id)}`;

export const eventsService = {
  list: (q: EventListQuery = {}) => page(`${C}/events`, q, mapEvent),
  get: (id: number) => get<unknown>(e(id)).then(mapEvent),
  /** Detail refresh every 30 s (no socket client yet): does not bump the idle timer. */
  getQuiet: (id: number) => api<unknown>(e(id), { activity: false }).then(mapEvent),
  /**
   * Status of the module 11 bill of a per-head RSVP (`GET /me/invoices/:id`: ISSUED, PARTIALLY_PAID, PAID, CANCELLED);
   * the RSVP's `feeState` stays BILLED after payment. Quiet: no idle bump, no upgrade prompt.
   */
  feeInvoiceStatus: (invoiceId: number) =>
    api<unknown>(`/me/invoices/${enc(invoiceId)}`, { activity: false, plan: false }).then(r => {
      const s = (r as { status?: unknown } | null)?.status;
      return typeof s === 'string' ? s : null;
    }),
  /** Creates a DRAFT (Idem). */
  create: (body: EventInput) => idem<unknown>(`${C}/events`, body).then(mapEvent),
  update: (id: number, body: EventPatch) => patch<unknown>(e(id), body).then(mapEvent),
  /** DRAFT only (`204`). */
  remove: (id: number) => del(e(id)).then(() => undefined),
  publish: (id: number, version: number) => post<unknown>(`${e(id)}/publish`, { version }).then(mapEvent),
  submit: (id: number, version: number) => post<unknown>(`${e(id)}/submit`, { version }).then(mapEvent),
  withdraw: (id: number, version: number) => post<unknown>(`${e(id)}/withdraw`, { version }).then(mapEvent),
  approve: (id: number, version: number) => post<unknown>(`${e(id)}/approve`, { version }).then(mapEvent),
  reject: (id: number, version: number, note: string) =>
    post<unknown>(`${e(id)}/reject`, { version, note }).then(mapEvent),
  cancel: (id: number, version: number, reason: string) =>
    post<unknown>(`${e(id)}/cancel`, { version, reason }).then(mapEvent),
  /** Write except NOT_GOING; Idempotency-Key always sent (spec 8.17). */
  rsvp: (id: number, body: RsvpInput) => idem<unknown>(`${e(id)}/rsvp`, body, 'PUT').then(mapRsvpResult),
  attendees: (id: number, q: AttendeeQuery = {}) => page(`${e(id)}/rsvps`, q, mapAttendee),
  cancelRsvp: (id: number, rsvpId: number, reason: string) =>
    post<unknown>(`${e(id)}/rsvps/${enc(rsvpId)}/cancel`, { reason }).then(mapAttendee),
  photos: (id: number, q: CursorQuery = {}) => cursor(`${e(id)}/photos`, q, mapPost),
  /** 1-3 photos (Idem); creates an EVENT_PHOTO post. */
  addPhotos: (id: number, body: EventPhotosInput) => idem<unknown>(`${e(id)}/photos`, body).then(mapPost),
};
