'use client';
import { useState } from 'react';
import { draftOf, toBody } from '@/components/notifications/prefs';
import { NeedsInternet } from '@/components/resident/states/States';
import { errorText } from '@/components/resident/states/errorKey';
import { Switch } from '@/components/ui/Switch';
import { useToast } from '@/components/ui/Toast';
import { useLoad } from '@/hooks/useLoad';
import { ApiError } from '@/lib/apiClient';
import { useT, type MessageKey } from '@/lib/i18n';
import { useOnline } from '@/lib/resident/online';
import { notificationsService } from '@/services/notifications.service';
import { PREF_CHANNELS, type PrefChannel, type Preferences } from '@/types/notifications';

/** Spec 11.10: each quick toggle is a view over these module 16 categories. */
export const QUICK_TOGGLES: { key: 'gate' | 'payments' | 'notices'; categories: string[] }[] = [
  { key: 'gate', categories: ['VISITORS'] },
  { key: 'payments', categories: ['PAYMENTS', 'BILLING'] },
  { key: 'notices', categories: ['NOTICES'] },
];

/** On when any channel of any of its categories is on. */
export function toggleOn(prefs: Preferences, categories: string[]): boolean {
  return prefs.categories.some(c => categories.includes(c.key) && PREF_CHANNELS.some(ch => c.channels[ch]));
}

/**
 * The PUT body (spec 8.23 replaces everything) with every channel of `categories` set to `on`. WhatsApp is switched on
 * only when the society offers it. A category the answer did not list is added; locked ones are never sent (BR-16-33).
 */
export function quickBody(prefs: Preferences, categories: string[], on: boolean) {
  const d = draftOf(prefs);
  const locked = new Set(prefs.categories.filter(c => c.locked).map(c => c.key));
  for (const key of categories) {
    if (locked.has(key)) continue;
    d.categories[key] = Object.fromEntries(
      PREF_CHANNELS.map(ch => [ch, on && (ch !== 'WHATSAPP' || prefs.whatsapp.available)]),
    ) as Record<PrefChannel, boolean>;
  }
  return toBody(d, prefs.version);
}

/** Gate alerts, Payments, Notices switches at the top of the notification settings (module 16 preferences). */
export function NotificationQuickToggles() {
  const { t } = useT();
  const toast = useToast();
  const online = useOnline();
  const load = useLoad(() => notificationsService.preferences(), 'quick-prefs');
  const [prefs, setPrefs] = useState<Preferences | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const current = prefs ?? load.data;

  const flip = async (key: string, categories: string[], on: boolean) => {
    if (!current) return;
    setBusy(key);
    try {
      setPrefs(await notificationsService.savePreferences(quickBody(current, categories, on)));
      toast.show(t('profile.notifications.saved'));
    } catch (e) {
      toast.show(errorText(e), 'error');
      if (e instanceof ApiError && e.code === 'STALE_VERSION') {
        setPrefs(null);
        load.reload();
      }
    } finally {
      setBusy(null);
    }
  };

  if (load.error != null && !current)
    return <p className="px-4 py-3 text-[13.5px] text-muted">{errorText(load.error)}</p>;
  if (!current)
    return <div className="skeleton mx-4 my-3 h-10" role="status" aria-label={t('states.loading')} />;
  return (
    <ul aria-label={t('profile.notifications.quick')} data-testid="quick-toggles">
      {QUICK_TOGGLES.map(q => {
        const label = t(`profile.notifications.${q.key}` as MessageKey);
        return (
          <li
            key={q.key}
            className="flex min-h-[52px] items-center justify-between gap-3 border-b border-[var(--line)] px-4 py-2.5 last:border-0"
          >
            <span className="min-w-0">
              <span className="block text-[15px] font-semibold">{label}</span>
              <span className="block text-[12.5px] text-muted">
                {t(`profile.notifications.${q.key}.sub` as MessageKey)}
              </span>
            </span>
            <span className="flex items-center gap-2">
              {!online && <NeedsInternet />}
              <Switch
                label={label}
                checked={toggleOn(current, q.categories)}
                disabled={!online || busy !== null}
                onChange={v => void flip(q.key, q.categories, v)}
              />
            </span>
          </li>
        );
      })}
    </ul>
  );
}
