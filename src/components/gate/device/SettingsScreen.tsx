'use client';
/**
 * Settings (spec 27 11.2, F28, F29, BR-27-55 to BR-27-59, BR-27-66): language, theme, text size, sound test and voice
 * prompts, animations, permissions with "Fix" help, this tablet (name, society, gate, app version, last sync, storage)
 * and About with Update now. Works offline (everything comes from the device and the cached config).
 *
 * What is kept where: the language per guard on this tablet (`session/persist.ts` saves the acting guard's choice);
 * theme, text size and voice for the tablet (`gatePrefs`, not personal data).
 */
import { useEffect, useState, type ReactNode } from 'react';
import { KioskChecklist } from '@/components/gate/auth/KioskChecklist';
import { useConsoleConfig, useDeviceFacts } from '@/components/gate/home/hooks';
import { HomeButton } from '@/components/gate/shell/GateLink';
import {
  formatBytes,
  motionState,
  readStorageUse,
  usePrefersReducedMotion,
  type MotionReason,
  type StorageUse,
} from '@/lib/gate/behaviour/power';
import { canSpeak, playTone, type ToneResult } from '@/lib/gate/behaviour/sound';
import {
  applyGateUpdate,
  gateRegistration,
  RUNNING_VERSION,
  updateStatus,
} from '@/lib/gate/behaviour/update';
import { useBattery, useUpdateAvailable } from '@/lib/gate/device';
import { useEngineState, useGateEngine, useGateSession } from '@/lib/gate/GateProvider';
import { gatePrefs, GATE_THEMES, TEXT_SIZES, useGatePrefs } from '@/lib/gate/theme';
import { LOCALE_NAMES, UI_LOCALES, setUiLocale, useT, type MessageKey } from '@/lib/i18n';

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section
      aria-labelledby={`gate-set-${id}`}
      data-testid={`gate-settings-${id}`}
      className="flex flex-col gap-3 rounded-3xl border-[length:var(--g-border-w)] border-[var(--g-line)] bg-[var(--g-surface)] p-4"
    >
      <h2 id={`gate-set-${id}`} className="text-[1.25rem] font-bold">
        {title}
      </h2>
      {children}
    </section>
  );
}

/** A row of choices; the chosen one is pressed and carries a tick (never colour alone). */
function Choices<K extends string>({
  label,
  value,
  options,
  onPick,
  testId,
}: {
  label: string;
  value: K;
  options: { key: K; text: string }[];
  onPick: (k: K) => void;
  testId: string;
}) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-[var(--g-gap)]">
      {options.map(o => (
        <button
          key={o.key}
          type="button"
          aria-pressed={value === o.key}
          data-testid={`${testId}-${o.key}`}
          className={`g-btn min-w-[9rem] ${value === o.key ? 'g-tone-blue' : ''}`}
          onClick={() => onPick(o.key)}
        >
          {value === o.key && <span aria-hidden="true">✓</span>}
          {o.text}
        </button>
      ))}
    </div>
  );
}

function Fact({ label, value, testId }: { label: string; value: ReactNode; testId?: string }) {
  return (
    <div className="flex flex-wrap justify-between gap-2 border-b-[length:var(--g-border-w)] border-[var(--g-line)] py-2 last:border-b-0">
      <dt className="text-[var(--g-muted)]">{label}</dt>
      <dd className="font-semibold" data-testid={testId}>
        {value}
      </dd>
    </div>
  );
}

const MOTION_KEY: Record<MotionReason, MessageKey> = {
  ON: 'gate.device.motion.on',
  SYSTEM: 'gate.device.motion.system',
  BATTERY: 'gate.device.motion.battery',
};
const TONE_KEY: Record<ToneResult, MessageKey> = {
  played: 'gate.device.sound.played',
  blocked: 'gate.device.sound.blocked',
  unsupported: 'gate.device.sound.unsupported',
};

