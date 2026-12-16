/**
 * Kiosk and fullscreen (spec 27 BR-27-11) and the first-gesture audio unlock (BR-27-58).
 *
 * - The console must run as the installed app (`display-mode: fullscreen` or `standalone`) or in browser fullscreen
 *   when `console.requireFullscreen` is on; otherwise the Kiosk Help card covers everything except SOS.
 * - Fullscreen is requested on the first tap after launch and again after any exit (browsers allow it only inside a
 *   user gesture).
 * - Back is trapped: it goes to the previous console screen and does nothing on Gate Home.
 * The context menu block and `overscroll-behavior: none` / `user-select: none` live in the shell and `gate.css`.
 */
export interface KioskEnv {
  matchMedia?: (q: string) => { matches: boolean };
  document?: {
    fullscreenElement: Element | null;
    documentElement: { requestFullscreen?: (o?: FullscreenOptions) => Promise<void> };
    fullscreenEnabled?: boolean;
  };
}

const env0 = (): KioskEnv => ({
  matchMedia: typeof window !== 'undefined' && window.matchMedia ? q => window.matchMedia(q) : undefined,
  document: typeof document !== 'undefined' ? document : undefined,
});

/** Installed app (fullscreen or standalone display mode). */
export function isInstalledApp(env: KioskEnv = env0()): boolean {
  const mm = env.matchMedia;
  if (!mm) return false;
  return mm('(display-mode: fullscreen)').matches || mm('(display-mode: standalone)').matches;
}

export const isFullscreen = (env: KioskEnv = env0()): boolean => !!env.document?.fullscreenElement;

/** Pure: BR-27-11 decision. */
export const needsKioskHelp = (f: { requireFullscreen: boolean; installed: boolean; fullscreen: boolean }) =>
  f.requireFullscreen && !f.installed && !f.fullscreen;

/** Asks for fullscreen (inside a gesture). Resolves true when the page is fullscreen afterwards. */
export async function requestFullscreen(env: KioskEnv = env0()): Promise<boolean> {
  const doc = env.document;
  if (!doc) return false;
  if (doc.fullscreenElement) return true;
  const req = doc.documentElement.requestFullscreen;
  if (typeof req !== 'function') return false;
  try {
    await req.call(doc.documentElement, { navigationUI: 'hide' });
    return !!doc.fullscreenElement;
  } catch {
    return false;
  }
}

/** Gate Home paths: `/gate` (app host) and `/` (the `gate.` host serves `/` as the console). */
export const isGateHome = (pathname: string): boolean =>
  pathname === '/' || pathname === '/gate' || pathname === '/gate/';

/**
 * Traps Back (BR-27-11). On Gate Home an extra history entry sits on top; a Back press pops it and we push it again,
 * so Home never leaves the console. On other screens Back works as normal (previous console screen).
 * Returns the cleanup.
 */
export function trapBackButton(win: Window = window): () => void {
  const pushTrap = () => win.history.pushState({ gateTrap: true }, '');
  const onPop = () => {
    if (isGateHome(win.location.pathname) && !(win.history.state as { gateTrap?: boolean } | null)?.gateTrap)
      pushTrap();
  };
  if (isGateHome(win.location.pathname) && !(win.history.state as { gateTrap?: boolean } | null)?.gateTrap)
    pushTrap();
  win.addEventListener('popstate', onPop);
  return () => win.removeEventListener('popstate', onPop);
}

// ------------------------------------------------------------------ audio (BR-27-58)

let audioCtx: AudioContext | null = null;

/**
 * Creates and resumes the Web Audio context and plays a silent buffer (browsers need a gesture). Call it from the
 * first tap of Shift Login. Returns the context (null without Web Audio). The sound engine of 27.8 reuses it.
 */
export function unlockGateAudio(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor =
    window.AudioContext ??
    (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  try {
    audioCtx ??= new Ctor();
    void audioCtx.resume().catch(() => undefined);
    const buffer = audioCtx.createBuffer(1, 1, 22_050);
    const src = audioCtx.createBufferSource();
    src.buffer = buffer;
    src.connect(audioCtx.destination);
    src.start(0);
  } catch {
    /* no sound: the visual alarm still works */
  }
  return audioCtx;
}
export const gateAudioContext = (): AudioContext | null => audioCtx;
