/**
 * The resident app web manifest (spec 25 section 11.2), built per host: on `my.<domain>` the app lives at `/`, on the
 * single sign-in address and localhost under `/resident`. `lang` follows the resolved UI language (`?lang=`, else the
 * first supported `Accept-Language`, else en-IN). The manifest is static per host and language: shortcuts the resident
 * may not use are still listed and open Home with a toast (the screen itself checks access).
 */
import { DEFAULT_LOCALE, UI_LOCALES, isUiLocale, type UiLocale } from '@/lib/i18n/locale';

export const THEME_COLOR = '#143041';
export const BACKGROUND_COLOR = '#F5EFE2';

/** Shortcut names per language (the manifest is fetched outside the app, so the catalogue is not loaded). */
const SHORTCUTS: Record<UiLocale, [string, string, string]> = {
  'en-IN': ['Pay dues', 'Invite guest', 'Raise complaint'],
  'hi-IN': ['बकाया भरें', 'मेहमान को बुलाएँ', 'शिकायत दर्ज करें'],
  'mr-IN': ['थकबाकी भरा', 'पाहुण्याला आमंत्रित करा', 'तक्रार नोंदवा'],
  'gu-IN': ['બાકી ચૂકવો', 'મહેમાનને આમંત્રણ આપો', 'ફરિયાદ નોંધાવો'],
};

/** `/` on the resident host, `/resident` elsewhere. */
export const residentBase = (host: string): string => (/^my\./i.test(host) ? '' : '/resident');

/** The UI language for the manifest: `?lang=` first, then the `Accept-Language` list. */
export function manifestLocale(lang: string | null, acceptLanguage: string | null): UiLocale {
  if (isUiLocale(lang)) return lang;
  for (const part of (acceptLanguage ?? '').split(',')) {
    const tag = part.split(';')[0].trim();
    if (isUiLocale(tag)) return tag;
    const short = tag.split('-')[0].toLowerCase();
    const hit = UI_LOCALES.find(l => l.startsWith(`${short}-`));
    if (short && short !== 'en' && hit) return hit;
  }
  return DEFAULT_LOCALE;
}

export interface WebManifest {
  id: string;
  name: string;
  short_name: string;
  description: string;
  lang: string;
  dir: 'ltr';
  start_url: string;
  scope: string;
  display: 'standalone';
  orientation: 'portrait';
  theme_color: string;
  background_color: string;
  icons: { src: string; sizes: string; type: string; purpose?: string }[];
  shortcuts: { name: string; short_name: string; url: string; icons: { src: string; sizes: string }[] }[];
}

export function buildManifest(host: string, locale: UiLocale = DEFAULT_LOCALE): WebManifest {
  const base = residentBase(host);
  const [pay, guest, complaint] = SHORTCUTS[locale];
  const icon = [{ src: '/icons/icon-192.png', sizes: '192x192' }];
  return {
    id: `${base}/`,
    name: 'SocietyApp',
    short_name: 'SocietyApp',
    description: 'Your society: dues, visitors, help and notices.',
    lang: locale,
    dir: 'ltr',
    start_url: `${base}/?source=pwa`,
    scope: '/',
    display: 'standalone',
    orientation: 'portrait',
    theme_color: THEME_COLOR,
    background_color: BACKGROUND_COLOR,
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
      { src: '/icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
      { src: '/icons/icon.svg', sizes: 'any', type: 'image/svg+xml' },
    ],
    shortcuts: [
      { name: pay, short_name: pay, url: `${base}/pay?source=shortcut`, icons: icon },
      { name: guest, short_name: guest, url: `${base}/visitors/passes/new?source=shortcut`, icons: icon },
      { name: complaint, short_name: complaint, url: `${base}/help/new?source=shortcut`, icons: icon },
    ],
  };
}
