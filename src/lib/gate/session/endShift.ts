/**
 * Simple End shift (spec 27 BR-27-6, BR-27-7; the full handover screen is 27.7):
 *   1. flush the outbox for up to 10 seconds (events that remain stay queued under the guard who recorded them);
 *   2. `POST /gate/shift/end` with the checklist and note (`Idempotency-Key` = `clientEventId`);
 *   3. `POST /auth/logout` and clear the in-memory user.
 * Pairing, caches, local PIN verifiers and the outbox are kept. When the end cannot be sent (no network) it is stored
 * as a lane B `SHIFT_END` outbox item with the same `clientEventId` ("Handover saved") and the console moves to the
 * offline shift change of BR-27-7 (see `handover.ts`).
 *
 * Module 17 needs every checklist key answered (`HANDOVER_CHECKLIST_INCOMPLETE` otherwise), so an unticked item is
 * sent as `false`.
 */
import { ApiError } from '@/lib/apiClient';
import { setMe } from '@/lib/auth';
import { authService } from '@/services/auth.service';
import { gateShiftService } from '@/services/gate/shift.service';
import { HANDOVER_CHECKLIST_KEYS, type HandoverChecklist, type ShiftEndBody } from '@/types/gate';
import { isNetworkError } from '../api';
import { gateClock } from '../clock';
import { uuid } from '../crypto';
import type { GateEngine } from '../engine.types';

export const FLUSH_LIMIT_MS = 10_000;

/** Every key answered: ticked items true, the rest false. */
export function fullChecklist(ticked: HandoverChecklist = {}): Required<HandoverChecklist> {
  return Object.fromEntries(
    HANDOVER_CHECKLIST_KEYS.map(k => [k, ticked[k] === true]),
  ) as Required<HandoverChecklist>;
}

/** Codes after which the shift is over for the console anyway (nothing open, or the plan has no handover log). */
const ENDED_ANYWAY = new Set(['SHIFT_NOT_FOUND', 'FEATURE_NOT_IN_PLAN']);

export type EndShiftOutcome =
  | { kind: 'ENDED' }
  | { kind: 'SAVED_OFFLINE'; clientEventId: string }
  | { kind: 'FAILED'; code: string; requestId?: string };

export interface EndShiftDeps {
  end: typeof gateShiftService.end;
  logout: () => Promise<unknown>;
  nowIso: () => string;
  flushLimitMs: number;
  sleep: (ms: number) => Promise<void>;
}
const defaults: EndShiftDeps = {
  end: body => gateShiftService.end(body),
  logout: () => authService.logout(),
  nowIso: () => gateClock.nowIso(),
  flushLimitMs: FLUSH_LIMIT_MS,
  sleep: ms => new Promise(r => setTimeout(r, ms)),
};

/** Runs `engine.syncNow()` but gives up waiting after `limitMs`. */
export async function flushFor(engine: GateEngine, limitMs: number, sleep = defaults.sleep): Promise<void> {
  await Promise.race([engine.syncNow().catch(() => undefined), sleep(limitMs)]);
}

/** Signs the server session out and forgets the user (errors ignored: the cookie expires anyway). */
export async function signOutGuard(logout: () => Promise<unknown> = defaults.logout): Promise<void> {
  try {
    await logout();
  } catch {
    /* ignore */
  }
  setMe(null);
}

export async function endShift(
  engine: GateEngine,
  input: { checklist?: HandoverChecklist; note?: string; handoverToUserId?: number },
  deps: Partial<EndShiftDeps> = {},
): Promise<EndShiftOutcome> {
  const d = { ...defaults, ...deps };
  await flushFor(engine, d.flushLimitMs, d.sleep);
  const note = input.note?.trim();
  const body: ShiftEndBody = {
    checklist: fullChecklist(input.checklist),
    ...(note ? { note } : {}),
    ...(input.handoverToUserId ? { handoverToUserId: input.handoverToUserId } : {}),
    clientEventId: uuid(),
    deviceRecordedAt: d.nowIso(),
  };
  try {
    await d.end(body);
  } catch (e) {
    if (isNetworkError(e)) {
      await engine.recordEvent('SHIFT_END', body, { direct: false, clientEventId: body.clientEventId });
      return { kind: 'SAVED_OFFLINE', clientEventId: body.clientEventId! };
    }
    if (!(e instanceof ApiError)) return { kind: 'FAILED', code: 'UNKNOWN_ERROR' };
    if (!ENDED_ANYWAY.has(e.code)) return { kind: 'FAILED', code: e.code, requestId: e.requestId };
  }
  await signOutGuard(d.logout);
  return { kind: 'ENDED' };
}
