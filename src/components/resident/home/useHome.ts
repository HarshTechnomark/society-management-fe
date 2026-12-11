'use client';
/**
 * Data of the Home tab (spec 25 sections 8.1, 11.5, BR-25-3, BR-25-17):
 * - one `GET /me/home?unitId=&touch=1` on a foreground load; a card Retry refetches that card only (`cards=<key>`);
 * - the last answer per user, society and flat is kept in memory so an offline or failed reload still shows it with
 *   "Last updated" (11.13); it is dropped on a society switch or sign-out (`onResidentScopeReset`);
 * - the app has no socket client yet, so Home polls `cards=visitors,dues` every 30 s while the page is visible and
 *   online (BR-25-17);
 * - `404 UNIT_NOT_FOUND` reloads the flats (the shell then shows "You no longer have access" and remounts Home).
 * Visitor decisions are optimistic (BR-25-20).
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError } from '@/lib/apiClient';
import { useMe } from '@/lib/auth';
import { rememberAdminAppUrl } from '@/lib/resident/adminApp';
import { loadUnits, onResidentScopeReset, useActiveUnit } from '@/lib/resident/units';
import { useOnline } from '@/lib/resident/online';
import { residentService } from '@/services/resident.service';
import type { HomeCardKey, HomeCards, HomeData } from '@/types/resident';

const POLL_MS = 30_000;
const POLLED: HomeCardKey[] = ['visitors', 'dues'];

const cache = new Map<string, { data: HomeData; at: number }>();
onResidentScopeReset(() => cache.clear());

/** Drops the cached Home answers (tests, sign-out). */
export const resetHomeCache = () => cache.clear();

export interface HomeState {
  data: HomeData | null;
  error: unknown;
  /** True until the first answer (or failure) for this flat. */
  loading: boolean;
  /** When `data` was fetched (ms); shown as "Last updated" when it is a cached copy. */
  loadedAt: number | null;
  /** True when `data` is a cached copy because the last reload failed. */
  fromCache: boolean;
  /** Cards being refetched (card Retry). */
  refreshing: HomeCardKey[];
}

export function useHome() {
  const { me } = useMe(false);
  const { units, activeUnitId, error: unitsError } = useActiveUnit();
  const online = useOnline();
  const societyId = me?.activeSocietyId ?? null;
  const ready = !!me && !!societyId && (units !== null || !!unitsError);
  const key = me && societyId ? `${me.user.id}:${societyId}:${activeUnitId ?? ''}` : null;

  const [state, setState] = useState<HomeState>(() => {
    const hit = key ? cache.get(key) : undefined;
    return {
      data: hit?.data ?? null,
      error: null,
      loading: !hit,
      loadedAt: hit?.at ?? null,
      fromCache: !!hit,
      refreshing: [],
    };
  });
  const unitRef = useRef(activeUnitId);
  const stateRef = useRef(state);
  useEffect(() => {
    unitRef.current = activeUnitId;
    stateRef.current = state;
  });

  const load = useCallback(
    async (touch = true) => {
      if (!key) return;
      setState(s => ({ ...s, loading: !s.data, error: null }));
      try {
        const data = await residentService.home({ unitId: unitRef.current, touch });
        const at = Date.now();
        cache.set(key, { data, at });
        rememberAdminAppUrl(data);
        setState({ data, error: null, loading: false, loadedAt: at, fromCache: false, refreshing: [] });
      } catch (error) {
        if (error instanceof ApiError && error.code === 'UNIT_NOT_FOUND') void loadUnits(true);
        const hit = cache.get(key);
        setState(s => ({
          ...s,
          data: s.data ?? hit?.data ?? null,
          loadedAt: s.loadedAt ?? hit?.at ?? null,
          fromCache: !!(s.data ?? hit),
          error,
          loading: false,
        }));
      }
    },
    [key],
  );

  /** Refetches some cards only and merges them (card Retry, polling). A failed card retry shows ERROR again. */
  const refreshCards = useCallback(
    async (cards: HomeCardKey[], quiet = false) => {
      if (!key) return;
      if (!quiet) setState(s => ({ ...s, refreshing: [...new Set([...s.refreshing, ...cards])] }));
      try {
        const part = await residentService.home({ unitId: unitRef.current, cards }, { activity: !quiet });
        setState(s => {
          if (!s.data) return { ...s, refreshing: s.refreshing.filter(k => !cards.includes(k)) };
          const data: HomeData = { ...s.data, cards: { ...s.data.cards, ...pick(part.cards, cards) } };
          const at = Date.now();
          cache.set(key, { data, at });
          return { ...s, data, refreshing: s.refreshing.filter(k => !cards.includes(k)) };
        });
      } catch {
        setState(s => {
          const next = { ...s, refreshing: s.refreshing.filter(k => !cards.includes(k)) };
          if (quiet || !s.data) return next;
          const failed = Object.fromEntries(cards.map(k => [k, { status: 'ERROR', code: 'UPSTREAM_ERROR' }]));
          return { ...next, data: { ...s.data, cards: { ...s.data.cards, ...failed } as HomeCards } };
        });
      }
    },
    [key],
  );

  /** Optimistic: the visitor leaves the pending list at once; the returned function puts it back on failure. */
  const dropPending = useCallback((entryId: number) => {
    const before = stateRef.current.data?.cards.visitors;
    setState(s => {
      const v = s.data?.cards.visitors;
      if (!s.data || !v || (v.status !== 'OK' && v.status !== 'EMPTY')) return s;
      const visitors = { ...v, pending: v.pending.filter(p => p.entryId !== entryId) };
      return { ...s, data: { ...s.data, cards: { ...s.data.cards, visitors } } };
    });
    return () =>
      setState(s =>
        s.data ? { ...s, data: { ...s.data, cards: { ...s.data.cards, visitors: before } } } : s,
      );
  }, []);

  useEffect(() => {
    if (ready) void load(true);
  }, [ready, load]);

  // BR-25-17: no socket yet, so poll visitors and dues while visible and online
  const hasPolled =
    !!state.data &&
    POLLED.some(k => {
      const c = state.data?.cards[k];
      return c && c.status !== 'HIDDEN';
    });
  useEffect(() => {
    if (!ready || !online || !hasPolled) return;
    const id = window.setInterval(() => {
      if (document.visibilityState === 'visible') void refreshCards(POLLED, true);
    }, POLL_MS);
    return () => window.clearInterval(id);
  }, [ready, online, hasPolled, refreshCards]);

  return { ...state, ready, hasSociety: !!societyId, load, refreshCards, dropPending };
}

function pick(cards: HomeCards, keys: HomeCardKey[]): HomeCards {
  const out: HomeCards = {};
  for (const k of keys) if (cards[k]) (out as Record<string, unknown>)[k] = cards[k];
  return out;
}
