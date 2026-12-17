'use client';
/**
 * The frame every daily work screen shares (spec 27 11.2, 11.4): Home button, title, the screen hidden when the plan
 * feature or the permission is missing (spec 2.1), and the small status blocks (saved, error with `requestId`,
 * "from this tablet" note). Console look: `g-*` classes and `--g-*` colours only.
 */
import type { ReactNode } from 'react';
import type { PermissionKey } from '@/constants/permissions';
import { useT, type MessageKey } from '@/lib/i18n';
import type { ConsoleFeatures } from '@/types/gate';
import { useDeviceFacts, useFeature, useGatePermission } from '../home/hooks';
import type { ListSource } from './listCache';
import { HomeButton } from '../shell/GateLink';

export function DailyScreen({
  titleKey,
  feature,
  perm,
  testId,
  chips,
  children,
}: {
  titleKey: MessageKey;
  feature?: keyof ConsoleFeatures;
  perm?: PermissionKey;
  testId: string;
  chips?: ReactNode;
  children: ReactNode;
}) {
  const { t } = useT();
  const on = useFeature(feature ?? 'sos');
  const allowed = useGatePermission(perm ?? ('gate.visitors.view' as PermissionKey));
  const hidden = (feature && on === false) || (perm && !allowed);
  return (
    <main
      className="mx-auto flex w-full max-w-5xl min-w-0 flex-col gap-4 p-4 pb-24 md:p-6 md:pb-24"
      data-testid={testId}
    >
      <div className="flex min-w-0 flex-wrap items-center gap-3">
        <HomeButton />
        <h1 className="min-w-0 text-[1.75rem] font-bold break-words">{t(titleKey)}</h1>
        {!hidden && chips}
      </div>
      {hidden ? (
        <p role="status" className="g-tone-muted rounded-2xl p-4" data-testid="gate-daily-hidden">
          {t(feature && on === false ? 'gate.daily.hiddenPlan' : 'gate.daily.hiddenPerm')}
        </p>
      ) : (
        children
      )}
    </main>
  );
}

/** A tab row (Deliveries: At gate / Receive; Moves: Moves / Renovations). */
export function Tabs<K extends string>({
  value,
  onChange,
  tabs,
  label,
}: {
  value: K;
  onChange: (k: K) => void;
  tabs: { key: K; label: string }[];
  label: string;
}) {
  return (
    <div role="tablist" aria-label={label} className="flex min-w-0 flex-wrap gap-[var(--g-gap)]">
      {tabs.map(tb => (
        <button
          key={tb.key}
          type="button"
          role="tab"
          aria-selected={value === tb.key}
          className={`g-btn min-w-[8rem] ${value === tb.key ? 'g-tone-blue' : ''}`}
          onClick={() => onChange(tb.key)}
        >
          {tb.label}
        </button>
      ))}
    </div>
  );
}

export function SavedNote({ keyName, testId }: { keyName: MessageKey; testId?: string }) {
  const { t } = useT();
  return (
    <p
      role="status"
      className="g-tone-ok rounded-2xl p-3 font-semibold"
      data-testid={testId ?? 'gate-daily-notice'}
    >
      ✓ {t(keyName)}
    </p>
  );
}

export interface ShownError {
  key: MessageKey;
  requestId?: string;
}

export function ErrorNote({ error }: { error: ShownError | null }) {
  const { t } = useT();
  if (!error) return null;
  return (
    <div role="alert" className="g-tone-red rounded-2xl p-3" data-testid="gate-daily-error">
      <p className="font-semibold">{t(error.key)}</p>
      {error.requestId && (
        <p className="text-[0.875rem]">{t('gate.error.requestId', { id: error.requestId })}</p>
      )}
    </div>
  );
}

/** "Saved copy from 10:42" / "Data is too old" / "Not saved on this tablet yet". */
export function SourceNote({ source, at }: { source: ListSource; at: number | null }) {
  const { t } = useT();
  const time = useClock();
  if (source === 'cache')
    return (
      <p
        role="status"
        className="g-chip g-tone-blue self-start whitespace-normal"
        data-testid="gate-daily-cached"
      >
        ⓘ {t('gate.daily.fromCache', { time: at ? time(new Date(at).toISOString()) : '–' })}
      </p>
    );
  if (source === 'locked')
    return (
      <p role="status" className="g-tone-amber rounded-2xl p-4" data-testid="gate-daily-locked">
        ⚠ {t('gate.daily.locked')}
      </p>
    );
  if (source === 'none')
    return (
      <p role="status" className="g-tone-amber rounded-2xl p-4" data-testid="gate-daily-nocache">
        ⚠ {t('gate.daily.noCache')}
      </p>
    );
  return null;
}

/** `HH:mm` (24 h, Western digits) in the society timezone; `withDate`: `16 Dec, 14:30`. */
export function useClock(withDate = false): (iso: string | null | undefined) => string {
  const device = useDeviceFacts();
  const tz = device?.timezone ?? 'Asia/Kolkata';
  return (iso: string | null | undefined) => {
    if (!iso) return '–';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '–';
    return new Intl.DateTimeFormat('en-IN', {
      ...(withDate ? { day: 'numeric', month: 'short' } : {}),
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
      numberingSystem: 'latn',
      timeZone: tz,
    } as Intl.DateTimeFormatOptions).format(d);
  };
}

/** A list row card. */
export function Row({ children, testId }: { children: ReactNode; testId: string }) {
  return (
    <li
      data-testid={testId}
      className="flex min-w-0 flex-wrap items-center gap-3 rounded-2xl border-[length:var(--g-border-w)] border-[var(--g-line)] bg-[var(--g-surface)] p-3"
    >
      {children}
    </li>
  );
}

/** A labelled text input in the console style (48 px+). */
export function Field({
  id,
  label,
  value,
  onChange,
  error,
  inputMode,
  maxLength,
  placeholder,
  multiline,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  error?: string | null;
  inputMode?: 'text' | 'numeric' | 'tel';
  maxLength?: number;
  placeholder?: string;
  multiline?: boolean;
}) {
  const common = {
    id,
    value,
    maxLength,
    placeholder,
    'aria-invalid': !!error,
    'aria-describedby': error ? `${id}-err` : undefined,
    className: 'g-btn w-full min-w-0 justify-start text-left font-normal',
  };
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <label htmlFor={id} className="text-[1.125rem] font-semibold">
        {label}
      </label>
      {multiline ? (
        <textarea {...common} rows={3} onChange={e => onChange(e.target.value)} />
      ) : (
        <input {...common} inputMode={inputMode} onChange={e => onChange(e.target.value)} />
      )}
      {error && (
        <p id={`${id}-err`} className="text-[var(--g-bad)]">
          {error}
        </p>
      )}
    </div>
  );
}
