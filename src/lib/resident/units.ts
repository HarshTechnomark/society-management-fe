/**
 * Flats of the active society and the active flat (spec 25 BR-25-7 to BR-25-11, 11.3, 11.12).
 * - The active unit is client state; `PUT /me/active-unit` only stores the default for next time (fire and forget).
 * - Per-flat screens (Home, Pay, Visitors, Help) read `useActiveUnit()` and reload when it changes; per-society screens
 *   (Notices, Community, finances, Profile) do not.
 * - A society switch leaves the old society's realtime rooms and drops every society-keyed cache BEFORE
 *   `POST /auth/switch-society` (`onResidentScopeReset` hooks), then reloads `app-config`, entitlements and units.
 */
import { useEffect, useSyncExternalStore } from 'react';
import { sessionStore, setMe } from '@/lib/auth';
import { entitlementsStore, loadEntitlements } from '@/lib/entitlements';
import { authService } from '@/services/auth.service';
import { residentService } from '@/services/resident.service';
import type { Me } from '@/types/auth';
import type { MyUnit } from '@/types/resident';
import { loadAppConfig, resetAppConfig } from './appConfig';
import { createStore } from './store';

interface State {
  /** `${userId}:${societyId}` the list belongs to. */
  key: string | null;
  units: MyUnit[] | null;
  activeUnitId: number | null;
  loading: boolean;
  error: unknown;
}
export const unitsStore = createStore<State>({
  key: null,
  units: null,
  activeUnitId: null,
  loading: false,
  error: null,
});

const scopeKey = (me: Me | null = sessionStore.get()) =>
  me?.activeSocietyId ? `${me.user.id}:${me.activeSocietyId}` : null;

// ---------------------------------------------------------------- scope events

export type ScopeChange =
  | { kind: 'unit'; unitId: number | null }
  | { kind: 'society'; societyId: number | null }
  /** A flat the screen or the stored default named is no longer the caller's (BR-25-9). */
  | { kind: 'unit-gone'; label: string | null };
const scopeListeners = new Set<(c: ScopeChange) => void>();
const resetHooks = new Set<() => void | Promise<void>>();

/** Listen to flat and society changes (refetch per-flat data, show the "no longer have access" toast). */
export function onResidentScopeChange(fn: (c: ScopeChange) => void): () => void {
  scopeListeners.add(fn);
  return () => {
    scopeListeners.delete(fn);
  };
}
const emitScope = (c: ScopeChange) => scopeListeners.forEach(l => l(c));

/**
 * Register what must be dropped when the society changes or the user signs out (BR-25-11, BR-25-28): realtime rooms,
 * in-memory caches, IndexedDB `passes` / `outbox`, service worker caches. Hooks run before the switch request.
 */
export function onResidentScopeReset(fn: () => void | Promise<void>): () => void {
  resetHooks.add(fn);
  return () => {
    resetHooks.delete(fn);
  };
}

/** Runs every reset hook and drops the module 25 client state (logout, society switch). */
export async function resetResidentScope(): Promise<void> {
  for (const h of [...resetHooks]) {
    try {
      await h();
    } catch {
      /* a cache that cannot be cleared must not block the switch */
    }
  }
  resetAppConfig();
  entitlementsStore.set(null);
  resetUnits();
}

// ---------------------------------------------------------------- units

/** Drops the flats (logout, tests). */
export function resetUnits() {
  unitsStore.set({ key: null, units: null, activeUnitId: null, loading: false, error: null });
}

/** BR-25-8: the current choice if still held, else the stored default, else the first (server order). */
export function chooseActiveUnit(
  units: MyUnit[],
  current: number | null,
  stored: number | null,
): number | null {
  if (current && units.some(u => u.unitId === current)) return current;
  if (stored && units.some(u => u.unitId === stored)) return stored;
  return units[0]?.unitId ?? null;
}

let loading: Promise<MyUnit[] | null> | null = null;
/**
 * True while a society switch runs: the session still names the old society, so no screen may load its flats (Home
 * would then ask `/me/home` with the old flat after the server switched, `404 UNIT_NOT_FOUND`).
 */
