'use client';
/**
 * Leaving a console screen after an offline save (spec 27 BR-27-1): the next page loads through the service worker's
 * cached shell. Without a controlling worker (first visit, unsupported browser) and without internet the page
 * cannot load, so the tablet stays on the current screen instead of showing the browser's offline page.
 */
import { useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { FAILURES_FOR_OFFLINE, gateConnectivity, type NetFacts } from './connectivity';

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
 * "Offline" is the browser's flag, or the console's own probes failing in a row (wifi without internet: the browser
 * still says online). A console that has not probed yet counts as online here.
 */
export function navigationMode(
  nav: Parameters<typeof canLoadPages>[0] = typeof navigator === 'undefined' ? undefined : navigator,
  net: Pick<NetFacts, 'onLine' | 'consecutiveFailures'> = gateConnectivity.getFacts(),
): 'client' | 'full' | 'stay' {
  if (!nav) return 'client';
  const offline = nav.onLine === false || !net.onLine || net.consecutiveFailures >= FAILURES_FOR_OFFLINE;
  if (!offline) return 'client';
  return nav.serviceWorker?.controller ? 'full' : 'stay';
}

/**
 * The click handler of a console link: lets `next/link` move while online; offline it moves with a full page load
 * (or stays) so no RSC payload is fetched. Returns true when the click was handled here (default prevented).
 */
export function offlineLinkClick(
  e: { preventDefault: () => void; defaultPrevented: boolean },
  href: string,
): boolean {
  if (e.defaultPrevented) return false;
  const mode = navigationMode();
  if (mode === 'client') return false;
  e.preventDefault();
  if (mode === 'full') window.location.assign(href);
  return true;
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
