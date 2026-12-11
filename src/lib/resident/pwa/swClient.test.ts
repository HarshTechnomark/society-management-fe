/** Page side of the worker (spec 25 section 11.2, BR-25-28): messages, cache ages, badge, clearing on logout. */
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { enqueue, outboxStore } from './outbox';
import { resetKvForTests } from './idb';
import {
  cacheHitStore,
  clearOfflineData,
  handleSwMessage,
  markReloadRequired,
  onSwMessage,
  resetSwClientForTests,
  setBadge,
  updateStore,
  useCachedAt,
} from './swClient';

beforeEach(() => {
  resetSwClientForTests();
  resetKvForTests();
});
afterEach(() => vi.unstubAllGlobals());

describe('service worker client', () => {
  it('records cache hits for "Last updated" and passes deep links on', () => {
    const seen = vi.fn();
    const off = onSwMessage(seen);
    const { result } = renderHook(() => useCachedAt('/me/home'));
    expect(result.current).toBeNull();
    act(() => handleSwMessage({ type: 'CACHE_HIT', path: '/me/home', storedAt: 1000, stale: true }));
    expect(result.current).toEqual({ path: '/me/home', storedAt: 1000, stale: true });
    handleSwMessage({ type: 'DEEP_LINK', url: '/notices/1' });
    expect(seen).toHaveBeenLastCalledWith({ type: 'DEEP_LINK', url: '/notices/1' });
    handleSwMessage(null);
    handleSwMessage('junk');
    expect(seen).toHaveBeenCalledTimes(2);
    off();
  });

  it('clears API caches, the outbox and cache ages on logout and society switch; keeps other caches', async () => {
    const names = new Set(['api-v1:101:1', 'api-v1:101:2', 'shell-2026.12.0', 'push-meta']);
    vi.stubGlobal('caches', {
      keys: async () => [...names],
      delete: async (n: string) => names.delete(n),
    });
    await enqueue({ kind: 'TICKET', path: '/me/tickets', body: {}, label: 'x' });
    cacheHitStore.set({ '/me/home': { path: '/me/home', storedAt: 1, stale: false } });
    await clearOfflineData();
    expect([...names]).toEqual(['shell-2026.12.0', 'push-meta']);
    expect(outboxStore.get()).toEqual([]);
    expect(cacheHitStore.get()).toEqual({});
  });

  it('sets and clears the app badge where supported', () => {
    const setAppBadge = vi.fn(async () => undefined);
    const clearAppBadge = vi.fn(async () => undefined);
    vi.stubGlobal('navigator', { ...navigator, setAppBadge, clearAppBadge });
    setBadge(5);
    setBadge(0);
    expect(setAppBadge).toHaveBeenCalledWith(5);
    expect(clearAppBadge).toHaveBeenCalled();
  });

  it('marks a required reload from app-config', () => {
    markReloadRequired(true);
    expect(updateStore.get().required).toBe(true);
  });
});
