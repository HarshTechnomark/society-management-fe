'use client';
import { useState } from 'react';
import { PageError, Skeleton } from '@/components/resident/states/States';
import { errorText } from '@/components/resident/states/errorKey';
import { Switch } from '@/components/ui/Switch';
import { useToast } from '@/components/ui/Toast';
import { cx } from '@/components/ui/cx';
import { ApiError } from '@/lib/apiClient';
import { useT, type MessageKey } from '@/lib/i18n';
import {
  applyPreferences,
  loadPreferences,
  updatePreferences,
  usePreferences,
} from '@/lib/resident/preferences';
import type { Preferences, PreferencesPatch, TextSize, ThemeMode } from '@/types/resident';
import { ProfilePage } from './ProfileList';

const THEMES: ThemeMode[] = ['SYSTEM', 'LIGHT', 'DARK'];
const SIZES: TextSize[] = ['NORMAL', 'LARGE', 'XLARGE'];
const PREVIEW_PX: Record<TextSize, number> = { NORMAL: 15, LARGE: 18, XLARGE: 21 };

/**
 * Appearance (spec 25 section 11.10, F12): theme, text size with a live preview, high contrast and simple mode
 * (BR-25-23: forces at least Large text). Local first: the page changes at once, then `PATCH /me/preferences`; a
 * network failure keeps the local look and shows a warning. Home layout edit mode (Could) is not built here.
 */
export function AppearanceScreen() {
  const { t } = useT();
  const { prefs, error } = usePreferences();
  return (
    <ProfilePage
      title={t('profile.appearance.title')}
      lead={t('profile.appearance.lead')}
      backLabel={t('tab.profile')}
      testId="appearance-screen"
    >
      {prefs ? (
        <Form prefs={prefs} />
      ) : error != null ? (
        <PageError error={error} onRetry={() => void loadPreferences(true)} />
      ) : (
        <Skeleton lines={5} card />
      )}
    </ProfilePage>
  );
}

type Look = Pick<Preferences, 'themeMode' | 'textSize' | 'highContrast' | 'simpleMode'>;

function Form({ prefs: saved }: { prefs: Preferences }) {
  const { t } = useT();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  /** Changes shown on this device that the server does not have yet (offline). */
  const [local, setLocal] = useState<Partial<Look>>({});
  const prefs: Preferences = { ...saved, ...local };

  const change = async (patch: Partial<Look>) => {
    const next = { ...local, ...patch };
    setLocal(next);
    applyPreferences({ ...saved, ...next });
    setBusy(true);
    try {
      await updatePreferences(next as PreferencesPatch);
      setLocal({});
      toast.show(t('profile.appearance.saved'));
    } catch (e) {
      if (e instanceof ApiError && e.status === 0) {
        // offline: `updatePreferences` put the saved look back; this phone keeps the change until it is saved
        applyPreferences({ ...saved, ...next });
        toast.show(t('profile.appearance.savedLocally'), 'warning');
      } else {
        setLocal({});
        applyPreferences(saved);
        toast.show(errorText(e), 'error');
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid gap-4">
      <Choice
        title={t('profile.appearance.theme')}
        values={THEMES}
        value={prefs.themeMode}
        label={v => t(`profile.appearance.theme.${v}` as MessageKey)}
        disabled={busy}
        onChange={v => void change({ themeMode: v })}
      />
      <Choice
        title={t('profile.appearance.textSize')}
        values={SIZES}
        value={prefs.textSize}
        label={v => t(`profile.appearance.size.${v}` as MessageKey)}
        disabled={busy}
        onChange={v => void change({ textSize: v })}
      />
      <section className="glass p-4" aria-labelledby="appearance-preview">
        <h2 id="appearance-preview" className="text-[13px] font-bold uppercase tracking-wide text-muted">
          {t('profile.language.preview')}
        </h2>
        <p
          className="mt-1"
          data-testid="text-preview"
          style={{
            fontSize: PREVIEW_PX[prefs.simpleMode && prefs.textSize === 'NORMAL' ? 'LARGE' : prefs.textSize],
          }}
        >
          {t('profile.appearance.sample')}
        </p>
      </section>
      <section className="glass overflow-hidden">
        <Toggle
          title={t('profile.appearance.contrast')}
          sub={t('profile.appearance.contrast.sub')}
          checked={prefs.highContrast}
          disabled={busy}
          onChange={v => void change({ highContrast: v })}
        />
        <Toggle
          title={t('profile.appearance.simple')}
          sub={t('profile.appearance.simple.sub')}
          checked={prefs.simpleMode}
          disabled={busy}
          onChange={v => void change({ simpleMode: v })}
        />
      </section>
    </div>
  );
}

function Choice<T extends string>({
  title,
  values,
  value,
  label,
  disabled,
  onChange,
}: {
  title: string;
  values: T[];
  value: T;
  label: (v: T) => string;
  disabled: boolean;
  onChange: (v: T) => void;
}) {
  return (
    <section className="glass p-4">
      <h2 className="mb-2 text-[15px] font-bold">{title}</h2>
      <div role="radiogroup" aria-label={title} className="flex flex-wrap gap-2">
        {values.map(v => (
          <button
            key={v}
            type="button"
            role="radio"
            aria-checked={value === v}
            disabled={disabled}
            onClick={() => value !== v && onChange(v)}
            className={cx(
              'min-h-[44px] rounded-full px-4 text-[14px] font-semibold',
              value === v ? 'bg-navy text-[#FDF8EE]' : 'bg-white/60 text-ink-2 hover:bg-white/90',
            )}
          >
            {label(v)}
          </button>
        ))}
      </div>
    </section>
  );
}

function Toggle({
  title,
  sub,
  checked,
  disabled,
  onChange,
}: {
  title: string;
  sub: string;
  checked: boolean;
  disabled: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <div className="flex min-h-[56px] items-center justify-between gap-3 border-b border-[var(--line)] px-4 py-3 last:border-0">
      <span className="min-w-0">
        <span className="block text-[15px] font-semibold">{title}</span>
        <span className="block text-[12.5px] text-muted">{sub}</span>
      </span>
      <Switch label={title} checked={checked} disabled={disabled} onChange={onChange} />
    </div>
  );
}
