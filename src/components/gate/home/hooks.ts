'use client';
/**
 * Small hooks the part c screens share: online flag, console config and visitor settings from the engine cache
 * (the engine keeps them fresh), device facts, permissions that stay usable offline.
 */
import { useEffect, useState, useSyncExternalStore } from 'react';
import { sessionStore } from '@/lib/auth';
import type { PermissionKey } from '@/constants/permissions';
import { useEngineState, useGateEngine, useGateSession } from '@/lib/gate/GateProvider';
import type { DeviceFacts } from '@/lib/gate/engine.types';
import type { ConsoleConfig, ConsoleFeatures, GateVisitorSettings } from '@/types/gate';

/** The server is reachable (DEGRADED is slow but answering). */
export function useOnline(): boolean {
  const c = useEngineState().connectivity;
  return c === 'ONLINE' || c === 'DEGRADED';
}

/** BR-27-14: pass checks, blacklist, Inside Now and lookups need a FRESH cache. */
export const useCacheFresh = (): boolean => useEngineState().cache.state === 'FRESH';

/**
 * True when the guard holds `key`. While `/auth/me` is not known (offline boot) the screen stays usable: hiding a
 * control is only a convenience, the server checks every event (BR-27-31).
 */
export function useGatePermission(key: PermissionKey): boolean {
  return useSyncExternalStore(
    sessionStore.subscribe,
    () => {
      const me = sessionStore.get();
      return !me || me.permissions.includes(key) || me.platformPermissions.includes(key);
    },
    () => true,
  );
}

/** A checker for many keys at once (tiles); same offline rule as `useGatePermission`. */
export function useGatePermissionCheck(): (key: PermissionKey) => boolean {
  const me = useSyncExternalStore(sessionStore.subscribe, sessionStore.get, () => null);
  return (key: PermissionKey) => !me || me.permissions.includes(key) || me.platformPermissions.includes(key);
}

/** Re-runs `read` on mount and after every bootstrap (`cacheUpdated`). */
function useCached<T>(read: () => Promise<T | null>): T | null {
  const engine = useGateEngine();
  const state = useEngineState();
  const [value, setValue] = useState<T | null>(null);
  // config is refreshed without a bootstrap (sign-in, every 10 minutes): re-read when the cache facts move
  const tick = `${state.cache.state}:${state.cache.lastBootstrapAt ?? ''}:${state.ready}`;
  useEffect(() => {
    let live = true;
    const load = async () => {
      const v = await read().catch(() => null);
      if (live && v !== null) setValue(v);
    };
    void load();
    const off = engine.on('cacheUpdated', () => void load());
    return () => {
      live = false;
      off();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- read is stable per screen
  }, [engine, tick]);
  return value;
}

/** `GET /gate/console/config` as the engine cached it (refreshed at sign-in and with every bootstrap). */
export function useConsoleConfig(): ConsoleConfig | null {
  const engine = useGateEngine();
  return useCached(() => engine.getCache().config());
}

/** A feature flag, or null while the config is unknown (then the tile shows; the server decides). */
export function useFeature(key: keyof ConsoleFeatures): boolean | null {
  const cfg = useConsoleConfig();
  return cfg ? cfg.features[key] : null;
}

/** Visitor settings (approval mode, timeout, photo, grace) from the bootstrap cache. */
export function useVisitorSettings(): GateVisitorSettings | null {
  const engine = useGateEngine();
  return useCached(() => engine.getCache().settings());
}

/** Device facts (society, timezone, salt, pass key): the engine cache, else the session. */
export function useDeviceFacts(): DeviceFacts | null {
  const engine = useGateEngine();
  const session = useGateSession();
  const cached = useCached(() => engine.getCache().device());
  return cached ?? session.device;
}
