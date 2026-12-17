'use client';
/**
 * Read-only copies of the daily lists for offline use (spec 27 5.7: notices "cached last 20", moves and renovations
 * "read", amenity "today's list is cached", parcels at the gate, keys out, building-issue categories, the local
 * courier history). Each list is ONE record in the `drafts` store, sealed with `sa_gate_key` (BR-27-13), so it is
 * deleted with the other reference data on revoke and when the cache is WIPED (BR-27-14, BR-27-19).
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError } from '@/lib/apiClient';
import { openRecord, sealRecord } from '@/lib/gate/crypto';
import type { GateEngine } from '@/lib/gate/engine.types';
import { useEngineState, useGateEngine } from '@/lib/gate/GateProvider';
import { useOnline } from '../home/hooks';

export type DailyList =
  | 'notices'
  | 'moves'
  | 'renovations'
  | 'amenityToday'
  | 'deliveries'
  | 'keysOut'
  | 'issueCategories'
  | 'buildingNodes'
  | 'broadcasts'
  | 'couriers'
  | 'guestSlots';

const recordKey = (name: DailyList) => `__daily:${name}`;

export interface Stored<T> {
  value: T;
  savedAt: number;
}

/** Seals and stores `value` (no-op before pairing, when there is no data key). */
export async function saveList<T>(engine: GateEngine, name: DailyList, value: T): Promise<void> {
  const key = await engine.dataKey();
  if (!key) return;
  const db = await engine.db();
  const id = recordKey(name);
  const sealed = await sealRecord(key, 'drafts', id, value);
  await db.put('drafts', { screen: id, updatedAt: Date.now(), sealed });
}

/** The stored copy, or null (never stored, no key, or it does not decrypt). */
export async function loadList<T>(engine: GateEngine, name: DailyList): Promise<Stored<T> | null> {
  const key = await engine.dataKey();
  if (!key) return null;
  const db = await engine.db();
  const id = recordKey(name);
  const row = await db.get('drafts', id);
  if (!row) return null;
  try {
    return { value: await openRecord<T>(key, 'drafts', id, row.sealed), savedAt: row.updatedAt };
  } catch {
    await db.delete('drafts', id).catch(() => undefined);
    return null;
  }
}

export type ListSource = 'loading' | 'server' | 'cache' | 'locked' | 'none';

export interface CachedList<T> {
  data: T | null;
  source: ListSource;
  /** When the shown copy was stored (cache) or fetched (server). */
  at: number | null;
  error: { code: string; requestId?: string } | null;
  reload: () => Promise<void>;
}

/**
 * Online: fetch, show and store. Offline or when the fetch fails: the stored copy (`source: 'cache'`), or
 * `'locked'` when `needsFresh` and the reference cache is not FRESH (BR-27-14), or `'none'`.
 */
export function useCachedList<T>(
  name: DailyList,
  fetcher: () => Promise<T>,
  opts: { needsFresh?: boolean } = {},
): CachedList<T> {
  const engine = useGateEngine();
  const online = useOnline();
  const fresh = useEngineState().cache.state === 'FRESH';
  const [state, setState] = useState<Omit<CachedList<T>, 'reload'>>({
    data: null,
    source: 'loading',
    at: null,
    error: null,
  });
  const fetchRef = useRef(fetcher);
  useEffect(() => {
    fetchRef.current = fetcher;
  });
  const needsFresh = !!opts.needsFresh;

  const load = useCallback(async () => {
    let error: CachedList<T>['error'] = null;
    if (online) {
      try {
        const data = await fetchRef.current();
        setState({ data, source: 'server', at: Date.now(), error: null });
        await saveList(engine, name, data).catch(() => undefined);
        return;
      } catch (e) {
        if (e instanceof ApiError && e.status !== 0) error = { code: e.code, requestId: e.requestId };
      }
    }
    if (needsFresh && !fresh) {
      setState({ data: null, source: 'locked', at: null, error });
      return;
    }
    const stored = await loadList<T>(engine, name).catch(() => null);
    setState(
      stored
        ? { data: stored.value, source: 'cache', at: stored.savedAt, error }
        : { data: null, source: 'none', at: null, error },
    );
  }, [engine, name, online, fresh, needsFresh]);

  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);

  return { ...state, reload: load };
}
