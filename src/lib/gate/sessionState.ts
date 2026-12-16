/**
 * Console session (spec 27 6.4) as a pure reducer plus a tiny store, and the boot probe of BR-27-2. The shell routes
 * on `phase`. Part a (27.2) drives it from `src/lib/gate/session/*` (pairing, shift login, lock timer, local PIN) by
 * dispatching the events below; it does not change this file's event names.
 *
 *   UNPAIRED ──PAIRED──▶ LOGGED_OUT ──SIGNED_IN──▶ UNLOCKED ──LOCK──▶ LOCKED ──UNLOCK──▶ UNLOCKED
 *   UNLOCKED, LOCKED ──SIGNED_OUT / SESSION_LOST──▶ LOGGED_OUT
 *   any ──REVOKED──▶ REVOKED ──PAIR_AGAIN──▶ UNPAIRED ;  any ──NOT_PAIRED──▶ UNPAIRED (data kept 24 h, BR-27-20)
 */
import { ApiError } from '@/lib/apiClient';
import type { Me } from '@/types/auth';
import type { GuardTile } from '@/types/gate';
import type { DeviceFacts } from './engine.types';

export type SessionPhase = 'BOOT' | 'UNPAIRED' | 'REVOKED' | 'LOGGED_OUT' | 'UNLOCKED' | 'LOCKED';

export interface GuardRef {
  userId: number;
  name: string;
}

export interface GateSessionState {
  phase: SessionPhase;
  /** Known after pairing (meta). Null on a fresh tablet. */
  device: DeviceFacts | null;
  /** The guard of the server GATE session. */
  guard: GuardRef | null;
  /** BR-27-7: the relief guard working under the outgoing guard's session (offline shift change). */
  localActor: GuardRef | null;
  /** Shift Login preselects this guard (session expired, offline handover). */
  preselectUserId: number | null;
  /** First `401 DEVICE_NOT_PAIRED` (BR-27-20). */
  notPairedSince: number | null;
  /** True while the boot probe could not reach the server and used what the tablet knows. */
  offlineBoot: boolean;
}

export type SessionEvent =
  | { type: 'PAIRED'; device: DeviceFacts | null }
  | { type: 'NOT_PAIRED'; at: number }
  | { type: 'REVOKED' }
  | { type: 'PAIR_AGAIN' }
  | { type: 'SIGNED_IN'; guard: GuardRef }
  | { type: 'LOCAL_ACTOR'; actor: GuardRef }
  | { type: 'LOCK' }
  | { type: 'UNLOCK' }
  | { type: 'SESSION_LOST' }
  | { type: 'SIGNED_OUT'; preselectUserId?: number | null }
  | { type: 'OFFLINE_BOOT'; offline: boolean };

export const initialSession = (): GateSessionState => ({
  phase: 'BOOT',
  device: null,
  guard: null,
  localActor: null,
  preselectUserId: null,
  notPairedSince: null,
  offlineBoot: false,
});

const signedIn = (p: SessionPhase) => p === 'UNLOCKED' || p === 'LOCKED';

/** Spec 6.4. Events that do not apply to the current phase leave the state unchanged. */
export function sessionReducer(s: GateSessionState, e: SessionEvent): GateSessionState {
  if (s.phase === 'REVOKED' && e.type !== 'PAIR_AGAIN') return s;
  switch (e.type) {
    case 'PAIRED':
      if (s.phase !== 'BOOT' && s.phase !== 'UNPAIRED') return s;
      return { ...s, phase: 'LOGGED_OUT', device: e.device ?? s.device, notPairedSince: null };
    case 'NOT_PAIRED':
      return {
        ...s,
        phase: 'UNPAIRED',
        guard: null,
        localActor: null,
        notPairedSince: s.notPairedSince ?? e.at,
      };
    case 'REVOKED':
      return { ...initialSession(), phase: 'REVOKED' };
    case 'PAIR_AGAIN':
      return s.phase === 'REVOKED' ? { ...initialSession(), phase: 'UNPAIRED' } : s;
    case 'SIGNED_IN':
      if (s.phase !== 'BOOT' && s.phase !== 'LOGGED_OUT' && s.phase !== 'LOCKED') return s;
      return { ...s, phase: 'UNLOCKED', guard: e.guard, localActor: null, preselectUserId: null };
    case 'LOCAL_ACTOR':
      if (!signedIn(s.phase) && s.phase !== 'LOGGED_OUT') return s;
      return { ...s, phase: 'UNLOCKED', localActor: e.actor, preselectUserId: null };
    case 'LOCK':
      return s.phase === 'UNLOCKED' ? { ...s, phase: 'LOCKED' } : s;
    case 'UNLOCK':
      return s.phase === 'LOCKED' ? { ...s, phase: 'UNLOCKED' } : s;
    case 'SESSION_LOST':
      if (!signedIn(s.phase) && s.phase !== 'BOOT') return s;
      return {
        ...s,
        phase: 'LOGGED_OUT',
        preselectUserId: s.localActor?.userId ?? s.guard?.userId ?? null,
        guard: null,
        localActor: null,
      };
    case 'SIGNED_OUT':
      if (!signedIn(s.phase)) return s;
      return {
        ...s,
        phase: 'LOGGED_OUT',
        guard: null,
        localActor: null,
        preselectUserId: e.preselectUserId ?? null,
      };
    case 'OFFLINE_BOOT':
      return { ...s, offlineBoot: e.offline };
  }
}

