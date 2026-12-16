'use client';
/**
 * Leaving a console screen after an offline save (spec 27 BR-27-1): the next page loads through the service worker's
 * cached shell. Without a controlling worker (first visit, unsupported browser) and without internet the page
 * cannot load, so the tablet stays on the current screen instead of showing the browser's offline page.
 */
import { useCallback } from 'react';
import { useRouter } from 'next/navigation';

export function canLoadPages(
  nav:
    | (Pick<Navigator, 'onLine'> & { serviceWorker?: { controller: unknown } | undefined })
    | undefined = typeof navigator === 'undefined' ? undefined : navigator,
): boolean {
  if (!nav) return true;
  return nav.onLine !== false || !!nav.serviceWorker?.controller;
}

/**
 * Online: client navigation. Offline with the worker: a full page load (the worker serves the cached page or shell;
 * a client navigation would first try the RSC payload and log "Failed to fetch RSC payload"). Offline without it: stay.
 */
export function navigationMode(
  nav: Parameters<typeof canLoadPages>[0] = typeof navigator === 'undefined' ? undefined : navigator,
): 'client' | 'full' | 'stay' {
  if (!nav || nav.onLine !== false) return 'client';
  return nav.serviceWorker?.controller ? 'full' : 'stay';
}

/** `go(path)`: moves the way the page can load (see `navigationMode`); false when it stays. */
export function useGateNavigate() {
  const router = useRouter();
  return useCallback(
    (path: string) => {
      const mode = navigationMode();
      if (mode === 'stay') return false;
      if (mode === 'full') window.location.assign(path);
      else router.push(path);
      return true;
    },
    [router],
  );
}
