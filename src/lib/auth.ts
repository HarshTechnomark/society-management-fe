/**
 * Session helpers. The access, refresh and CSRF tokens live in httpOnly cookies set by the API; nothing here
 * stores a token. The only client state is the last `/auth/me` response, held in memory.
 */
import { useEffect, useSyncExternalStore } from 'react';
import { authService } from '@/services/auth.service';
import {
  ApiError,
  configureApiClient,
  loginUrl,
  markRedirectingToLogin,
  markSigningOut,
  markSignedIn,
} from '@/lib/apiClient';
import { APP_HOME, setSessionApp } from '@/lib/clientApp';
import { flow } from '@/lib/authFlow';
import type { ClientApp, Me } from '@/types/auth';

let current: Me | null = null;
let loading: Promise<Me | null> | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach(l => l());

// ---------------------------------------------------------------- last-known session (offline start)

const SUMMARY_KEY = 'sa_session_summary';

/**
 * What the app needs to start offline from the service worker's cached screens (module 25 re-check, bug A): user id
 * and name, the app, active society, memberships, permissions and plan features. No token, no mobile, no e-mail.
 */
export function saveSessionSummary(me: Me) {
  if (me.offline) return;
  try {
    localStorage.setItem(
      SUMMARY_KEY,
      JSON.stringify({
        user: { id: me.user.id, name: me.user.name, locale: me.user.locale },
        clientApp: me.session.clientApp,
        memberships: me.memberships,
        activeSocietyId: me.activeSocietyId,
        permissions: me.permissions,
        features: me.features,
      }),
    );
  } catch {
    /* storage blocked: no offline start */
  }
}

export function clearSessionSummary() {
  try {
    localStorage.removeItem(SUMMARY_KEY);
  } catch {
    /* ignore */
  }
}

/** The last-known session as a `Me` marked `offline`, or null. */
export function readSessionSummary(): Me | null {
  try {
    const raw = localStorage.getItem(SUMMARY_KEY);
    if (!raw) return null;
    const v = JSON.parse(raw) as {
      user: { id: number; name: string | null; locale: string };
      clientApp: Me['session']['clientApp'];
      memberships: Me['memberships'];
      activeSocietyId: number | null;
      permissions: string[];
      features: string[];
    };
    if (!v?.user?.id) return null;
    return {
      user: {
        id: v.user.id,
        name: v.user.name,
        mobile: null,
        email: null,
        emailVerified: false,
        photoFileId: null,
        locale: v.user.locale ?? 'en-IN',
        status: 'ACTIVE',
        hasPassword: false,
        mfaEnabled: false,
        mfaMandatory: false,
        passkeyCount: 0,
        recoveryCodesRemaining: 0,
        needsProfile: false,
        deletionScheduledFor: null,
        version: 0,
      },
      session: {
        id: 0,
        clientApp: v.clientApp,
        authTime: '',
        idleTimeoutMinutes: 0,
        stepUpMinutes: 0,
        absoluteExpiresAt: '',
        amr: [],
      },
      memberships: Array.isArray(v.memberships) ? v.memberships : [],
      activeSocietyId: v.activeSocietyId ?? null,
      needsSocietyPick: false,
      platformRole: null,
      permissions: Array.isArray(v.permissions) ? v.permissions : [],
      platformPermissions: [],
      features: Array.isArray(v.features) ? v.features : [],
      supportGrant: null,
      offline: true,
    };
  } catch {
    return null;
  }
}

export const sessionStore = {
  get: () => current,
  set(me: Me | null) {
    current = me;
    if (me) saveSessionSummary(me);
    // signed in again (same page, no reload): a later expiry may redirect once more
    if (me && !me.offline) markRedirectingToLogin(false);
    else clearSessionSummary();
    if (me) markSignedIn(true);
    setSessionApp(me?.session?.clientApp ?? null);
    emit();
  },
  subscribe(fn: () => void) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },
};

export const setMe = (me: Me | null) => sessionStore.set(me);
export const getMe = () => sessionStore.get();

/** Loads `/auth/me` once and shares the result. Returns null when nobody is signed in. */
export function loadMe(force = false): Promise<Me | null> {
  if (current && !force) return Promise.resolve(current);
  loading ??= authService
    .me({ recover: false })
    .then(me => {
      setMe(me);
      return me;
    })
    .catch((e: unknown) => {
      // offline start (no network, not a 401): the last-known session lets the cached screens render
      const network = e instanceof ApiError && (e.status === 0 || e.code === 'NETWORK_ERROR');
      if (!network) return null;
      const snapshot = readSessionSummary();
      if (snapshot) {
        current = snapshot;
        setSessionApp(snapshot.session.clientApp);
        emit();
      }
      return snapshot;
    })
    .finally(() => {
      loading = null;
    });
  return loading;
}

export function useMe(load = true): { me: Me | null; ready: boolean } {
  const me = useSyncExternalStore(sessionStore.subscribe, sessionStore.get, () => null);
  useEffect(() => {
    if (load && !me) void loadMe();
  }, [me, load]);
  return { me, ready: me !== null };
}

/** Where to go after a successful sign-in. */
export function landingPath(me: Me, app: ClientApp, next: string | null): string {
  if (me.needsSocietyPick && app !== 'PLATFORM')
    return next ? `/login/society?next=${encodeURIComponent(next)}` : '/login/society';
  return next ?? APP_HOME[app];
}

export async function signOut(reason: 'signedout' | 'idle' | 'expired' = 'signedout') {
  // polls still in flight get 401 now: they must not turn this into "your session expired"
  markSigningOut(true);
  try {
    await authService.logout();
  } catch {
    /* the cookies expire on their own; leave anyway */
  }
  setMe(null);
  markSignedIn(false);
  flow.clear();
  window.location.assign(loginUrl(reason));
}

// When the API client gives up on a session, drop the cached user too.
configureApiClient({ sessionLost: () => setMe(null) });
