/**
 * The UI language of the resident app (spec 11.15, BR-25-24). Kept free of React and of the message files so the API
 * client can read it for `Accept-Language` without pulling the catalogue in.
 */
export const UI_LOCALES = ['en-IN', 'hi-IN', 'mr-IN', 'gu-IN'] as const;
export type UiLocale = (typeof UI_LOCALES)[number];
export const DEFAULT_LOCALE: UiLocale = 'en-IN';

export const isUiLocale = (v: unknown): v is UiLocale =>
  typeof v === 'string' && (UI_LOCALES as readonly string[]).includes(v);

/** Language names in their own script (Profile › Language, the language chip on `/login`). */
export const LOCALE_NAMES: Record<UiLocale, string> = {
  'en-IN': 'English',
  'hi-IN': 'हिन्दी',
  'mr-IN': 'मराठी',
  'gu-IN': 'ગુજરાતી',
};

/** `localStorage` key of the language picked before sign-in (spec 11.4 step 1). Not personal data. */
export const PRE_LOGIN_LANG_KEY = 'sa_lang';

let current: UiLocale = DEFAULT_LOCALE;
const listeners = new Set<() => void>();

export const localeStore = {
  get: (): UiLocale => current,
  set(next: UiLocale) {
    if (next === current) return;
    current = next;
    if (typeof document !== 'undefined') document.documentElement.lang = next;
    listeners.forEach(l => l());
  },
  subscribe(fn: () => void) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },
};

/** The locale the API client sends as `Accept-Language` (server texts and error messages, spec 11.15). */
export const getLocale = (): UiLocale => current;

/**
 * BR-25-24: `resident_preferences.language`, else `users.locale`, else `societies.locale`, else en-IN. Locales the app is
 * not translated into (ta, te, kn, bn) fall through to the next source.
 */
export function resolveLocale(...candidates: (string | null | undefined)[]): UiLocale {
  for (const c of candidates) if (isUiLocale(c)) return c;
  return DEFAULT_LOCALE;
}

/** The language picked on `/login` before sign-in, if any. */
export function preLoginLocale(): UiLocale | null {
  try {
    const v = localStorage.getItem(PRE_LOGIN_LANG_KEY);
    return isUiLocale(v) ? v : null;
  } catch {
    return null;
  }
}
