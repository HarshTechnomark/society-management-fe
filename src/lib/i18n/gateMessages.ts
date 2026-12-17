/**
 * The guard console's messages only (spec 27 BR-27-64): `public/gate-i18n/<locale>.json`, made by
 * `node scripts/gate-messages.mjs` (every `gate.*` key and the other keys the console code names). English is
 * bundled; Hindi, Marathi and Gujarati are fetched from their stable address when chosen, and the service worker
 * precaches them on the gate host, so a language switch at shift change works offline. Imported for its side effect
 * by `components/gate/shell/GateShell`. See `./index.ts`.
 */
import en from '../../../public/gate-i18n/en-IN.json';
import { registerMessages, type MessageLoader } from './index';

/** Address of a language's console texts (also listed by `public/sw-rules.js` `GATE_TEXTS`). */
export const gateTextUrl = (locale: string) => `/gate-i18n/${locale}.json`;

const fetchTexts =
  (locale: string): MessageLoader =>
  async () => {
    const res = await fetch(gateTextUrl(locale), { credentials: 'same-origin' });
    if (!res.ok) throw new Error(`gate texts ${locale}: ${res.status}`);
    return { default: await res.json() };
  };

registerMessages({
  full: false,
  en,
  loaders: { 'hi-IN': fetchTexts('hi-IN'), 'mr-IN': fetchTexts('mr-IN'), 'gu-IN': fetchTexts('gu-IN') },
});
