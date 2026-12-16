/**
 * The console registers the one service worker (`public/sw.js`, scope `/`) itself (spec 27 BR-27-1, BR-27-33):
 * without it a reload or a navigation without internet shows the browser's offline page, and Background Sync
 * `sa-gate-sync` never fires. Once the worker is active, the tab sends `GATE_WARM` with the files it loaded before
 * the worker controlled it (built chunks, pages), so the cached console shell can start offline.
 */
export const GATE_SW_URL = '/sw.js';
export const GATE_SW_SCOPE = '/';

/** Same-origin files this page loaded: resource timing entries, scripts, style sheets and the page itself. */
export function loadedUrls(win: Window = window): string[] {
  const urls = new Set<string>();
  try {
    for (const e of win.performance?.getEntriesByType?.('resource') ?? []) urls.add(e.name);
  } catch {
    /* no resource timing */
  }
  const doc = win.document;
  doc?.querySelectorAll?.('script[src]').forEach(s => urls.add((s as HTMLScriptElement).src));
  doc
    ?.querySelectorAll?.('link[rel="stylesheet"][href], link[rel="manifest"][href]')
    .forEach(l => urls.add((l as HTMLLinkElement).href));
  urls.add(win.location.href);
  const origin = win.location.origin;
  return [...urls].filter(u => {
    try {
      return new URL(u, origin).origin === origin;
    } catch {
      return false;
    }
  });
}

let started: Promise<ServiceWorkerRegistration | null> | null = null;

/** Registers `/sw.js` once per page and warms its cache. No-op (null) where service workers are missing. */
export function registerGateServiceWorker(
  nav: Navigator | undefined = typeof navigator === 'undefined' ? undefined : navigator,
  win: Window | undefined = typeof window === 'undefined' ? undefined : window,
): Promise<ServiceWorkerRegistration | null> {
  if (!nav || !win || !('serviceWorker' in nav) || !nav.serviceWorker) return Promise.resolve(null);
  started ??= (async () => {
    try {
      const reg = await nav.serviceWorker.register(GATE_SW_URL, { scope: GATE_SW_SCOPE });
      const ready = await nav.serviceWorker.ready;
      (ready.active ?? reg.active)?.postMessage({ type: 'GATE_WARM', urls: loadedUrls(win) });
      return reg;
    } catch {
      return null;
    }
  })();
  return started;
}

export function resetGateSwForTests() {
  started = null;
}
