/**
 * Install flow (spec 25 section 11.2, BR-25-19). Android and desktop Chrome: the `beforeinstallprompt` event is kept
 * and our card calls `prompt()` on a tap. iPhone and iPad Safari: three illustrated steps (Share, Add to Home Screen,
 * Add). Running standalone (`display-mode: standalone`): no card. After `appinstalled` the card disappears and the
 * Home tip `installApp` is dismissed. Timing: after the first payment or from the second visit.
 */
import { useSyncExternalStore } from 'react';
import { createStore } from '../store';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export type InstallPlatform = 'PROMPT' | 'IOS' | 'MANUAL' | 'INSTALLED';

interface InstallState {
  deferred: BeforeInstallPromptEvent | null;
  installed: boolean;
}
export const installStore = createStore<InstallState>({ deferred: null, installed: false });

const VISITS_KEY = 'sa_visits';
const PAID_KEY = 'sa_paid_once';

/** True for iPhone, iPad and iPadOS desktop mode (Safari shows no install prompt there). */
export function isIos(
  ua = typeof navigator === 'undefined' ? '' : navigator.userAgent,
  touchPoints = 0,
): boolean {
  return /iPad|iPhone|iPod/.test(ua) || (/Macintosh/.test(ua) && touchPoints > 1);
}

/** The app runs from the home screen (no card then, BR-25-19). */
export function isStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  const nav = navigator as Navigator & { standalone?: boolean };
  try {
    if (window.matchMedia?.('(display-mode: standalone)')?.matches) return true;
  } catch {
    /* old browsers */
  }
  return nav.standalone === true;
}

/** How this device installs the app. */
export function installPlatform(s: InstallState = installStore.get()): InstallPlatform {
  if (s.installed || isStandalone()) return 'INSTALLED';
  if (s.deferred) return 'PROMPT';
  const touch = typeof navigator === 'undefined' ? 0 : (navigator.maxTouchPoints ?? 0);
  if (isIos(undefined, touch)) return 'IOS';
  return 'MANUAL';
}

let listening = false;
/** Starts listening to `beforeinstallprompt` and `appinstalled`; `onInstalled` dismisses the Home tip. */
export function listenForInstall(onInstalled?: () => void) {
  if (listening || typeof window === 'undefined') return;
  listening = true;
  window.addEventListener('beforeinstallprompt', e => {
    e.preventDefault(); // our own card asks (BR-25-19)
    installStore.set({ ...installStore.get(), deferred: e as BeforeInstallPromptEvent });
  });
  window.addEventListener('appinstalled', () => {
    installStore.set({ deferred: null, installed: true });
    onInstalled?.();
  });
}

/** Shows the browser's install dialog; resolves true when the resident accepted. */
export async function promptInstall(): Promise<boolean> {
  const { deferred } = installStore.get();
  if (!deferred) return false;
  await deferred.prompt();
  const choice = await deferred.userChoice.catch(() => ({ outcome: 'dismissed' as const }));
  installStore.set({ ...installStore.get(), deferred: null });
  return choice.outcome === 'accepted';
}

/** Counts this visit (once per page load) and returns the count. Not personal data. */
let counted = false;
export function countVisit(): number {
  try {
    const n = Number(localStorage.getItem(VISITS_KEY)) || 0;
    if (counted) return n;
    counted = true;
    localStorage.setItem(VISITS_KEY, String(n + 1));
    return n + 1;
  } catch {
    return 1;
  }
}

/** Remember the first payment (BR-25-19 timing); called by the payment status screen. */
export function markFirstPayment() {
  try {
    localStorage.setItem(PAID_KEY, '1');
  } catch {
    /* storage blocked */
  }
}

/** BR-25-19: offer the install card after the first payment or from the second visit, never when standalone. */
export function shouldOfferInstall(visits: number, paidOnce: boolean, platform: InstallPlatform): boolean {
  if (platform === 'INSTALLED') return false;
  return paidOnce || visits >= 2;
}

export function paidOnce(): boolean {
  try {
    return localStorage.getItem(PAID_KEY) === '1';
  } catch {
    return false;
  }
}

/** True when this browser blocks storage (private window): offline features and the install card are hidden. */
export function storageBlocked(): boolean {
  try {
    localStorage.setItem('sa_probe', '1');
    localStorage.removeItem('sa_probe');
    return false;
  } catch {
    return true;
  }
}

export function useInstall(): { platform: InstallPlatform; prompt: () => Promise<boolean> } {
  const s = useSyncExternalStore(installStore.subscribe, installStore.get, installStore.get);
  return { platform: installPlatform(s), prompt: promptInstall };
}

/** Tests. */
export function resetInstallForTests() {
  listening = false;
  counted = false;
  installStore.set({ deferred: null, installed: false });
}