/** The screen the shell shows for a phase. */
export type ShellRoute = 'boot' | 'pairing' | 'revoked' | 'shiftLogin' | 'lock' | 'ready';
export function routeFor(phase: SessionPhase): ShellRoute {
  switch (phase) {
    case 'BOOT':
      return 'boot';
    case 'UNPAIRED':
      return 'pairing';
    case 'REVOKED':
      return 'revoked';
    case 'LOGGED_OUT':
      return 'shiftLogin';
    case 'LOCKED':
      return 'lock';
    case 'UNLOCKED':
      return 'ready';
  }
}

/** The guard whose name the strip shows and who records events (`recordedByUserId` when it differs). */
export const actingGuard = (s: GateSessionState): GuardRef | null => s.localActor ?? s.guard;

// ------------------------------------------------------------------ store

export interface GateSessionStore {
  get(): GateSessionState;
  dispatch(e: SessionEvent): void;
  subscribe(fn: () => void): () => void;
}

export function createSessionStore(initial: GateSessionState = initialSession()): GateSessionStore {
  let state = initial;
  const listeners = new Set<() => void>();
  return {
    get: () => state,
    dispatch(e) {
      const next = sessionReducer(state, e);
      if (next === state) return;
      state = next;
      listeners.forEach(l => l());
    },
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };
}

// ------------------------------------------------------------------ boot probe (BR-27-2)

export interface BootDeps {
  /** `GET /gate/shift/guards` (200 = paired). */
  guards(): Promise<GuardTile[]>;
  /** `GET /auth/me` (null without a session). */
  me(): Promise<Me | null>;
  /** Device facts stored at pairing (engine cache `device()`). */
  device(): Promise<DeviceFacts | null>;
  /**
   * When the tablet is marked not paired (`meta.notPairedAt`): a pairing was cancelled or never finished, so a
   * working device cookie must not unlock the old data. Optional (tests and the fake engine leave it out).
   */
  notPairedAt?(): Promise<number | null>;
  now(): number;
}

/**
 * Decides the first screen: not paired → Pairing, revoked → Device Revoked, paired without a GATE session → Shift
 * Login, a GATE session → Gate Home. Without network a tablet that knows its device starts from what it has (the
 * installed app opens offline, BR-27-1); the last-known session (module 02 summary) keeps the guard signed in.
 */
export async function bootSession(store: GateSessionStore, deps: BootDeps): Promise<void> {
  const device = await deps.device().catch(() => null);
  let offline = false;
  try {
    await deps.guards();
  } catch (e) {
    if (e instanceof ApiError && e.code === 'DEVICE_NOT_PAIRED') {
      store.dispatch({ type: 'NOT_PAIRED', at: deps.now() });
      return;
    }
    if (e instanceof ApiError && (e.code === 'DEVICE_REVOKED' || e.code === 'SOCIETY_CLOSED')) {
      store.dispatch({ type: 'REVOKED' });
      return;
    }
    offline = true;
    if (!device) {
      // nothing known about this tablet and no server: pairing needs the network anyway
      store.dispatch({ type: 'OFFLINE_BOOT', offline: true });
      store.dispatch({ type: 'NOT_PAIRED', at: deps.now() });
      return;
    }
  }
  store.dispatch({ type: 'OFFLINE_BOOT', offline });
  const since = device && deps.notPairedAt ? await deps.notPairedAt().catch(() => null) : null;
  if (since != null) {
    store.dispatch({ type: 'NOT_PAIRED', at: since });
    return;
  }
  store.dispatch({ type: 'PAIRED', device });
  const me = await deps.me().catch(() => null);
  if (me && me.session.clientApp === 'GATE')
    store.dispatch({ type: 'SIGNED_IN', guard: { userId: me.user.id, name: me.user.name ?? '' } });
}