export function SettingsScreen() {
  const { t, locale } = useT();
  const prefs = useGatePrefs();
  const session = useGateSession();
  const state = useEngineState();
  const engine = useGateEngine();
  const config = useConsoleConfig();
  const device = useDeviceFacts();
  const battery = useBattery();
  const reduced = usePrefersReducedMotion();
  const waiting = useUpdateAvailable();
  const [tone, setTone] = useState<ToneResult | null>(null);
  const [use, setUse] = useState<StorageUse | null>(null);
  const [updating, setUpdating] = useState(false);
  const [checked, setChecked] = useState(false);

  useEffect(() => {
    let live = true;
    void readStorageUse().then(u => live && setUse(u));
    return () => {
      live = false;
    };
  }, [state.storage]);

  const motion = motionState(reduced, battery);
  const status = updateStatus(RUNNING_VERSION, config?.app, waiting);
  const voiceOk = canSpeak(locale);
  const tz = device?.timezone ?? 'Asia/Kolkata';
  const when = (ms: number) =>
    new Intl.DateTimeFormat('en-IN', {
      timeZone: tz,
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
      numberingSystem: 'latn',
    }).format(new Date(ms));

  const update = async () => {
    setUpdating(true);
    await applyGateUpdate(engine);
  };
  const check = async () => {
    try {
      await gateRegistration.get()?.update?.();
    } catch {
      /* offline: nothing new */
    }
    setChecked(true);
  };

  return (
    <main
      className="mx-auto flex w-full max-w-5xl min-w-0 flex-col gap-4 p-4 pb-24 md:p-6 md:pb-24"
      data-testid="gate-settings"
    >
      <div className="flex min-w-0 flex-wrap items-center gap-3">
        <HomeButton />
        <h1 className="text-[1.75rem] font-bold">{t('gate.device.settings.title')}</h1>
      </div>

      <Section id="language" title={t('gate.device.language.title')}>
        <Choices
          label={t('gate.device.language.title')}
          value={locale}
          testId="gate-lang"
          options={UI_LOCALES.map(l => ({ key: l, text: LOCALE_NAMES[l] }))}
          onPick={l => void setUiLocale(l)}
        />
        <p className="text-[var(--g-muted)]">
          {session.acting
            ? t('gate.device.language.perGuard', { name: session.acting.name })
            : t('gate.device.language.device')}
        </p>
      </Section>

      <Section id="look" title={t('gate.device.look.title')}>
        <h3 className="font-semibold">{t('gate.device.theme.title')}</h3>
        <Choices
          label={t('gate.device.theme.title')}
          value={prefs.theme}
          testId="gate-theme"
          options={GATE_THEMES.map(k => ({ key: k, text: t(`gate.device.theme.${k}` as MessageKey) }))}
          onPick={theme => gatePrefs.set({ theme })}
        />
        <p className="text-[var(--g-muted)]">{t('gate.device.theme.help')}</p>
        <h3 className="font-semibold">{t('gate.device.size.title')}</h3>
        <Choices
          label={t('gate.device.size.title')}
          value={prefs.textSize}
          testId="gate-size"
          options={TEXT_SIZES.map(k => ({ key: k, text: t(`gate.device.size.${k}` as MessageKey) }))}
          onPick={textSize => gatePrefs.set({ textSize })}
        />
        <p data-testid="gate-motion" className="text-[var(--g-muted)]">
          {t(MOTION_KEY[motion])}
        </p>
        <p className="text-[var(--g-muted)]">{t('gate.device.look.saved')}</p>
      </Section>

      <Section id="sound" title={t('gate.device.sound.title')}>
        <p>{t('gate.device.sound.help')}</p>
        <button
          type="button"
          className="g-btn g-btn-primary self-start"
          data-testid="gate-sound-test"
          onClick={() => setTone(playTone('approved'))}
        >
          ♪ {t(tone === 'blocked' ? 'gate.device.sound.tapAgain' : 'gate.device.sound.test')}
        </button>
        {tone && (
          <p
            role="status"
            data-testid="gate-sound-result"
            className={`rounded-xl p-3 font-semibold ${tone === 'played' ? 'g-tone-ok' : 'g-tone-amber'}`}
          >
            <span aria-hidden="true">{tone === 'played' ? '✓ ' : '! '}</span>
            {t(TONE_KEY[tone])}
          </p>
        )}
        <button
          type="button"
          role="switch"
          aria-checked={prefs.voice}
          disabled={!voiceOk && !prefs.voice}
          data-testid="gate-voice"
          className={`g-btn self-start ${prefs.voice ? 'g-tone-blue' : ''}`}
          onClick={() => gatePrefs.set({ voice: !prefs.voice })}
        >
          <span aria-hidden="true">{prefs.voice ? '✓' : '○'}</span>
          {t('gate.device.voice.label')}: {t(prefs.voice ? 'gate.device.on' : 'gate.device.off')}
        </button>
        {!voiceOk && <p className="text-[var(--g-muted)]">{t('gate.device.voice.none')}</p>}
      </Section>

      <Section id="permissions" title={t('gate.device.permissions.title')}>
        <KioskChecklist />
      </Section>

      <Section id="tablet" title={t('gate.device.tablet.title')}>
        <dl>
          <Fact
            label={t('gate.device.tablet.name')}
            value={config?.device.name ?? '—'}
            testId="gate-device-name"
          />
          <Fact label={t('gate.device.tablet.society')} value={device?.societyName ?? '—'} />
          <Fact
            label={t('gate.device.tablet.gate')}
            value={device?.gateName ?? config?.device.gateName ?? t('gate.strip.noGate')}
            testId="gate-device-gate"
          />
          <Fact
            label={t('gate.device.tablet.version')}
            value={RUNNING_VERSION}
            testId="gate-device-version"
          />
          <Fact
            label={t('gate.device.tablet.lastSync')}
            value={state.lastSyncAt ? when(state.lastSyncAt) : t('gate.device.never')}
            testId="gate-device-sync"
          />
          <Fact
            label={t('gate.device.tablet.storage')}
            testId="gate-device-storage"
            value={
              use && use.quotaBytes > 0
                ? t('gate.device.tablet.storageUse', {
                    used: formatBytes(use.usageBytes),
                    total: formatBytes(use.quotaBytes),
                  })
                : t('gate.device.unknown')
            }
          />
          <Fact
            label={t('gate.device.tablet.queue')}
            value={t('gate.device.tablet.queueUse', {
              outbox: state.storage.outboxPct,
              media: state.storage.mediaPct,
            })}
          />
          <Fact
            label={t('gate.device.tablet.kept')}
            value={t(
              use?.persisted === true
                ? 'gate.device.tablet.keptYes'
                : use?.persisted === false
                  ? 'gate.device.tablet.keptNo'
                  : 'gate.device.unknown',
            )}
          />
        </dl>
      </Section>

      <Section id="about" title={t('gate.device.about.title')}>
        <dl>
          <Fact label={t('gate.device.about.running')} value={RUNNING_VERSION} />
          <Fact label={t('gate.device.about.latest')} value={config?.app.latestAppVersion ?? '—'} />
        </dl>
        <p
          role="status"
          data-testid="gate-update-status"
          className={`rounded-xl p-3 font-semibold ${status.required ? 'g-tone-red' : status.available ? 'g-tone-blue' : 'g-tone-ok'}`}
        >
          <span aria-hidden="true">{status.required ? '! ' : status.available ? 'i ' : '✓ '}</span>
          {t(
            status.required
              ? 'gate.device.update.required'
              : status.available
                ? 'gate.device.update.available'
                : checked
                  ? 'gate.device.update.checked'
                  : 'gate.device.update.current',
          )}
        </p>
        {status.available ? (
          <>
            <button
              type="button"
              className="g-btn g-btn-primary self-start"
              data-testid="gate-update-now"
              disabled={updating}
              onClick={() => void update()}
            >
              ↻ {t(updating ? 'gate.device.update.working' : 'gate.device.update.now')}
            </button>
            {state.counts.queued > 0 && (
              <p className="text-[var(--g-muted)]">{t('gate.device.update.keeps')}</p>
            )}
          </>
        ) : (
          <button
            type="button"
            className="g-btn self-start"
            data-testid="gate-update-check"
            onClick={() => void check()}
          >
            {t('gate.device.update.check')}
          </button>
        )}
      </Section>
    </main>
  );
}
