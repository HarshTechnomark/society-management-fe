/**
 * Module 25 part c: the Help tab calls that no existing FE service covers.
 * - SOS (module 17, `gate.sos.routes.ts`): `POST /me/sos`, `GET /me/sos`, `GET /me/sos/:id`, `POST /me/sos/:id/cancel`.
 * - Approval request detail (module 14): `GET /me/approval-requests/:id` (the list and cancel live in `approvals.service`).
 */
import { api, apiList, ApiError } from '@/lib/apiClient';
import { mapResidentRequest } from './approvalsMappers';
import { arr, num, numOrNull, obj, str, strOrNull } from './visitorsMappers';

export const SOS_CATEGORIES = ['MEDICAL', 'FIRE', 'SECURITY', 'ELDER', 'OTHER'] as const;
export type SosCategory = (typeof SOS_CATEGORIES)[number];
export type SosStatus = 'RAISED' | 'ACKNOWLEDGED' | 'RESOLVED' | 'CANCELLED' | 'FALSE_ALARM';
export const SOS_OPEN: SosStatus[] = ['RAISED', 'ACKNOWLEDGED'];

export interface SosAlert {
  id: number;
  status: SosStatus;
  category: SosCategory;
  unitId: number | null;
  unitLabel: string | null;
  raisedByName: string | null;
  note: string | null;
  escalationLevel: number;
  acknowledgedByName: string | null;
  acknowledgedAt: string | null;
  responderStatus: 'ON_THE_WAY' | 'REACHED' | null;
  resolvedAt: string | null;
  resolutionNote: string | null;
  version: number;
  createdAt: string;
}

export interface SosRaised {
  id: number;
  status: SosStatus;
  unitLabel: string | null;
  /** BR-17-40: an SOS for this flat was already open; `id` is that alert. */
  duplicate: boolean;
  notified: { guardsOnDuty: number; committee: number; emergencyContacts: number };
}

const oneOf = <T extends string>(v: unknown, list: readonly T[], d: T): T => {
  const s = str(v).toUpperCase() as T;
  return list.includes(s) ? s : d;
};
const STATUSES: SosStatus[] = ['RAISED', 'ACKNOWLEDGED', 'RESOLVED', 'CANCELLED', 'FALSE_ALARM'];

export function mapSos(raw: unknown): SosAlert {
  const o = obj(raw);
  const responder = str(o.responderStatus);
  return {
    id: num(o.id),
    status: oneOf(o.status, STATUSES, 'RAISED'),
    category: oneOf(o.category, SOS_CATEGORIES, 'OTHER'),
    unitId: numOrNull(o.unitId),
    unitLabel: strOrNull(o.unitLabel),
    raisedByName: strOrNull(o.raisedByName),
    note: strOrNull(o.note),
    escalationLevel: num(o.escalationLevel),
    acknowledgedByName: strOrNull(o.acknowledgedByName),
    acknowledgedAt: strOrNull(o.acknowledgedAt),
    responderStatus: responder === 'ON_THE_WAY' || responder === 'REACHED' ? responder : null,
    resolvedAt: strOrNull(o.resolvedAt),
    resolutionNote: strOrNull(o.resolutionNote),
    version: num(o.version, 1),
    createdAt: str(o.createdAt),
  };
}

export function mapSosRaised(raw: unknown): SosRaised {
  const o = obj(raw);
  const n = obj(o.notified);
  return {
    id: num(o.id),
    status: oneOf(o.status, STATUSES, 'RAISED'),
    unitLabel: strOrNull(o.unitLabel),
    duplicate: o.duplicate === true,
    notified: {
      guardsOnDuty: num(n.guardsOnDuty),
      committee: num(n.committee),
      emergencyContacts: num(n.emergencyContacts),
    },
  };
}

export const residentHelpService = {
  /**
   * 8.8.1 resident raise. `unitId` is required only with several flats (`422 SOS_UNIT_REQUIRED`). The key is made once
   * per press (BR-25-21) so a retry of the same intent does not raise twice; the API also answers an open SOS of the
   * flat with `duplicate: true` (BR-17-40).
   */
  raiseSos: (body: { category: SosCategory; unitId?: number; note?: string }, idempotencyKey: string) =>
    api<unknown>('/me/sos', { method: 'POST', body, idempotencyKey }).then(mapSosRaised),
  /** Alerts of my flats from the last 90 days, open first. */
  mySos: (limit = 20) =>
    apiList<unknown>('/me/sos', { query: { page: 1, limit } }).then(r => arr(r.data).map(mapSos)),
  /** GET /me/sos/:id: one alert of my flats (no 90-day window); null on `404 SOS_NOT_FOUND` (other flat or society). */
  sos: (id: number, opts: { background?: boolean } = {}) =>
    api<unknown>(`/me/sos/${id}`, { activity: opts.background ? false : undefined }).then(
      mapSos,
      (e: unknown) => {
        if (e instanceof ApiError && e.status === 404) return null;
        throw e;
      },
    ),
  cancelSos: (id: number, reason?: string) =>
    api<unknown>(`/me/sos/${id}/cancel`, { method: 'POST', body: reason ? { reason } : {} }).then(mapSos),

  /** Module 14 8.19 one of my requests with its timeline. */
  approvalRequest: (id: number) => api<unknown>(`/me/approval-requests/${id}`).then(mapResidentRequest),
};
