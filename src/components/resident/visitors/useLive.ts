'use client';
import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Like `useLoad`, but `refresh()` keeps the shown data while it fetches again in the background (polls) and keeps the last
 * good answer when a background fetch fails. `reload()` shows the skeleton again.
 */
export function useLive<T>(fn: (background: boolean) => Promise<T>, key: unknown) {
  const [state, setState] = useState<{
    key: unknown;
    data: T | null;
    error: unknown;
    loading: boolean;
    at: number | null;
  }>({ key, data: null, error: null, loading: true, at: null });
  const fnRef = useRef(fn);
  useEffect(() => {
    fnRef.current = fn;
  });
  const seq = useRef(0);
  const fetchNow = useCallback(
    (background: boolean) => {
      const n = ++seq.current;
      fnRef.current(background).then(
        data => n === seq.current && setState({ key, data, error: null, loading: false, at: Date.now() }),
        error =>
          n === seq.current &&
          setState(s => (background && s.data ? s : { key, data: null, error, loading: false, at: s.at })),
      );
    },
    [key],
  );
  useEffect(() => {
    fetchNow(false);
  }, [fetchNow]);
  const current = state.key === key;
  return {
    data: current ? state.data : null,
    error: current ? state.error : null,
    loading: !current || state.loading,
    at: current ? state.at : null,
    reload: () => {
      setState(s => ({ ...s, key, loading: true, error: null }));
      fetchNow(false);
    },
    refresh: () => fetchNow(true),
  };
}
