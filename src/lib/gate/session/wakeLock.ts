/**
 * Screen Wake Lock (spec 27 BR-27-12): requested at shift start and again whenever the page becomes visible (the
 * browser drops it on hide), kept for the whole shift including the Lock screen, released at sign-out. Browsers
 * without the API simply do nothing.
 */
interface SentinelLike {
  released: boolean;
  release(): Promise<void>;
}
interface WakeLockLike {
  request(type: 'screen'): Promise<SentinelLike>;
}
export interface WakeLockEnv {
  wakeLock?: WakeLockLike;
  document?: Pick<Document, 'visibilityState' | 'addEventListener' | 'removeEventListener'>;
}

export const wakeLockSupported = (env: WakeLockEnv = defaultEnv()): boolean =>
  !!env.wakeLock && typeof env.wakeLock.request === 'function';

function defaultEnv(): WakeLockEnv {
  if (typeof navigator === 'undefined') return {};
  return {
    wakeLock: (navigator as Navigator & { wakeLock?: WakeLockLike }).wakeLock,
    document: typeof document !== 'undefined' ? document : undefined,
  };
}

export interface WakeLockHandle {
  /** True while a sentinel is held. */
  held(): boolean;
  release(): void;
}

/** Holds the screen on until `release()`. Never throws. */
export function holdWakeLock(env: WakeLockEnv = defaultEnv()): WakeLockHandle {
  let sentinel: SentinelLike | null = null;
  let active = true;
  const request = async () => {
    if (!active || !wakeLockSupported(env)) return;
    if (env.document && env.document.visibilityState !== 'visible') return;
    if (sentinel && !sentinel.released) return;
    try {
      const s = await env.wakeLock!.request('screen');
      if (!active) void s.release().catch(() => undefined);
      else sentinel = s;
    } catch {
      /* low battery saver or not allowed: try again on the next visibility change */
    }
  };
  const onVisible = () => {
    if (env.document?.visibilityState === 'visible') void request();
  };
  env.document?.addEventListener('visibilitychange', onVisible);
  void request();
  return {
    held: () => !!sentinel && !sentinel.released,
    release() {
      active = false;
      env.document?.removeEventListener('visibilitychange', onVisible);
      if (sentinel && !sentinel.released) void sentinel.release().catch(() => undefined);
      sentinel = null;
    },
  };
}
