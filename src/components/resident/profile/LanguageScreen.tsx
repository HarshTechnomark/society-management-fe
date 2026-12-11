'use client';
import { useEffect, useRef, useState } from 'react';
import { draftOf, toBody } from '@/components/notifications/prefs';
import { NeedsInternet } from '@/components/resident/states/States';
import { errorText } from '@/components/resident/states/errorKey';
import { Checkbox } from '@/components/ui/Checkbox';
import { useToast } from '@/components/ui/Toast';
import { cx } from '@/components/ui/cx';
import { ApiError } from '@/lib/apiClient';
import {
  LOCALE_NAMES,
  UI_LOCALES,
  loadLocale,
  setUiLocale,
  translate,
  useT,
  type UiLocale,
} from '@/lib/i18n';
import { useOnline } from '@/lib/resident/online';
import { updatePreferences, usePreferences } from '@/lib/resident/preferences';
import { notificationsService } from '@/services/notifications.service';
import { ProfilePage } from './ProfileList';

/** True when the error means "no network" (apply locally now, sync later). */
const isNetwork = (e: unknown) => e instanceof ApiError && e.status === 0;

/**
 * Language (spec 25 section 11.10, BR-25-24): the four app languages in their own script with a live preview; the
 * choice applies at once on this device and is saved with `PATCH /me/preferences { language }` (sent again when the
 * connection is back). "Use this language for messages too" also saves module 16 `notification_preferences.locale`.
 */
export function LanguageScreen() {
  const { t, locale } = useT();
  const toast = useToast();
  const online = useOnline();
  const { prefs } = usePreferences();
  const [pending, setPending] = useState<UiLocale | null>(null);
  const [preview, setPreview] = useState<UiLocale>(locale);
  // the page may open before the saved language is in (first render in English): the preview follows the UI language
  const [shownLocale, setShownLocale] = useState<UiLocale>(locale);
  if (shownLocale !== locale) {
    setShownLocale(locale);
    setPreview(locale);
  }
  const [messagesToo, setMessagesToo] = useState(false);
  const [busy, setBusy] = useState(false);
  const [, setLoaded] = useState(0);
  const current = pending ?? prefs?.language ?? locale;

  useEffect(() => {
    let live = true;
    void loadLocale(preview).then(() => live && setLoaded(n => n + 1));
    return () => {
      live = false;
    };
  }, [preview]);

  const save = async (lang: UiLocale) => {
    setBusy(true);
    try {
      await updatePreferences({ language: lang });
      if (messagesToo) {
        const n = await notificationsService.preferences();
        await notificationsService.savePreferences({ ...toBody(draftOf(n), n.version), locale: lang });
      }
      setPending(null);
      await loadLocale(lang);
      toast.show(translate('profile.language.saved', undefined, lang));
    } catch (e) {
      if (isNetwork(e)) toast.show(t('profile.language.savedLocally'), 'warning');
      else {
        setPending(null);
        toast.show(errorText(e), 'error');
      }
    } finally {
      setBusy(false);
    }
  };

  // BR-25-24 "applies locally at once, syncs when online": send the pending choice when the connection is back
  const retry = useRef<() => void>(() => {});
  useEffect(() => {
    retry.current = () => {
      if (pending && !busy) void save(pending);
    };
  });
  useEffect(() => {
    const fn = () => retry.current();
    window.addEventListener('online', fn);
    return () => window.removeEventListener('online', fn);
  }, []);

  const choose = (lang: UiLocale) => {
    setPreview(lang);
    setPending(lang);
    void setUiLocale(lang);
    if (online) void save(lang);
  };

  return (
    <ProfilePage
      title={t('profile.language.title')}
      lead={t('profile.language.lead')}
      backLabel={t('tab.profile')}
      testId="language-screen"
    >
      <div role="radiogroup" aria-label={t('profile.language.title')} className="grid gap-2 sm:grid-cols-2">
        {UI_LOCALES.map(l => (
          <button
            key={l}
            type="button"
            role="radio"
            aria-checked={current === l}
            lang={l}
            disabled={busy}
            onClick={() => choose(l)}
            onFocus={() => setPreview(l)}
            onMouseEnter={() => setPreview(l)}
            className={cx(
              'glass flex min-h-[64px] items-center justify-between gap-2 p-4 text-left text-[18px] font-bold',
              current === l && 'ring-2 ring-navy',
            )}
          >
            {LOCALE_NAMES[l]}
            {current === l && (
              <span aria-hidden="true" className="text-[13px] font-semibold text-navy">
                ✓
              </span>
            )}
          </button>
        ))}
      </div>
      <section className="glass mt-4 p-4" aria-live="polite" aria-labelledby="lang-preview" lang={preview}>
        <h2 id="lang-preview" className="text-[13px] font-bold uppercase tracking-wide text-muted">
          {t('profile.language.preview')}
        </h2>
        <p className="mt-1 text-[16px] font-semibold">
          {translate('tab.home', undefined, preview)} · {translate('tab.pay', undefined, preview)} ·{' '}
          {translate('tab.help', undefined, preview)}
        </p>
        <p className="text-[14px] text-muted">{translate('profile.language.sample', undefined, preview)}</p>
      </section>
      <div className="mt-4">
        <Checkbox
          label={t('profile.language.messagesToo')}
          checked={messagesToo}
          onChange={e => setMessagesToo(e.target.checked)}
        />
        {!online && (
          <p className="mt-2 text-[13px]">
            <NeedsInternet /> {t('profile.language.offline')}
          </p>
        )}
      </div>
    </ProfilePage>
  );
}
