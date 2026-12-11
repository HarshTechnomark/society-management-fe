/**
 * The guest's pass link `my.<host>/p/<token>` (module 25): `GET /public/passes/:token`, no sign-in. `code` and `qrToken`
 * are null unless the pass is ACTIVE; `404 PASS_NOT_FOUND` for an unknown, old or closed pass, `400 VALIDATION_FAILED`
 * for a malformed token.
 */
import { api } from '@/lib/apiClient';

export type PublicPassStatus = 'ACTIVE' | 'USED' | 'CANCELLED' | 'EXPIRED';
export type PublicPassType = 'ONE_TIME' | 'RECURRING';

export interface PublicPass {
  societyName: string;
  visitorName: string;
  passType: PublicPassType;
  status: PublicPassStatus;
  validFrom: string | null;
  validUntil: string | null;
  startDate: string | null;
  endDate: string | null;
  daysOfWeek: string[] | null;
  windowStart: string | null;
  windowEnd: string | null;
  /** The server's own validity sentence ("Today, 4:00 pm to 8:00 pm"). */
  validText: string | null;
  guestCount: number | null;
  code: string | null;
  qrToken: string | null;
}

type Raw = Record<string, unknown>;
const s = (v: unknown): string | null => (typeof v === 'string' && v !== '' ? v : null);
const STATUSES: PublicPassStatus[] = ['ACTIVE', 'USED', 'CANCELLED', 'EXPIRED'];

export function mapPublicPass(raw: unknown): PublicPass {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Raw;
  const status = STATUSES.includes(r.status as PublicPassStatus) ? (r.status as PublicPassStatus) : 'EXPIRED';
  const active = status === 'ACTIVE';
  return {
    societyName: s(r.societyName) ?? '',
    visitorName: s(r.visitorName) ?? '',
    passType: r.passType === 'RECURRING' ? 'RECURRING' : 'ONE_TIME',
    status,
    validFrom: s(r.validFrom),
    validUntil: s(r.validUntil),
    startDate: s(r.startDate),
    endDate: s(r.endDate),
    daysOfWeek: Array.isArray(r.daysOfWeek)
      ? r.daysOfWeek.filter((d): d is string => typeof d === 'string')
      : null,
    windowStart: s(r.windowStart),
    windowEnd: s(r.windowEnd),
    validText: s(r.validText),
    guestCount: typeof r.guestCount === 'number' && Number.isFinite(r.guestCount) ? r.guestCount : null,
    // never show a code for a pass that cannot be used, whatever the payload says
    code: active ? s(r.code) : null,
    qrToken: active ? s(r.qrToken) : null,
  };
}

export const publicPassService = {
  get: (token: string) =>
    api<unknown>(`/public/passes/${encodeURIComponent(token)}`, { recover: false, plan: false }).then(
      mapPublicPass,
    ),
};