let switching = false;
export const isSwitchingSociety = () => switching;

/** Loads the flats of the active society (`GET /me/units`). */
export function loadUnits(force = false): Promise<MyUnit[] | null> {
  const key = scopeKey();
  if (!key || switching) return Promise.resolve(null);
  const s = unitsStore.get();
  if (!force && s.key === key && s.units) return Promise.resolve(s.units);
  unitsStore.set({
    ...s,
    loading: true,
    error: null,
    key,
    ...(s.key === key ? {} : { units: null, activeUnitId: null }),
  });
  loading ??= residentService
    .units()
    .then(r => {
      const prev = unitsStore.get();
      const active = chooseActiveUnit(r.units, prev.key === key ? prev.activeUnitId : null, r.defaultUnitId);
      if (prev.key === key && prev.activeUnitId && prev.activeUnitId !== active) {
        const gone = prev.units?.find(u => u.unitId === prev.activeUnitId);
        emitScope({ kind: 'unit-gone', label: gone?.label ?? null });
      }
      unitsStore.set({ key, units: r.units, activeUnitId: active, loading: false, error: null });
      return r.units;
    })
    .catch((error: unknown) => {
      unitsStore.set({ ...unitsStore.get(), loading: false, error });
      return null;
    })
    .finally(() => {
      loading = null;
    });
  return loading;
}

/** The active flat id, for services that send `unitId` (BR-25-21). */
export const getActiveUnitId = (): number | null => {
  const s = unitsStore.get();
  return s.key === scopeKey() ? s.activeUnitId : null;
};

/** Switches the flat: local state at once, the default stored in the background (11.3). */
export function setActiveUnit(unitId: number) {
  const s = unitsStore.get();
  if (!s.units?.some(u => u.unitId === unitId) || s.activeUnitId === unitId) return;
  unitsStore.set({ ...s, activeUnitId: unitId });
  emitScope({ kind: 'unit', unitId });
  void residentService.setActiveUnit(unitId).catch(() => undefined);
}

/**
 * Switches society (BR-25-11): reset hooks first (rooms left, caches dropped), then `POST /auth/switch-society`, then
 * the new session, `app-config`, entitlements and units. Errors (`403 MEMBERSHIP_NOT_ACTIVE`,
 * `403 SUPPORT_SESSION_LOCKED`) are thrown for the caller to show; the old session stays.
 */
export async function switchSociety(societyId: number): Promise<Me> {
  switching = true;
  let me: Me;
  try {
    await resetResidentScope();
    me = await authService.switchSociety(societyId);
  } catch (e) {
    // the switch did not happen: the old society comes back
    switching = false;
    void loadAppConfig(true);
    void loadUnits(true);
    throw e;
  }
  switching = false;
  setMe(me);
  emitScope({ kind: 'society', societyId: me.activeSocietyId });
  await Promise.all([loadEntitlements(true), loadAppConfig(true), loadUnits(true)]);
  return me;
}

/** The flats of the active society and the active one; loads them once a society is active. */
export function useActiveUnit(): {
  units: MyUnit[] | null;
  activeUnit: MyUnit | null;
  activeUnitId: number | null;
  loading: boolean;
  error: unknown;
  setActiveUnit: (unitId: number) => void;
  reload: () => void;
} {
  const s = useSyncExternalStore(unitsStore.subscribe, unitsStore.get, () => unitsStore.get());
  const key = useSyncExternalStore(
    sessionStore.subscribe,
    () => scopeKey(),
    () => null,
  );
  useEffect(() => {
    if (key && s.key !== key && !s.loading) void loadUnits(true);
  }, [key, s.key, s.loading]);
  const mine = !!key && s.key === key;
  const units = mine ? s.units : null;
  const activeUnitId = mine ? s.activeUnitId : null;
  return {
    units,
    activeUnit: units?.find(u => u.unitId === activeUnitId) ?? null,
    activeUnitId,
    loading: mine ? s.loading : !!key,
    error: mine ? s.error : null,
    setActiveUnit,
    reload: () => void loadUnits(true),
  };
}
