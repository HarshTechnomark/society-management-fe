/**
 * Console code not needed for the first paint of Gate Home (spec 27 BR-27-64: first screen at most 250 KB gzip with
 * the chosen language): loaded when first used, and fetched once the console is idle (`prefetchGateChunks`) so the
 * service worker has them cached before the tablet goes offline (built chunks are cached on fetch).
 */
export const lazyGate = {
  pairing: () => import('@/components/gate/auth/PairingScreen'),
  revoked: () => import('@/components/gate/auth/DeviceRevokedScreen'),
  device: () => import('@/components/gate/device/DeviceEffects'),
  sound: () => import('@/lib/gate/behaviour/sound'),
  records: () => import('@/lib/gate/records/store'),
};

/** Loads every lazy console chunk in the background (errors ignored: the next use tries again). */
export function prefetchGateChunks(): void {
  for (const load of Object.values(lazyGate)) void load().catch(() => undefined);
}

/** Runs `fn` when the browser is idle (or after `fallbackMs` without `requestIdleCallback`). Returns the cancel. */
export function whenIdle(fn: () => void, fallbackMs = 2_000): () => void {
  const w = window as Window & {
    requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number;
    cancelIdleCallback?: (id: number) => void;
  };
  if (w.requestIdleCallback) {
    const id = w.requestIdleCallback(fn, { timeout: 10_000 });
    return () => w.cancelIdleCallback?.(id);
  }
  const t = setTimeout(fn, fallbackMs);
  return () => clearTimeout(t);
}
