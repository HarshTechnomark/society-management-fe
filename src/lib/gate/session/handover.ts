/**
 * Offline shift change, session side (spec 27 BR-27-7, 6.4 "LOGGED_OUT → LOCKED (local actor)").
 *
 * When the end of a shift could not be sent, the stored `SHIFT_END` item is remembered here and the console locks.
 * The Lock screen then shows the guard tiles: the incoming guard taps their tile and types their PIN, checked against
 * the local verifier (BR-27-9), and the console runs as that guard (`LOCAL_ACTOR`). The server session is still the
 * outgoing guard's, so every event is recorded with `recordedByUserId` = the local actor (screens use
 * `useGateSession().acting`; the engine gets `localActorUserId`).
 *
 * When the stored `SHIFT_END` settles (the engine flushed the outbox under the existing session and sent it), the
 * console signs out and shows Shift Login with the incoming guard preselected so they get their own session.
 *
 * The pending handover itself lives in memory, but it is never lost on a reload: the stored `SHIFT_END` lane B item in
 * the (encrypted, persistent) outbox is the record, and `restoreOfflineHandover` rebuilds the state from it once the
 * outgoing guard's session is back (the relief guard then types their PIN on the Lock screen again). The relief
 * guard's id is kept in `meta.reliefUserId`, so Shift Login preselects them even after a reload.
 */
import { getMeta, setMeta } from '../db';
import type { EngineEvents, GateEngine } from '../engine.types';
import type { GateSessionStore, GuardRef } from '../sessionState';
import { signOutGuard } from './endShift';

export interface PendingHandover {
  outgoing: GuardRef;
  clientEventId: string;
  at: number;
}

let pending: PendingHandover | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach(l => l());

export const offlineHandover = {
  get: (): PendingHandover | null => pending,
  set(p: PendingHandover | null) {
    pending = p;
    emit();
  },
  subscribe(fn: () => void) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },
};

/** Final states of the stored end: the outgoing session is over for the console. */
const SETTLED = new Set(['APPLIED', 'CONFLICT', 'REJECTED', 'SUPERSEDED', 'EXPIRED', 'DISCARDED']);

/**
 * Watches the engine for the stored `SHIFT_END`. When it settles: logout, then `SIGNED_OUT` with the local actor (or
 * nobody) preselected. Returns the cleanup.
 */
export function watchOfflineHandover(
  engine: GateEngine,
  session: GateSessionStore,
  logout?: () => Promise<unknown>,
): () => void {
  // the relief guard is written down (meta), so a reload before the end is sent still preselects them
  let written: number | null = null;
  const offSession = session.subscribe(() => {
    const actor = session.get().localActor?.userId ?? null;
    if (!offlineHandover.get() || actor === null || actor === written) return;
    written = actor;
    void rememberRelief(engine, actor);
  });
  const offSettled = engine.on('itemSettled', (d: EngineEvents['itemSettled']) => {
    const p = offlineHandover.get();
    if (!p || d.clientEventId !== p.clientEventId || !SETTLED.has(d.status)) return;
    offlineHandover.set(null);
    const actor = session.get().localActor?.userId ?? null;
    void (async () => {
      const stored = await takeRelief(engine);
      await signOutGuard(logout);
      session.dispatch({ type: 'SIGNED_OUT', preselectUserId: actor ?? stored });
    })();
  });
  return () => {
    offSession();
    offSettled();
  };
}

async function rememberRelief(engine: GateEngine, userId: number) {
  try {
    await setMeta(await engine.db(), 'reliefUserId', userId);
  } catch {
    /* memory only */
  }
}

/** The stored relief guard (and forgets it). */
async function takeRelief(engine: GateEngine): Promise<number | null> {
  try {
    const db = await engine.db();
    const v = await getMeta(db, 'reliefUserId');
    if (v !== undefined) await db.delete('meta', 'reliefUserId');
    return typeof v === 'number' ? v : null;
  } catch {
    return null;
  }
}

/** Outbox statuses of a shift end that has not reached the server yet. */
const OPEN = new Set(['PENDING', 'SENDING', 'HELD']);

/**
 * After a reload: when the signed-in session has a stored `SHIFT_END` that is still waiting, bring back the pending
 * handover (outgoing = the session guard) and lock the console for the relief guard. Returns true when restored.
 */
export async function restoreOfflineHandover(
  engine: GateEngine,
  session: GateSessionStore,
): Promise<boolean> {
  if (offlineHandover.get()) return false;
  const items = await engine.listOutbox({ status: ['PENDING', 'SENDING', 'HELD'] }).catch(() => []);
  const end = items
    .filter(i => i.type === 'SHIFT_END' && OPEN.has(i.status))
    .sort((a, b) => b.seq - a.seq)[0];
  const s = session.get();
  if (!end || !s.guard || offlineHandover.get() || (s.phase !== 'UNLOCKED' && s.phase !== 'LOCKED'))
    return false;
  offlineHandover.set({
    outgoing: s.guard,
    clientEventId: end.clientEventId,
    at: Date.parse(end.deviceRecordedAt) || Date.now(),
  });
  if (!s.localActor) session.dispatch({ type: 'LOCK' });
  return true;
}

/** `RecordOptions` piece for relief attribution (BR-27-37): set only when the local actor is not the session user. */
export function actorOptions(s: { guard: GuardRef | null; localActor: GuardRef | null }): {
  recordedByUserId?: number;
} {
  return s.localActor && s.localActor.userId !== s.guard?.userId
    ? { recordedByUserId: s.localActor.userId }
    : {};
}
