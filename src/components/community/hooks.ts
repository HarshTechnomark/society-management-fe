'use client';
/**
 * Module 26 hooks shared by every part: `useCommunityConfig()` (GET /community/config, cached per society for the
 * session and dropped on a society or unit switch), `useCommunityPolling()` (30 s while the page is visible: the FE
 * has no socket client yet, spec 9.4 / BR-25-17) and `useCommunityAccess()` (permission + plan per area).
 */
import { useCallback, useEffect, useSyncExternalStore } from 'react';
import { usePolling } from '@/components/resident/visitors/usePolling';
import { hasPermission } from '@/hooks/usePermission';
import { useMe } from '@/lib/auth';
import { entitlementsStore, hasFeature, useEntitlements } from '@/lib/entitlements';
import { onResidentScopeReset } from '@/lib/resident/units';
import { communityConfigService } from '@/services/community/admin.service';
import type { CommunityConfig } from '@/types/community';
import type { Me } from '@/types/auth';
import { COMMUNITY_FEATURE, COMMUNITY_PERMS } from './keys';

/** Feed and the other open lists refresh every 30 s (spec 11.1 "New posts" pill, module 25 BR-25-17). */
export const COMMUNITY_POLL_MS = 30_000;

// ---------------------------------------------------------------- config store

interface ConfigState {
  config: CommunityConfig | null;
  error: unknown;
  loading: boolean;
}
const EMPTY: ConfigState = { config: null, error: null, loading: false };
let state: ConfigState = EMPTY;
let inflight: Promise<void> | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach(l => l());
const set = (next: ConfigState) => {
  state = next;
  emit();
};

/** Loads (or reloads) `/community/config`; concurrent callers share one request. */
export function loadCommunityConfig(force = false): Promise<void> {
  if (inflight) return inflight;
  if (state.config && !force) return Promise.resolve();
  set({ ...state, loading: true, error: null });
  inflight = communityConfigService
    .get()
    .then(
      config => set({ config, error: null, loading: false }),
      error => set({ config: null, error, loading: false }),
    )
    .finally(() => {
      inflight = null;
    });
  return inflight;
}
/** Drops the cached config (society switch, sign-out, tests). */
export function resetCommunityConfig() {
  state = EMPTY;
  inflight = null;
  emit();
}
onResidentScopeReset(resetCommunityConfig);

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

/**
 * What the caller may do in Community (spec 8.2): `canWrite`, `writeBlockedReason`, `banEndsAt`, limits, approval
 * modes. Screens draw buttons from it and never guess. `enabled = false` skips the call (no access or not in plan).
 */
export function useCommunityConfig(enabled = true) {
  const s = useSyncExternalStore(
    subscribe,
    () => state,
    () => EMPTY,
  );
  useEffect(() => {
    if (enabled && !s.config && !s.error && !inflight) void loadCommunityConfig();
  }, [enabled, s.config, s.error]);
  const reload = useCallback(() => loadCommunityConfig(true), []);
  return { config: s.config, error: s.error, loading: enabled && !s.config && !s.error, reload };
}

// ---------------------------------------------------------------- polling

/** Calls `fn` every 30 s while the page is visible and `on` is true. */
export function useCommunityPolling(fn: () => void, on = true, ms = COMMUNITY_POLL_MS) {
  usePolling(fn, ms, on);
}

// ---------------------------------------------------------------- access

/** Plan check that keeps a downgraded area readable (BR-04-18 read mode), like the module 25 destinations. */
export const communityReadable = (key: string): boolean =>
  hasFeature(key) || !!entitlementsStore.get()?.readOnlyFeatures.includes(key);

export type CommunityAreaKey = keyof typeof COMMUNITY_FEATURE;

/** True when `me` may open the resident Community area `feature` (view permission + plan). */
export function canSeeResidentArea(me: Me | null, feature: string): boolean {
  return !!me && hasPermission(me, COMMUNITY_PERMS.residentView) && communityReadable(feature);
}

/** Re-renders when entitlements load; `{ ready, me }` plus the access helpers bound to `me`. */
export function useCommunityAccess() {
  const { me, ready } = useMe();
  useEntitlements();
  return {
    ready,
    me,
    can: (key: Parameters<typeof hasPermission>[1]) => !!me && hasPermission(me, key),
    inPlan: (feature: string) => communityReadable(feature),
  };
}
