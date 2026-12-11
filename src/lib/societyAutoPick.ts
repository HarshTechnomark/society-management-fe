/**
 * Picks the active society when the session has none (module 25 browser test, bug 1): right after accepting an
 * invitation the server session could stay without `activeSocietyId`, so every society route answered
 * `403 SOCIETY_NOT_SELECTED` until the next sign-in. When the user has exactly one usable society, or a last-used one
 * that is still usable, it is selected silently (`POST /auth/switch-society`) and the failed request is retried once.
 * With several societies and no last-used one, nothing is picked (the society chooser stays the user's choice).
 */
import { configureApiClient } from '@/lib/apiClient';
import { sessionStore, setMe } from '@/lib/auth';
import { loadEntitlements } from '@/lib/entitlements';
import { authService } from '@/services/auth.service';
import type { Me } from '@/types/auth';

const LAST_KEY = 'sa_last_society';

const lastKey = (userId: number) => `${LAST_KEY}:${userId}`;

/** Stores the society the user last worked in (no personal data: user id and society id only). */
export function rememberSociety(me: Me | null) {
  if (!me?.activeSocietyId) return;
  try {
    localStorage.setItem(lastKey(me.user.id), String(me.activeSocietyId));
  } catch {
    /* storage may be blocked */
  }
}

export function lastSociety(userId: number): number | null {
  try {
    const v = Number(localStorage.getItem(lastKey(userId)));
    return Number.isInteger(v) && v > 0 ? v : null;
  } catch {
    return null;
  }
}

const usable = (me: Me) => me.memberships.filter(m => m.status === 'ACTIVE' && m.societyStatus !== 'CLOSED');

/** The society to select for a session without one, or null when the choice is the user's. */
export function societyToPick(me: Me | null): number | null {
  if (!me || me.activeSocietyId) return null;
  const list = usable(me);
  if (list.length === 1) return list[0].societyId;
  const last = lastSociety(me.user.id);
  return last && list.some(m => m.societyId === last) ? last : null;
}

type Switcher = (societyId: number) => Promise<Me>;

/** The plain switch: session, then the plan of the new society. The resident shell passes its own (caches, flats). */
const defaultSwitch: Switcher = async societyId => {
  const me = await authService.switchSociety(societyId);
  setMe(me);
  void loadEntitlements(true);
  return me;
};

let running: Promise<boolean> | null = null;
/** `${userId}:${societyId}` pairs the server refused, so a refusal never loops. */
const refused = new Set<string>();

/**
 * Selects the society when `societyToPick` names one. Resolves true when the session now has an active society.
 * `fresh` reads `/auth/me` from the server first (after a 403, the store may be out of date). One run at a time;
 * every caller waiting meanwhile shares the answer.
 */
export function ensureActiveSociety(opts: { switcher?: Switcher; fresh?: boolean } = {}): Promise<boolean> {
  const switcher = opts.switcher ?? defaultSwitch;
  running ??= (async () => {
    const cached = opts.fresh ? null : sessionStore.get();
    const me = cached ?? (await authService.me({ recover: false }).catch(() => null));
    if (!me) return false;
    if (me.activeSocietyId) {
      // the server session has a society (another tab switched): keep the store in step
      if (me !== cached) setMe(me);
      return true;
    }
    const id = societyToPick(me);
    if (!id || refused.has(`${me.user.id}:${id}`)) return false;
    try {
      const next = await switcher(id);
      return !!next.activeSocietyId;
    } catch {
      refused.add(`${me.user.id}:${id}`);
      return false;
    }
  })().finally(() => {
    running = null;
  });
  return running;
}

/** Tests only. */
export function resetSocietyAutoPick() {
  refused.clear();
  running = null;
}

/** Answers `403 SOCIETY_NOT_SELECTED` by picking a society (installed on import; tests call it again after reset). */
export function installSocietyAutoPick() {
  configureApiClient({ societyNotSelected: () => ensureActiveSociety({ fresh: true }) });
}

// Remember the active society of every session.
sessionStore.subscribe(() => rememberSociety(sessionStore.get()));
installSocietyAutoPick();
