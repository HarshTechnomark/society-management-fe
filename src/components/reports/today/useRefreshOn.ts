import { useEffect, useRef } from 'react';

/** Calls `reload` whenever `key` changes after the first render (a Today poll), keeping the data on screen meanwhile. */
export function useRefreshOn(reload: () => void, key: unknown) {
  const last = useRef(key);
  useEffect(() => {
    if (Object.is(last.current, key)) return;
    last.current = key;
    reload();
  }, [key, reload]);
}
