/**
 * Session facts that must survive a reload of the console (kept in `meta`, plain values without personal data):
 * - the Lock screen (BR-27-8): a reload while locked opens the Lock screen again, so neither the idle lock nor the
 *   15-minute local PIN lockout (kept in the `guards` row) is skipped by reloading;
 * - the language per guard (BR-27-55) and the language of the device for Shift Login.
 */
import { getMe } from '@/lib/auth';
import { setUiLocale } from '@/lib/i18n';
import { isUiLocale, localeStore, type UiLocale } from '@/lib/i18n/locale';
import { getMeta, setMeta, type GateStore } from '../db';
import type { GateEngine } from '../engine.types';
import type { GateSessionState, GateSessionStore } from '../sessionState';

export interface SavedLock {
  userId: number;
  sessionId: number | null;
}

export async function readLockedFor(db: GateStore): Promise<SavedLock | null> {
  const v = await getMeta(db, 'lockedFor');
  return v && typeof v === 'object' && v.userId > 0 ? v : null;
}

/** The lock while locked; null after an actual unlock or a fresh sign-in. */
export async function writeLockedFor(db: GateStore, lock: SavedLock | null): Promise<void> {
  if (lock) await setMeta(db, 'lockedFor', lock);
  else if ((await getMeta(db, 'lockedFor')) !== undefined) await db.delete('meta', 'lockedFor');
}

/**
 * Pure: what a saved lock means for the signed-in session now. `relock` when it is the same server session (a
 * reload); `clear` when the session is another one (a fresh sign-in); `none` without a saved lock.
 */
export function lockOnBoot(saved: SavedLock | null, sessionId: number | null): 'relock' | 'clear' | 'none' {
  if (!saved) return 'none';
  return saved.sessionId !== null && saved.sessionId === sessionId ? 'relock' : 'clear';
}

/** The guard's own saved language, if any. */
export async function guardLanguage(db: GateStore, userId: number): Promise<UiLocale | null> {
  const own = (await getMeta(db, 'guardLanguages'))?.[String(userId)];
  return isUiLocale(own) ? own : null;
}

/** Remembers `locale` for the device and, when a guard acts, for that guard. */
export async function rememberLanguage(
  db: GateStore,
  userId: number | null,
  locale: UiLocale,
): Promise<void> {
  if ((await getMeta(db, 'language')) !== locale) await setMeta(db, 'language', locale);
  if (!userId) return;
  const all = (await getMeta(db, 'guardLanguages')) ?? {};
  if (all[String(userId)] === locale) return;
  await setMeta(db, 'guardLanguages', { ...all, [String(userId)]: locale });
}

const signedIn = (s: Pick<GateSessionState, 'phase'>) => s.phase === 'UNLOCKED' || s.phase === 'LOCKED';
const actingOf = (s: GateSessionState) =>
  signedIn(s) ? (s.localActor?.userId ?? s.guard?.userId ?? null) : null;

/**
 * Watches the session and the language (event by event, never on a passing phase of the boot):
 * - LOCKED is saved with the server session id; an actual unlock (LOCKED → UNLOCKED) clears it. When a guard session
 *   is known (UNLOCKED with a guard), a saved lock of the SAME session (a reload) locks again; a saved lock of another
 *   session (a fresh sign-in) is cleared. A sign-in after a sign-out or a lost session is always fresh.
 * - Language: Shift Login shows the device's last language. A guard who signs in gets their own saved language,
 *   unless they picked one on Shift Login just before (then that one is saved for them). A relief guard gets their own
 *   saved language. A language is saved for a guard only when that guard changes it.
 * Returns the cleanup.
 */
export function persistSession(
  engine: Pick<GateEngine, 'db'>,
  store: GateSessionStore,
  sessionIdOf: () => number | null = () => getMe()?.session.id ?? null,
): () => void {
  let live = true;
  let chain: Promise<unknown> = Promise.resolve();
  const run = (fn: () => Promise<unknown>) => {
    chain = chain.then(() => (live ? fn() : undefined)).catch(() => undefined);
  };
  let before: GateSessionState = { ...store.get(), phase: 'BOOT', guard: null, localActor: null };
  let checked: { sessionId: number | null } | null = null;
  let freshNext = false; // the next sign-in follows a sign-out or a lost session
  let picked = false; // the language was tapped on Shift Login
  let applying = false;
  let deviceDone = false;

  const apply = async (locale: UiLocale) => {
    if (locale === localeStore.get()) return;
    applying = true;
    try {
      await setUiLocale(locale);
    } finally {
      applying = false;
    }
  };

  const step = async (prev: GateSessionState, s: GateSessionState) => {
    const db = await engine.db();
    if (!deviceDone && s.phase !== 'BOOT') {
      deviceDone = true;
      const device = await getMeta(db, 'language');
      if (isUiLocale(device) && !signedIn(s)) await apply(device);
    }
    // ---- lock
    if (signedIn(prev) && s.phase === 'LOGGED_OUT') {
      freshNext = true;
      checked = null;
    }
    if (s.phase === 'LOCKED' && prev.phase !== 'LOCKED') {
      const userId = actingOf(s);
      if (userId) await writeLockedFor(db, { userId, sessionId: sessionIdOf() });
    } else if (prev.phase === 'LOCKED' && s.phase === 'UNLOCKED') {
      await writeLockedFor(db, null);
    } else if (s.phase === 'UNLOCKED' && s.guard && !signedIn(prev)) {
      const sessionId = freshNext ? null : sessionIdOf();
      freshNext = false;
      if (!checked || checked.sessionId !== sessionId) {
        checked = { sessionId };
        const decision = lockOnBoot(await readLockedFor(db), sessionId);
        if (decision === 'relock' && store.get().phase === 'UNLOCKED') store.dispatch({ type: 'LOCK' });
        else if (decision === 'clear') await writeLockedFor(db, null);
      }
    }
    // ---- language
    const actor = actingOf(s);
    if (actor && actor !== actingOf(prev)) {
      const relief = !!s.localActor;
      if (picked && !relief) await rememberLanguage(db, actor, localeStore.get());
      else {
        const own = await guardLanguage(db, actor);
        if (own) await apply(own);
        else if (!signedIn(prev)) {
          const device = await getMeta(db, 'language');
          if (isUiLocale(device)) await apply(device);
        }
      }
      picked = false;
    }
  };

  const onSession = () => {
    const s = store.get();
    const prev = before;
    if (s === prev) return;
    before = s;
    run(() => step(prev, s));
  };
  const offSession = store.subscribe(onSession);
  onSession();

  const offLocale = localeStore.subscribe(() => {
    if (applying) return;
    const s = store.get();
    const locale = localeStore.get();
    if (!signedIn(s)) picked = s.phase === 'LOGGED_OUT';
    const actor = actingOf(s);
    run(async () => rememberLanguage(await engine.db(), actor, locale));
  });

  return () => {
    live = false;
    offSession();
    offLocale();
  };
}
