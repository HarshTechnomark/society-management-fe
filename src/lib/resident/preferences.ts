/**
 * The `resident_preferences` store (spec 25 sections 8.3 and 8.4): language, theme, text size, contrast, simple mode,
 * Home layout, tips, default flat per society. `updatePreferences` sends only the changed fields with `version`; on
 * `409 STALE_VERSION` it reloads, re-applies the change and retries once (BR-25-33, BR-25-36).
 * Applying a preference to the page (language, `data-*` attributes on `<html>`) happens here so every screen follows.
 */
import { useEffect, useSyncExternalStore } from 'react';
import { ApiError } from '@/lib/apiClient';
import { sessionStore } from '@/lib/auth';
import { setUiLocale } from '@/lib/i18n';
import { preLoginLocale, resolveLocale } from '@/lib/i18n/locale';
import { residentService } from '@/services/resident.service';
import type { Preferences, PreferencesPatch } from '@/types/resident';
import { createStore } from './store';

interface State {
  prefs: Preferences | null;
  error: unknown;
  userId: number | null;
}
export const preferencesStore = createStore<State>({ prefs: null, error: null, userId: null });

let loading: Promise<Preferences | null> | null = null;

/** Language, theme, text size and contrast on the page. Safe on the server (no document). */
export function applyPreferences(p: Preferences | null) {
  const me = sessionStore.get();
  void setUiLocale(resolveLocale(p?.language, p?.effectiveLanguage, me?.user.locale, preLoginLocale()));
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.dataset.textSize = p ? (p.simpleMode && p.textSize === 'NORMAL' ? 'LARGE' : p.textSize) : 'NORMAL';
  root.dataset.theme = p?.themeMode.toLowerCase() ?? 'system';
  if (p?.highContrast) root.dataset.contrast = 'high';
  else delete root.dataset.contrast;
}

export function loadPreferences(force = false): Promise<Preferences | null> {
  const me = sessionStore.get();
  if (!me) return Promise.resolve(null);
  const s = preferencesStore.get();
  if (!force && s.prefs && s.userId === me.user.id) return Promise.resolve(s.prefs);
  loading ??= residentService
    .preferences()
    .then(prefs => {
      preferencesStore.set({ prefs, error: null, userId: me.user.id });
      applyPreferences(prefs);
      return prefs;
    })
    .catch((error: unknown) => {
      preferencesStore.set({ ...preferencesStore.get(), error, userId: me.user.id });
      applyPreferences(null);
      return null;
    })
    .finally(() => {
      loading = null;
    });
  return loading;
}

/**
 * Saves `patch` (only the changed fields). Retries once after a `409 STALE_VERSION` with the fresh version; any other
 * error is thrown for the screen to show (`errors.<CODE>`).
 */
export async function updatePreferences(patch: PreferencesPatch): Promise<Preferences> {
  const current = preferencesStore.get().prefs ?? (await loadPreferences(true));
  if (!current) throw new ApiError(0, 'NETWORK_ERROR', 'Preferences are not loaded');
  const save = (version: number) => residentService.updatePreferences(version, patch);
  // Language, text size, theme and contrast apply at once (spec 11.10, 11.15); a refused save puts them back.
  const visible = ['language', 'textSize', 'themeMode', 'highContrast', 'simpleMode'] as const;
  const preview = visible.some(k => k in patch);
  if (preview)
    applyPreferences({
      ...current,
      language: 'language' in patch ? (patch.language ?? null) : current.language,
      textSize: patch.textSize ?? current.textSize,
      themeMode: patch.themeMode ?? current.themeMode,
      highContrast: patch.highContrast ?? current.highContrast,
      simpleMode: patch.simpleMode ?? current.simpleMode,
    });
  let next: Preferences;
  try {
    try {
      next = await save(current.version);
    } catch (e) {
      if (!(e instanceof ApiError && e.code === 'STALE_VERSION')) throw e;
      const fresh = await residentService.preferences();
      next = await save(fresh.version);
    }
  } catch (e) {
    if (preview) applyPreferences(preferencesStore.get().prefs ?? current);
    throw e;
  }
  preferencesStore.set({ prefs: next, error: null, userId: sessionStore.get()?.user.id ?? null });
  applyPreferences(next);
  return next;
}

/** Drops the preferences (logout). */
export function resetPreferences() {
  preferencesStore.set({ prefs: null, error: null, userId: null });
}

/** The signed-in user's preferences; loads them once. */
export function usePreferences(): { prefs: Preferences | null; error: unknown } {
  const s = useSyncExternalStore(preferencesStore.subscribe, preferencesStore.get, () =>
    preferencesStore.get(),
  );
  const userId = useSyncExternalStore(
    sessionStore.subscribe,
    () => sessionStore.get()?.user.id ?? null,
    () => null,
  );
  useEffect(() => {
    if (userId && s.userId !== userId) void loadPreferences(true);
  }, [userId, s.userId]);
  return { prefs: s.userId === userId ? s.prefs : null, error: s.userId === userId ? s.error : null };
}
