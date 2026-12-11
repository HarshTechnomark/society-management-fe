/**
 * In-house i18n of the resident app (spec 11.15; decision: no new npm dependency, so no `next-intl`).
 * Message files: `messages/<locale>.json` at the repo root, flat keys `area.screen.element`. en-IN is the source and
 * the fallback for a missing key; it is bundled, the other three load on demand when chosen.
 *
 *   const { t } = useT();
 *   t('tab.home');                                   // "Home"
 *   t('shell.bell.unread', { count: 3 });            // "Notifications, 3 unread"
 */
import { useSyncExternalStore } from 'react';
import en from '../../../messages/en-IN.json';
import { formatMessage, type MessageValues } from './format';
import { DEFAULT_LOCALE, getLocale, localeStore, type UiLocale } from './locale';

export type MessageKey = keyof typeof en;
type Catalogue = Partial<Record<MessageKey, string>>;

const catalogues: Partial<Record<UiLocale, Catalogue>> = { 'en-IN': en };
const loaders: Record<Exclude<UiLocale, 'en-IN'>, () => Promise<{ default: Catalogue }>> = {
  'hi-IN': () => import('../../../messages/hi-IN.json'),
  'mr-IN': () => import('../../../messages/mr-IN.json'),
  'gu-IN': () => import('../../../messages/gu-IN.json'),
};

/** Text for `key` in `locale`, English when the key is missing there, the key itself when unknown everywhere. */
export function translate(key: MessageKey, values?: MessageValues, locale: UiLocale = getLocale()): string {
  const text = catalogues[locale]?.[key] ?? en[key] ?? key;
  return formatMessage(text, values, locale);
}

/** Text in the current UI language. Outside React (toasts, errors) and in tests. */
export const t = (key: MessageKey, values?: MessageValues) => translate(key, values);

/** Loads the message file of `locale` (no-op when loaded). Falls back to English when the chunk cannot be loaded. */
export async function loadLocale(locale: UiLocale): Promise<void> {
  if (locale === 'en-IN' || catalogues[locale]) return;
  try {
    catalogues[locale] = (await loaders[locale]()).default;
  } catch {
    /* offline and not cached: English stays */
  }
}

/** Switches the UI language once its messages are in. */
export async function setUiLocale(locale: UiLocale): Promise<void> {
  await loadLocale(locale);
  localeStore.set(locale);
}

/** The current language and a `t` bound to it; re-renders when the language changes. */
export function useT(): { t: typeof t; locale: UiLocale } {
  const locale = useSyncExternalStore(localeStore.subscribe, localeStore.get, () => DEFAULT_LOCALE);
  return { t: (key, values) => translate(key, values, locale), locale };
}

export { formatMessage } from './format';
export type { MessageValues } from './format';
export * from './locale';
