/**
 * Module 17 gate visitor and pass routes (spec 17 8.5). Screens normally write through the engine
 * (`recordEvent` / `sendDirect`); these calls are what the engine's direct send and the read screens use.
 */
import { gateApi, gateApiList } from '@/lib/gate/api';
import type {
  EntryActionBody,
  EntryCancelBody,
  EntryCheckInBody,
  EntryDecisionBody,
  EntryDto,
  EntryListQuery,
  EntryPhotoBody,
  PassAdmitBody,
  PassAdmitResult,
  PassVerifyBody,
  PassVerifyResult,
  WalkInBody,
  WalkInResult,
} from '@/types/gate';

const post = <T>(path: string, body: unknown, idempotencyKey?: string) =>
  gateApi<T>(path, { method: 'POST', body, idempotencyKey });
const entry = (id: number, action: string) => `/gate/visitors/entries/${id}/${action}`;

export const gateVisitorsService = {
  /** `POST /gate/visitors/entries` (Idempotency-Key = `clientEventId`). */
  createEntry: (body: WalkInBody) => post<WalkInResult>('/gate/visitors/entries', body, body.clientEventId),
  getEntry: (id: number) => gateApi<EntryDto>(`/gate/visitors/entries/${id}`, { activity: false }),
  listEntries: (q: EntryListQuery = {}) =>
    gateApiList<EntryDto>('/gate/visitors/entries', {
      query: { ...q, status: q.status, overstayOnly: q.overstayOnly },
      activity: false,
    }),
  resend: (id: number, body: EntryActionBody = {}) => post<EntryDto>(entry(id, 'resend'), body),
  recordDecision: (id: number, body: EntryDecisionBody) => post<EntryDto>(entry(id, 'record-decision'), body),
  cancel: (id: number, body: EntryCancelBody) => post<EntryDto>(entry(id, 'cancel'), body),
  checkIn: (id: number, body: EntryCheckInBody = {}) => post<EntryDto>(entry(id, 'check-in'), body),
  exit: (id: number, body: EntryActionBody = {}) => post<EntryDto>(entry(id, 'exit'), body),
  photo: (id: number, body: EntryPhotoBody) => post<EntryDto>(entry(id, 'photo'), body),
};

export const gatePassesService = {
  /** `POST /gate/passes/verify` (no side effects; 10 wrong codes in 5 minutes lock code entry). */
  verify: (body: PassVerifyBody) => post<PassVerifyResult>('/gate/passes/verify', body),
  /** `POST /gate/passes/admit` (Idempotency-Key = `clientEventId`). */
  admit: (body: PassAdmitBody) => post<PassAdmitResult>('/gate/passes/admit', body, body.clientEventId),
};
