/**
 * The `app-config` store (spec 25 section 8.2): what the shell may show for the active society. Loaded once per
 * session, again after a society switch (`force`) and when the tab comes back after 5 minutes hidden. Never reuse the
 * previous society's answer (11.12): `resetAppConfig()` drops it before the switch.
 */
import { useEffect, useSyncExternalStore } from 'react';
import { ApiError } from '@/lib/apiClient';
import { sessionStore } from '@/lib/auth';
import { entitlementsStore, loadEntitlements } from '@/lib/entitlements';
import { residentService } from '@/services/resident.service';
import type { AppConfig } from '@/types/resident';
import { deriveAppConfig } from './features';
import { createStore } from './store';

interface State {
  config: AppConfig | null;
  error: unknown;
  /** `${userId}:${societyId}` the config belongs to. */
  key: string | null;
}
export const appConfigStore = createStore<State>({ config: null, error: null, key: null });

let loading: Promise<AppConfig | null> | null = null;
let loadedAt = 0;

const scopeKey = () => {
  const me = sessionStore.get();
  return me ? `${me.user.id}:${me.activeSocietyId ?? ''}` : null;
};

/** Loads (or reloads with `force`) the config of the signed-in user and active society. */
export function loadAppConfig(force = false): Promise<AppConfig | null> {
  const key = scopeKey();
  const s = appConfigStore.get();
  if (!key) return Promise.resolve(null);
  if (!force && s.config && s.key === key) return Promise.resolve(s.config);
  loading ??= residentService
    .appConfig({ fresh: force })
    .catch(async (e: unknown) => {
      // The BFF route is not served yet: build the same answer from the session and the plan (`derived`).
      if (e instanceof ApiError && e.status === 404 && e.code !== 'UNIT_NOT_FOUND') {
        const me = sessionStore.get();
        const ent = entitlementsStore.get() ?? (me?.activeSocietyId ? await loadEntitlements() : null);
        return me ? deriveAppConfig(me, ent?.features ?? null) : null;
      }
      throw e;
    })
    .then(config => {
      loadedAt = Date.now();
      appConfigStore.set({ config, error: null, key });
      return config;
    })
    .catch((error: unknown) => {
      appConfigStore.set({ ...appConfigStore.get(), error, key });
      return null;
    })
    .finally(() => {
      loading = null;
    });
  return loading;
}

/** Drops the config (logout, society switch). */
export function resetAppConfig() {
  loadedAt = 0;
  appConfigStore.set({ config: null, error: null, key: null });
}

/** True when the cached config is older than `ms` (the shell refetches on `visibilitychange` after 5 minutes). */
export const appConfigOlderThan = (ms: number) => !loadedAt || Date.now() - loadedAt > ms;

/** The config of the active society; loads it once a user is signed in. */
export function useAppConfig(): { config: AppConfig | null; error: unknown; reload: () => void } {
  const state = useSyncExternalStore(appConfigStore.subscribe, appConfigStore.get, () =>
    appConfigStore.get(),
  );
  const key = useSyncExternalStore(sessionStore.subscribe, scopeKey, () => null);
  useEffect(() => {
    if (key && (state.key !== key || (!state.config && !state.error))) void loadAppConfig(state.key !== null);
  }, [key, state.key, state.config, state.error]);
  return {
    config: state.key === key ? state.config : null,
    error: state.key === key ? state.error : null,
    reload: () => void loadAppConfig(true),
  };
}
