'use client';
import '@/lib/i18n/fullMessages'; // every message of the app (the guard console loads only its own)
import { useRouter } from 'next/navigation';
import { useEffect, useSyncExternalStore, type ReactNode } from 'react';
import { loadMe, sessionStore } from '@/lib/auth';
import '@/lib/societyAutoPick'; // answers 403 SOCIETY_NOT_SELECTED by picking the only (or last-used) society
import { isSigningOut, markRedirectingToLogin, noSessionUrl } from '@/lib/apiClient';
import { APP_HOME, useHydrated, useIsUnified } from '@/lib/clientApp';
import type { ClientApp } from '@/types/auth';

/** Precached by the service worker (module 25, 11.2). */
const OFFLINE_PAGE = '/offline.html';

/**
 * On the single sign-in address every app lives under one host, so the address no longer keeps a resident out of /admin. This sends a
 * signed-in person to the home of their own app, and a person who is not signed in to the sign-in page. The page renders only after hydration, once the
 * gate knows which address this is. A person who never signed in is sent to a plain sign-in page, not "your session expired".
 * On a per-role address (my., admin., gate., work.) the page renders at once, and a person with no session is sent to
 * the sign-in page too (module 25 re-check, bug B: before, only a recovering API call happened to redirect).
 */
export function AppGate({ app, children }: { app: ClientApp; children: ReactNode }) {
  const hydrated = useHydrated();
  const unified = useIsUnified();
  const router = useRouter();
  const me = useSyncExternalStore(sessionStore.subscribe, sessionStore.get, () => null);
  const wrong = unified && me !== null && me.session.clientApp !== app;

  useEffect(() => {
    let live = true;
    void loadMe().then(m => {
      if (!live || m || isSigningOut()) return;
      // every page of an app group needs a session; a QR sticker (`/q/<code>`) comes back here after sign-in via `next`
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        // offline and no last-known session: the service worker's offline page, never an endless skeleton
        // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- a static file, not a Next page
        window.location.assign(OFFLINE_PAGE);
        return;
      }
      markRedirectingToLogin(true);
      router.replace(noSessionUrl(window.location.pathname + window.location.search));
    });
    // an offline start used the last-known session: ask the server again once the network is back
    const online = () => {
      if (sessionStore.get()?.offline) void loadMe(true);
    };
    window.addEventListener('online', online);
    return () => {
      live = false;
      window.removeEventListener('online', online);
    };
  }, [router]);

  useEffect(() => {
    if (wrong && me) router.replace(APP_HOME[me.session.clientApp]);
  }, [wrong, me, router]);

  // Until hydration the address is unknown (`useIsUnified` is false on the server): render nothing, so a page of the wrong app
  // never mounts and calls the API before the gate has decided.
  if (!hydrated || (unified && (me === null || wrong)))
    return <div aria-busy="true" className="min-h-screen" />;
  return <>{children}</>;
}
