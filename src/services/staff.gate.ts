/** Module 20 FE-D calls: guard console staff and help entry (8.23, 8.24). */
import { api } from '@/lib/apiClient';
import type { GateEntryInput, PersonType } from '@/types/staff';
import { mapCheckinCode, mapEntryResult, mapGatePerson, mapInside } from './staffMappers';
import { items, pick, post } from './staffApi';

export const gateStaffService = {
  search: (q: string, personType?: PersonType) =>
    api<unknown>('/gate/staff/search', { query: pick({ q: q.trim(), personType }) }).then(d =>
      items(d).map(mapGatePerson),
    ),
  /** POST /gate/staff/lookup: exactly one of `qrPayload` or `passcode`. */
  lookup: (by: { qrPayload: string } | { passcode: string }) =>
    post<unknown>('/gate/staff/lookup', by).then(mapGatePerson),
  /** POST /gate/staff/entries: idempotent by `clientEventId` (no header); `replayed` on a repeat. */
  entry: (body: GateEntryInput) => post<unknown>('/gate/staff/entries', body).then(mapEntryResult),
  inside: () => api<unknown>('/gate/staff/inside').then(mapInside),
  checkinCode: (locationNodeId?: number) =>
    api<unknown>('/gate/staff/checkin-code', { query: pick({ locationNodeId }) }).then(mapCheckinCode),
};

/** A UUID v4 for `clientEventId` (8.24, 8.25). */
export const newClientEventId = (): string =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
        const r = (Math.random() * 16) | 0;
        return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
      });
