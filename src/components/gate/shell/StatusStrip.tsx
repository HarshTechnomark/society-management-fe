'use client';
/**
 * The status strip (spec 27 11.1): society and gate, guard, sync dot with text, connectivity chip, clock (a warning
 * chip when the tablet clock is wrong), battery and the language switch. Every status has an icon and a word.
 */
import { useSyncExternalStore } from 'react';
import { CONNECTIVITY_KEY, syncDot, type SyncDot } from '@/lib/gate/connectivity';
import { clockBanner } from '@/lib/gate/clock';
import { useBattery, useCorrectedNow } from '@/lib/gate/device';
import { useEngineState, useGateSession } from '@/lib/gate/GateProvider';
import { LOCALE_NAMES, UI_LOCALES, setUiLocale, useT, type MessageKey } from '@/lib/i18n';
import { useLogbookKeeper } from '../records/useLogbookKeeper';
import { GateLink } from './GateLink';

const noSubscribe = () => () => undefined;
/** False while rendering on the server and hydrating, true after: the clock is rendered only then (no #418). */
const useMounted = () =>
  useSyncExternalStore(
    noSubscribe,
    () => true,
    () => false,
  );

const DOT: Record<SyncDot, { tone: string; icon: string; key: MessageKey }> = {
  green: { tone: 'g-tone-ok', icon: '✓', key: 'gate.sync.green' },
  amber: { tone: 'g-tone-amber', icon: '↻', key: 'gate.sync.amber' },
  red: { tone: 'g-tone-red', icon: '!', key: 'gate.sync.red' },
  grey: { tone: 'g-tone-muted', icon: '‖', key: 'gate.sync.grey' },
};
const NET_TONE = {
  ONLINE: 'g-tone-ok',
  DEGRADED: 'g-tone-amber',
  OFFLINE: 'g-tone-red',
  BLOCKED: 'g-tone-muted',
};
const NET_ICON = { ONLINE: '●', DEGRADED: '◐', OFFLINE: '○', BLOCKED: '‖' };

export function StatusStrip() {
  const { t, locale } = useT();
  const state = useEngineState();
  const session = useGateSession();
  const battery = useBattery();
  const now = useCorrectedNow();
  const mounted = useMounted();
  useLogbookKeeper();
  const dotKind = syncDot(state.connectivity, state.counts);
  const dot = DOT[dotKind];
  const count = state.counts.failed > 0 ? state.counts.failed : state.counts.queued;
  // failures do not hide what is still waiting to send: both chips show
  const alsoWaiting = dotKind === 'red' && state.counts.failed > 0 && state.counts.queued > 0;
  const clock = clockBanner(state.clock.trust, state.clock.offsetMs);
  const tz = session.device?.timezone ?? 'Asia/Kolkata';
  const time = mounted
    ? new Intl.DateTimeFormat('en-IN', {
        timeZone: tz,
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
        numberingSystem: 'latn',
      }).format(new Date(now))
    : '--:--';
  const nextLocale = UI_LOCALES[(UI_LOCALES.indexOf(locale) + 1) % UI_LOCALES.length];
  const level = battery ? Math.round(battery.level * 100) : null;

  return (
    <header
      aria-label={t('gate.strip.label')}
      className="flex flex-wrap items-center gap-2 border-b-[length:var(--g-border-w)] border-[var(--g-line)] bg-[var(--g-surface)] px-3 py-2"
    >
      <div className="mr-auto min-w-0">
        <p className="truncate text-[1rem] font-bold" data-testid="gate-strip-site">
          {session.device?.societyName ?? t('gate.strip.noSociety')}
          {session.device && (
            <span className="font-semibold text-[var(--g-muted)]">
              {' · '}
              {session.device.gateName ?? t('gate.strip.noGate')}
            </span>
          )}
        </p>
        <p className="truncate text-[0.875rem] text-[var(--g-muted)]" data-testid="gate-strip-guard">
          {session.acting ? t('gate.strip.guard', { name: session.acting.name }) : t('gate.strip.noGuard')}
        </p>
      </div>
      {session.phase === 'UNLOCKED' && session.guard ? (
        // 27.7: the sync chip opens Sync Status, or the Failure Queue when something failed ("Failed (n)")
        <GateLink
          href={state.counts.failed > 0 ? '/gate/sync/failed' : '/gate/sync'}
          className={`g-chip ${dot.tone} min-h-[3rem] underline underline-offset-2`}
          data-testid="gate-sync-open"
          aria-label={`${t(dot.key, { count })}. ${t(state.counts.failed > 0 ? 'gate.records.strip.failed' : 'gate.records.strip.sync')}`}
        >
          <span role="status" aria-live="polite" data-testid="gate-sync-dot" className="inline-flex gap-1">
            <span aria-hidden="true">{dot.icon}</span>
            {t(dot.key, { count })}
          </span>
        </GateLink>
      ) : (
        <span role="status" aria-live="polite" className={`g-chip ${dot.tone}`} data-testid="gate-sync-dot">
          <span aria-hidden="true">{dot.icon}</span>
          {t(dot.key, { count })}
        </span>
      )}
      {alsoWaiting && (
        <span className={`g-chip ${DOT.amber.tone}`} data-testid="gate-sync-waiting">
          <span aria-hidden="true">{DOT.amber.icon}</span>
          {t(DOT.amber.key, { count: state.counts.queued })}
        </span>
      )}
      <span className={`g-chip ${NET_TONE[state.connectivity]}`} data-testid="gate-net-chip">
        <span aria-hidden="true">{NET_ICON[state.connectivity]}</span>
        {t(CONNECTIVITY_KEY[state.connectivity])}
      </span>
      {clock.show && (
        <span className="g-chip g-tone-amber" data-testid="gate-clock-chip">
          <span aria-hidden="true">!</span>
          {t('gate.clock.wrong')}
        </span>
      )}
      <span className="g-chip" aria-label={t('gate.clock.label', { time })}>
        <span aria-hidden="true">◷</span>
        {time}
      </span>
      {level !== null && (
        <span
          className={`g-chip ${!battery!.charging && level < 10 ? 'g-tone-red' : !battery!.charging && level < 20 ? 'g-tone-amber' : ''}`}
          data-testid="gate-battery"
        >
          <span aria-hidden="true">{battery!.charging ? '+' : '▮'}</span>
          {t(battery!.charging ? 'gate.battery.charging' : 'gate.battery.level', { level })}
        </span>
      )}
      <button
        type="button"
        className="g-btn"
        onClick={() => void setUiLocale(nextLocale)}
        aria-label={t('gate.lang.switch', { language: LOCALE_NAMES[nextLocale] })}
      >
        {LOCALE_NAMES[locale]}
      </button>
    </header>
  );
}
