/**
 * PIN checks of the Lock screen (spec 27 BR-27-8, BR-27-7):
 * - unlock: the acting guard's PIN against the local verifier, so it works offline. When the tablet has no usable
 *   verifier (first boot after an update, expired after 7 days) and the server can be reached, the PIN is checked by
 *   `POST /gate/shift/login` for the same guard instead (module 17 resumes the open shift on this device) and a new
 *   verifier is saved.
 * - relief guard: only the local verifier; a guard without one sees "Internet needed to start your shift".
 */
import type { GateLanguage } from '@/types/gate';
import type { GateEngine } from '../engine.types';
import { verifyLocalPin, type LocalPinResult } from './localGuards';
import { shiftSignIn, type LoginFailure, type LoginDeps } from './login';

export type UnlockResult = LocalPinResult | { ok: false; reason: 'SERVER'; failure: LoginFailure };

export async function unlockWithPin(
  engine: GateEngine,
  input: { userId: number; pin: string; online: boolean; language: GateLanguage; now: number },
  deps: Partial<LoginDeps> = {},
): Promise<UnlockResult> {
  const [db, key] = await Promise.all([engine.db(), engine.dataKey()]);
  const local = await verifyLocalPin(db, key, input.userId, input.pin, input.now);
  if (local.ok || (local.reason !== 'NONE' && local.reason !== 'EXPIRED') || !input.online) return local;
  const r = await shiftSignIn(
    engine,
    { userId: input.userId, pin: input.pin, language: input.language },
    { now: () => input.now, ...deps },
  );
  return r.ok ? { ok: true } : { ok: false, reason: 'SERVER', failure: r.failure };
}

/** Relief guard (local actor) PIN: local verifier only. */
export async function reliefPinCheck(
  engine: GateEngine,
  input: { userId: number; pin: string; now: number },
): Promise<LocalPinResult> {
  const [db, key] = await Promise.all([engine.db(), engine.dataKey()]);
  return verifyLocalPin(db, key, input.userId, input.pin, input.now);
}
