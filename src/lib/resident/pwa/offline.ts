/**
 * Per-screen offline behaviour of the resident app (spec 25 sections 11.5 to 11.10, "Offline" column, and 11.13).
 * `offlineModeFor(path)` says what a screen does without a network; `useOfflineAction()` gives a button the standard
 * "Needs internet" state (disabled with a visible reason, never silent).
 *
 *  CACHED          reads come from the service worker cache with "Last updated"; writes are disabled
 *  OUTBOX          the write waits in the outbox (complaints, building issues, marking read)
 *  NEEDS_INTERNET  the whole screen needs the network (checkout, SOS sends: it shows Call 112 instead, search)
 *  PASS_QR         QR and code shown from IndexedDB `passes` (BR-25-31)
 *  DRAFT           the form is kept as a draft and submitted when online
 *  LOCAL           applied on this device at once, synced when online (language, appearance)
 *  NOT_CACHED      never stored offline (KYC vault, security)
 *  WORKS           needs nothing from the server (install)
 */
import { useOnline } from '../online';
import { RESIDENT_PREFIX } from '../routes';

export type OfflineMode =
  'CACHED' | 'OUTBOX' | 'NEEDS_INTERNET' | 'PASS_QR' | 'DRAFT' | 'LOCAL' | 'NOT_CACHED' | 'WORKS';

const N = '\\d{1,20}';
/** First match wins; paths are inside the resident group (`/pay/checkout`). */
const RULES: [RegExp, OfflineMode][] = [
  [/^\/search$/, 'NEEDS_INTERNET'],
  [/^\/inbox$/, 'OUTBOX'],
  [/^\/pay\/checkout$/, 'NEEDS_INTERNET'],
  [/^\/pay\/offline$/, 'DRAFT'],
  [/^\/visitors\/passes\/new$/, 'DRAFT'],
  [new RegExp(`^/visitors/passes/${N}$`), 'PASS_QR'],
  [/^\/help\/(?:new|issues\/new)$/, 'OUTBOX'],
  [/^\/help\/sos$/, 'NEEDS_INTERNET'],
  [/^\/community\/bookings(?:\/\d{1,20})?$/, 'PASS_QR'],
  [/^\/community\/directory$/, 'NEEDS_INTERNET'],
  [/^\/profile\/(?:documents|security)$/, 'NOT_CACHED'],
  [/^\/profile\/(?:language|appearance)$/, 'LOCAL'],
  [/^\/profile\/install$/, 'WORKS'],
];

/** The offline behaviour of a resident screen (`/resident/pay/checkout` or `/pay/checkout`). Default: CACHED. */
export function offlineModeFor(path: string): OfflineMode {
  let p = path.split(/[?#]/)[0];
  if (p === RESIDENT_PREFIX) p = '/';
  else if (p.startsWith(`${RESIDENT_PREFIX}/`)) p = p.slice(RESIDENT_PREFIX.length);
  if (p.length > 1) p = p.replace(/\/+$/, '');
  for (const [re, mode] of RULES) if (re.test(p)) return mode;
  return 'CACHED';
}

/** True when a write on this screen can still be made offline (it waits in the outbox or applies locally). */
export const writesWorkOffline = (mode: OfflineMode): boolean => mode === 'OUTBOX' || mode === 'LOCAL';

/**
 * For a button that needs the server: `disabled` and the reason to show next to it (`offline.needsInternet`) while
 * offline. Spread `buttonProps` on the button and render `hint` (or the `NeedsInternet` state) beside it.
 */
export function useOfflineAction(): {
  offline: boolean;
  buttonProps: { disabled?: boolean; 'aria-describedby'?: string; title?: string };
  hintId: string;
} {
  const online = useOnline();
  const hintId = 'offline-action-hint';
  return {
    offline: !online,
    buttonProps: online ? {} : { disabled: true, 'aria-describedby': hintId },
    hintId,
  };
}
