/**
 * In-house i18n of the resident app (spec 11.15; decision: no new npm dependency, so no `next-intl`).
 * Message files: `messages/<locale>.json` at the repo root, flat keys `area.screen.element`. en-IN is the source and
 * the fallback for a missing key; the other three load on demand when chosen.
 *
 * The messages are registered by the app that runs (spec 27 BR-27-64, first screen budget of the guard console):
 * - `./fullMessages` (imported by `AppGate` and `FullMessages` in every route group but the console): all keys;
 * - `./gateMessages` (imported by the console's `GateShell`): only `public/gate-i18n/<locale>.json`, the keys the console
 *   code names (`scripts/gate-messages.mjs`, checked by `gateBundle.test.ts`).
 * Both may be registered in one process (the server, a host with both apps): the full set wins.
 *
 *   const { t } = useT();
 *   t('tab.home');                                   // "Home"
 *   t('shell.bell.unread', { count: 3 });            // "Notifications, 3 unread"
 */
import { useSyncExternalStore } from 'react';
import type en from '../../../messages/en-IN.json';
import { formatMessage, type MessageValues } from './format';
import { DEFAULT_LOCALE, getLocale, localeStore, type UiLocale } from './locale';

export type MessageKey = keyof typeof en;
type Catalogue = Partial<Record<MessageKey, string>>;
type OtherLocale = Exclude<UiLocale, 'en-IN'>;
export type MessageLoader = () => Promise<{ default: Catalogue }>;

/** A set of messages: English (bundled) and loaders for the other languages. */
export interface MessageSet {
  en: Catalogue;
  loaders: Record<OtherLocale, MessageLoader>;
  /** Every key of the app (false: the console's own keys). */
  full: boolean;
}

let base: Catalogue = {};
let loaders: Record<OtherLocale, MessageLoader> | null = null;
let fullSet = false;
const catalogues: Partial<Record<UiLocale, Catalogue>> = {};

/** Registers the messages of the running app (module side effect of `./fullMessages` / `./gateMessages`). */
export function registerMessages(set: MessageSet): void {
  if (fullSet && !set.full) return;
  base = { ...base, ...set.en };
  catalogues['en-IN'] = base;
  loaders = set.loaders;
  if (set.full && !fullSet)
    // a language loaded from the console's smaller file gets the rest of its keys
    for (const l of Object.keys(catalogues) as UiLocale[])
      if (l !== 'en-IN')
        void set.loaders[l as OtherLocale]()
          .then(m => (catalogues[l] = { ...catalogues[l], ...m.default }))
          .catch(() => undefined);
  fullSet ||= set.full;
}

/** Text for `key` in `locale`, English when the key is missing there, the key itself when unknown everywhere. */
export function translate(key: MessageKey, values?: MessageValues, locale: UiLocale = getLocale()): string {
  const text = catalogues[locale]?.[key] ?? base[key] ?? key;
  return formatMessage(text, values, locale);
}

/** Text in the current UI language. Outside React (toasts, errors) and in tests. */
export const t = (key: MessageKey, values?: MessageValues) => translate(key, values);

/** Loads the message file of `locale` (no-op when loaded). Falls back to English when the chunk cannot be loaded. */
export async function loadLocale(locale: UiLocale): Promise<void> {
  if (locale === 'en-IN' || catalogues[locale] || !loaders) return;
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
