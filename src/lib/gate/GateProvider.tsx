'use client';
/**
 * The console context: one `GateEngine` and one session store for the whole `(gate)` app. Screens use the hooks:
 *
 *   const engine = useGateEngine();            // recordEvent, sendDirect, getCache, addPhoto, syncNow …
 *   const state = useEngineState();            // counts, connectivity, clock trust, cache state (re-renders on change)
 *   const { phase, guard, dispatch } = useGateSession();
 *   const { engine, state, session } = useGate();
 *   const { show, clear } = useTakeover();      // full-screen Approved / Denied / Blacklist … (spec 11.1)
 *
 * The provider wires the signals of `api.ts` and the engine events to the session (revoked, not paired, session lost),
 * tells the engine who is signed in, loads `/auth/me` for the permission hooks once a guard is signed in, and makes the
 * shared `apiClient` of the older gate pages send a lost session to Shift Login instead of `/login`.
 */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import { configureApiClient } from '@/lib/apiClient';
import { getMe, loadMe } from '@/lib/auth';
import { gateShiftService } from '@/services/gate/shift.service';
import { gateSignals } from './api';
import { getMeta } from './db';
import type { EngineState, GateEngine } from './engine.types';
import { createEngine } from './engineFactory';
import {
  actingGuard,
  bootSession,
  createSessionStore,
  type BootDeps,
  type GateSessionState,
  type GateSessionStore,
  type GuardRef,
  type SessionEvent,
} from './sessionState';
import { createTakeoverStore, type Takeover, type TakeoverStore } from './takeover';

interface GateContextValue {
  engine: GateEngine;
  session: GateSessionStore;
  takeover: TakeoverStore;
}

const GateContext = createContext<GateContextValue | null>(null);

export interface GateProviderProps {
  children: ReactNode;
  /** Default: `createEngine()` (the interim engine until part b, then the real one). Tests pass a fake engine. */
  engine?: GateEngine;
  session?: GateSessionStore;
  takeover?: TakeoverStore;
  /** The boot probe (BR-27-2). `false` skips it (tests that start from a given phase). */
  boot?: Partial<BootDeps> | false;
}

export function GateProvider({ children, engine, session, takeover, boot }: GateProviderProps) {
  const [value] = useState<GateContextValue>(() => ({
    engine: engine ?? createEngine(),
    session: session ?? createSessionStore(),
    takeover: takeover ?? createTakeoverStore(),
  }));
  const { engine: eng, session: store } = value;

  // start the engine and run the boot probe once
  useEffect(() => {
    let live = true;
    void eng.init().then(() => {
      if (!live || boot === false) return;
      return bootSession(store, {
        guards: () => gateShiftService.guards(),
        me: () => loadMe(true),
        device: () => eng.getCache().device(),
        notPairedAt: async () => (await getMeta(await eng.db(), 'notPairedAt')) ?? null,
        now: () => Date.now(),
        ...boot,
      });
    });
    return () => {
      live = false;
      eng.stop();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per mount
  }, []);

  // server signals and engine events → session
  useEffect(() => {
    const offSignals = gateSignals.on(signal => {
      if (signal === 'notPaired') store.dispatch({ type: 'NOT_PAIRED', at: Date.now() });
      else if (signal === 'revoked' || signal === 'societyClosed') store.dispatch({ type: 'REVOKED' });
      else if (signal === 'sessionLost') store.dispatch({ type: 'SESSION_LOST' });
    });
    const offs = [
      eng.on('revoked', () => store.dispatch({ type: 'REVOKED' })),
      eng.on('notPaired', d => store.dispatch({ type: 'NOT_PAIRED', at: d.since })),
      eng.on('sessionLost', () => store.dispatch({ type: 'SESSION_LOST' })),
    ];
    // the shared apiClient (pages of modules 15-20) must not leave the console for /login
    configureApiClient({ redirect: () => store.dispatch({ type: 'SESSION_LOST' }) });
    return () => {
      offSignals();
      offs.forEach(off => off());
      configureApiClient({ redirect: url => window.location.assign(url) });
    };
  }, [eng, store]);

  // tell the engine who is signed in; load the permissions of a new GATE session
  useEffect(() => {
    const apply = () => {
      const s = store.get();
      const device = s.device;
      const signedIn = s.phase === 'UNLOCKED' || s.phase === 'LOCKED';
      eng.setSession(
        device
          ? {
              deviceId: device.deviceId,
              societyId: device.societyId,
              userId: signedIn ? (s.guard?.userId ?? null) : null,
              localActorUserId: s.localActor?.userId ?? null,
            }
          : null,
      );
      if (signedIn && getMe()?.session.clientApp !== 'GATE') void loadMe(true);
    };
    apply();
    return store.subscribe(apply);
  }, [eng, store]);

  return <GateContext.Provider value={value}>{children}</GateContext.Provider>;
}

function useGateContext(): GateContextValue {
  const v = useContext(GateContext);
  if (!v) throw new Error('Gate hooks need <GateProvider>');
  return v;
}

/** The engine (stable for the life of the console). */
export const useGateEngine = (): GateEngine => useGateContext().engine;

/** The engine state; re-renders on every change. */
export function useEngineState(): EngineState {
  const { engine } = useGateContext();
  return useSyncExternalStore(engine.subscribe, engine.getState, engine.getState);
}

export interface GateSessionView extends GateSessionState {
  dispatch: (e: SessionEvent) => void;
  /** Local actor when set, else the session guard. Use as `recordedByUserId` when it differs from `guard`. */
  acting: GuardRef | null;
}

export function useGateSession(): GateSessionView {
  const { session } = useGateContext();
  const s = useSyncExternalStore(session.subscribe, session.get, session.get);
  const dispatch = useCallback((e: SessionEvent) => session.dispatch(e), [session]);
  return useMemo(() => ({ ...s, dispatch, acting: actingGuard(s) }), [s, dispatch]);
}

/** Everything at once. */
export function useGate() {
  const { engine, session } = useGateContext();
  const state = useEngineState();
  const s = useGateSession();
  return { engine, state, session: s, sessionStore: session };
}

/** Full-screen takeovers (Approved, Denied, Timed out, Blacklist Hit, SOS, …). */
export function useTakeover(): {
  current: Takeover | null;
  show: (t: Takeover) => void;
  clear: () => void;
} {
  const { takeover } = useGateContext();
  const current = useSyncExternalStore(takeover.subscribe, takeover.get, takeover.get);
  return { current, show: takeover.show, clear: takeover.clear };
}
