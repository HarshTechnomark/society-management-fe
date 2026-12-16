/**
 * Pairing (spec 27 BR-27-2, BR-27-20; module 17 BR-17-3): the 8-character code, the `POST /gate/devices/pair` call
 * and the device facts handed to `engine.savePairing` (the engine owns `meta` and the encryption key).
 *
 * Pairing to ANOTHER society wipes everything the tablet holds, so it needs a confirmation that lists the unsent
 * event count. The society is only known from the pair response, so `pairTablet` returns `CONFIRM_OTHER_SOCIETY`
 * and the screen calls `finishPairing` after the guard or supervisor agrees.
 */
import { ApiError } from '@/lib/apiClient';
import { gateSignals } from '../api';
import { gateDevicesService } from '@/services/gate/devices.service';
import type { PairResult } from '@/types/gate';
import { gateConnectivity } from '../connectivity';
import type { DeviceFacts, GateEngine } from '../engine.types';

/** Module 17 BR-17-3 alphabet (no I, L, O, 0, 1). */
export const PAIRING_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const PAIRING_CODE_LENGTH = 8;

/** Upper case, spaces and hyphens removed, characters outside the alphabet dropped, at most 8. */
export function cleanPairingInput(input: string): string {
  return [...input.toUpperCase()]
    .filter(ch => PAIRING_ALPHABET.includes(ch))
    .slice(0, PAIRING_CODE_LENGTH)
    .join('');
}

/** `K7M29QXA` → `K7M2-9QXA` (as the admin app shows it). */
export const formatPairingCode = (code: string): string =>
  code.length > 4 ? `${code.slice(0, 4)}-${code.slice(4)}` : code;

export const isCompletePairingCode = (code: string): boolean =>
  code.length === PAIRING_CODE_LENGTH && [...code].every(ch => PAIRING_ALPHABET.includes(ch));

/** The facts kept in `meta` (BR-27-2). `offlineSalt` arrives with the first bootstrap. */
export function factsOf(r: PairResult): DeviceFacts {
  return {
    deviceId: r.deviceId,
    societyId: r.society.id,
    societyName: r.society.name,
    timezone: r.society.timezone,
    gateId: r.gate?.id ?? null,
    gateName: r.gate?.name ?? null,
    passPublicKey: r.passPublicKey,
    offlineSalt: null,
  };
}

/** Unsent events the confirmation lists: queued plus failed (never reached the server). */
export const unsentCount = (engine: GateEngine): number => {
  const c = engine.getState().counts;
  return c.queued + c.failed;
};

export type PairErrorKey =
  | 'gate.pair.error.invalid'
  | 'gate.pair.error.expired'
  | 'gate.pair.error.offline'
  | 'gate.pair.error.tooMany'
  | 'gate.pair.error.closed'
  | 'gate.pair.error.generic';

/** Server code → message key (never the server text, BR-27-55). */
export function pairErrorKey(e: unknown): PairErrorKey {
  if (!(e instanceof ApiError)) return 'gate.pair.error.generic';
  if (e.status === 0) return 'gate.pair.error.offline';
  if (e.code === 'PAIRING_CODE_INVALID' || e.code === 'VALIDATION_FAILED') return 'gate.pair.error.invalid';
  if (e.code === 'PAIRING_CODE_EXPIRED') return 'gate.pair.error.expired';
  if (e.status === 429) return 'gate.pair.error.tooMany';
  if (e.status === 423) return 'gate.pair.error.closed';
  return 'gate.pair.error.generic';
}

export type PairOutcome =
  | { kind: 'PAIRED'; facts: DeviceFacts; wiped: boolean }
  | {
      kind: 'CONFIRM_OTHER_SOCIETY';
      facts: DeviceFacts;
      previous: DeviceFacts;
      unsent: number;
    };

export interface PairDeps {
  pair: typeof gateDevicesService.pair;
  userAgent: () => string | undefined;
}
const defaultDeps: PairDeps = {
  pair: body => gateDevicesService.pair(body),
  userAgent: () => (typeof navigator !== 'undefined' ? navigator.userAgent : undefined),
};

/** Stores the facts (wiping when the society changed) and lifts the NOT_PAIRED / REVOKED block of the fetch layer. */
export async function finishPairing(engine: GateEngine, facts: DeviceFacts): Promise<{ wiped: boolean }> {
  const r = await engine.savePairing(facts);
  gateConnectivity.unblock();
  return r;
}

/**
 * The guard said No to pairing with another society. The pair call already moved the device cookie to the new
 * society, but the tablet still holds the old society's data, so that data must stay locked: the console is marked
 * not paired (engine `notPairedAt` in `meta`, `LOCKED` cache, fetch layer blocked) and stays on the Pairing screen.
 * After a reload `bootSession` sees `notPairedAt` and keeps the Pairing screen too, until a pairing finishes.
 */
export function holdPairingLock(): void {
  gateConnectivity.block('NOT_PAIRED');
  gateSignals.emit('notPaired', new ApiError(401, 'DEVICE_NOT_PAIRED', 'Pairing was cancelled.'));
}

/** Calls the pair route; asks for a confirmation before a society change (BR-27-20). Throws `ApiError`. */
export async function pairTablet(
  engine: GateEngine,
  code: string,
  deps: Partial<PairDeps> = {},
): Promise<PairOutcome> {
  const d = { ...defaultDeps, ...deps };
  const result = await d.pair({ pairingCode: code, userAgent: d.userAgent() });
  const facts = factsOf(result);
  const previous = await engine
    .getCache()
    .device()
    .catch(() => null);
  if (previous && previous.societyId !== facts.societyId)
    return { kind: 'CONFIRM_OTHER_SOCIETY', facts, previous, unsent: unsentCount(engine) };
  const { wiped } = await finishPairing(engine, facts);
  return { kind: 'PAIRED', facts, wiped };
}
