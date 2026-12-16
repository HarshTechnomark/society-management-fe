/** Module 17 shift routes for the console (spec 17 8.4; spec 27 BR-27-2 to 27-6). */
import { gateApi } from '@/lib/gate/api';
import type {
  GuardTile,
  SetPinBody,
  SetPinResult,
  ShiftEndBody,
  ShiftEndResult,
  ShiftLoginBody,
  ShiftLoginResult,
} from '@/types/gate';

export const gateShiftService = {
  /**
   * `GET /gate/shift/guards` (no session, device cookie only). 200 = paired; `401 DEVICE_NOT_PAIRED` / `DEVICE_REVOKED`
   * raise the matching signal (BR-27-2).
   */
  guards: () => gateApi<GuardTile[]>('/gate/shift/guards', { activity: false }),
  /** `POST /gate/shift/login`: issues the GATE session cookie. The PIN never leaves this call (BR-27-4). */
  login: (body: ShiftLoginBody) =>
    gateApi<ShiftLoginResult>('/gate/shift/login', { method: 'POST', body, recover: false }),
  /** `POST /gate/shift/pin` after a first-time OTP sign-in (needs that OTP session). */
  setPin: (body: SetPinBody) => gateApi<SetPinResult>('/gate/shift/pin', { method: 'POST', body }),
  /** `POST /gate/shift/end` (Idempotency-Key = `clientEventId`; also lane B item `SHIFT_END`). */
  end: (body: ShiftEndBody) =>
    gateApi<ShiftEndResult>('/gate/shift/end', {
      method: 'POST',
      body,
      idempotencyKey: body.clientEventId,
    }),
  acknowledgeHandover: (shiftId: number, note?: string) =>
    gateApi<unknown>(`/gate/shift/handovers/${shiftId}/acknowledge`, {
      method: 'POST',
      body: note ? { note } : {},
    }),
};
