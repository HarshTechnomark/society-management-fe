'use client';
/**
 * Sync Status (spec 27 F25, 11.2, US-27-05; gate-console README 11.4): what this tablet still has to send and how
 * the link to the server is.
 *
 * - Queue counts per state, the oldest waiting event's age (BR-27-30), last sync, connectivity, clock offset.
 * - "Sync now" (`engine.syncNow()`, ignores the backoff once, BR-27-28).
 * - "Failed (n)" opens the Failure Queue; CONFLICT items are listed here (5.9: "shows in the Sync Status conflict
 *   list").
 * - Server batch history `GET /gate/sync/batches` (this device, 7 days), kept sealed for offline reading.
 * - Ages of the stored data ("data may be outdated"): reference data (bootstrap), vehicles, batch history.
 */
import { useEffect, useState } from 'react';
import { PERMISSIONS } from '@/constants/permissions';
import { CONNECTIVITY_KEY } from '@/lib/gate/connectivity';
import { useCorrectedNow } from '@/lib/gate/device';
import { useEngineState, useGateEngine } from '@/lib/gate/GateProvider';
import { loadDraft, saveDraft } from '@/lib/gate/records/store';
import { useT, type MessageKey } from '@/lib/i18n';
import { gateSyncService } from '@/services/gate/sync.service';
import type { BatchHistoryItem } from '@/types/gate';
import { DailyScreen, useClock } from '../daily/DailyScreen';
import { useOnline } from '../home/hooks';
import { GateLink } from '../shell/GateLink';
import { failureOf } from '../visitors/errorText';
import { useFailureItems } from './FailureQueueScreen';
import { codeText, failureText, statusKey, typeKey } from './text';

const HOUR = 3_600_000;
/** Vehicle list is "outdated" after 24 hours (27.5 vehicle lookup). */
const VEHICLES_OLD_MS = 24 * HOUR;

const COUNT_ROWS: {
  key: 'pending' | 'sending' | 'held' | 'conflict' | 'rejected' | 'expired';
  tone: string;
}[] = [
  { key: 'pending', tone: 'g-tone-amber' },
  { key: 'sending', tone: 'g-tone-blue' },
  { key: 'held', tone: 'g-tone-amber' },
  { key: 'conflict', tone: 'g-tone-blue' },
  { key: 'rejected', tone: 'g-tone-red' },
  { key: 'expired', tone: 'g-tone-red' },
];

/** "3 min", "2 h", "1 day": Western digits, rounded down. */
export function ageText(
  ms: number,
  t: (k: MessageKey, v?: Record<string, string | number>) => string,
): string {
  const m = Math.max(0, Math.floor(ms / 60_000));
  if (m < 60) return t('gate.records.age.minutes', { n: m });
  const h = Math.floor(m / 60);
  if (h < 48) return t('gate.records.age.hours', { n: h });
  return t('gate.records.age.days', { n: Math.floor(h / 24) });
}

interface History {
  rows: BatchHistoryItem[];
  source: 'loading' | 'server' | 'cache' | 'none';
  savedAt: number | null;
  error: { code: string; requestId?: string } | null;
}

export function SyncStatusScreen() {
  const { t } = useT();
  const engine = useGateEngine();
  const state = useEngineState();
  const online = useOnline();
  const now = useCorrectedNow();
  const time = useClock(true);
  const { items } = useFailureItems();
  const conflicts = (items ?? []).filter(i => i.status === 'CONFLICT');
  const [syncing, setSyncing] = useState(false);
  const [history, setHistory] = useState<History>({
    rows: [],
    source: 'loading',
    savedAt: null,
    error: null,
  });
  const [round, setRound] = useState(0);

  useEffect(() => {
    let live = true;
    void (async () => {
      if (online) {
        try {
          const r = await gateSyncService.batches({ limit: 20 });
          if (!live) return;
          setHistory({ rows: r.data, source: 'server', savedAt: Date.now(), error: null });
          void saveDraft(engine, 'batches', r.data).catch(() => undefined);
          return;
        } catch (e) {
          const f = failureOf(e);
          const s = await loadDraft<BatchHistoryItem[]>(engine, 'batches').catch(() => null);
          if (live)
            setHistory({
              rows: s?.value ?? [],
              source: s ? 'cache' : 'none',
              savedAt: s?.savedAt ?? null,
              error: f.code === 'OFFLINE' ? null : { code: f.code, requestId: f.requestId },
            });
          return;
        }
      }
      const s = await loadDraft<BatchHistoryItem[]>(engine, 'batches').catch(() => null);
      if (live)
        setHistory({
          rows: s?.value ?? [],
          source: s ? 'cache' : 'none',
          savedAt: s?.savedAt ?? null,
          error: null,
        });
    })();
    return () => {
      live = false;
    };
  }, [engine, online, round, state.lastSyncAt]);

  const syncNow = async () => {
    setSyncing(true);
    try {
      await engine.syncNow();
    } catch {
      /* the counts tell */
    } finally {
      setSyncing(false);
      setRound(r => r + 1);
    }
  };

  const c = state.counts;
  const allSynced = c.queued === 0 && c.failed === 0;
  const offsetS = Math.round(state.clock.offsetMs / 1000);
  const refAge = state.cache.lastBootstrapAt ? now - state.cache.lastBootstrapAt : null;
  const vehAge = state.cache.vehiclesAt ? now - state.cache.vehiclesAt : null;

  return (
    <DailyScreen
      titleKey="gate.records.sync.title"
      perm={PERMISSIONS.gate.visitors.view}
      testId="gate-sync-status"
    >
      <section
        aria-live="polite"
        className={`rounded-2xl p-4 text-[1.25rem] font-bold ${
          allSynced ? 'g-tone-ok' : c.failed > 0 ? 'g-tone-red' : 'g-tone-amber'
        }`}
        data-testid="gate-sync-summary"
      >
        {allSynced
          ? `✓ ${t('gate.records.sync.allSynced')}`
          : c.failed > 0
            ? `! ${t('gate.records.sync.someFailed', { count: c.failed })}`
            : `↻ ${t('gate.records.sync.waiting', { count: c.queued })}`}
        {state.oldestAgeMs !== null && c.queued > 0 && (
          <span
            className={`mt-1 block text-[1rem] font-semibold ${state.ageLevel === 'RED' ? 'g-tone-red' : ''}`}
            data-testid="gate-sync-oldest"
          >
            {t('gate.records.sync.oldest', { age: ageText(state.oldestAgeMs, t) })}
          </span>
        )}
      </section>

      <div className="flex flex-wrap gap-[var(--g-gap)]">
        <button
          type="button"
          className="g-btn g-btn-primary min-w-[12rem]"
          disabled={syncing || state.syncing || !online}
          onClick={() => void syncNow()}
          data-testid="gate-sync-now"
        >
          {syncing || state.syncing
            ? `↻ ${t('gate.records.sync.syncing')}`
            : `↻ ${t('gate.records.sync.now')}`}
        </button>
        {c.failed > 0 && (
          <GateLink href="/gate/sync/failed" className="g-btn g-tone-red" data-testid="gate-sync-failed-link">
            ! {t('gate.sync.red', { count: c.failed })}
          </GateLink>
        )}
      </div>
      {!online && <p className="text-[var(--g-muted)]">{t('gate.records.sync.needsNet')}</p>}

      <section aria-label={t('gate.records.sync.counts')}>
        <h2 className="mb-2 text-[1.25rem] font-bold">{t('gate.records.sync.counts')}</h2>
        <ul className="grid grid-cols-2 gap-[var(--g-gap)] sm:grid-cols-3 lg:grid-cols-6">
          {COUNT_ROWS.map(r => (
            <li
              key={r.key}
              data-testid={`gate-sync-count-${r.key}`}
              className={`flex flex-col rounded-2xl px-4 py-2 ${c[r.key] > 0 ? r.tone : 'border-[length:var(--g-border-w)] border-[var(--g-line)] bg-[var(--g-surface)]'}`}
            >
              <span className="text-[2rem] font-bold tabular-nums">{c[r.key]}</span>
              <span>{t(statusKey(r.key.toUpperCase()))}</span>
            </li>
          ))}
        </ul>
      </section>

      <section aria-label={t('gate.records.sync.device')}>
        <h2 className="mb-2 text-[1.25rem] font-bold">{t('gate.records.sync.device')}</h2>
        <dl className="grid grid-cols-[minmax(0,auto)_minmax(0,1fr)] gap-x-4 gap-y-2 rounded-2xl border-[length:var(--g-border-w)] border-[var(--g-line)] bg-[var(--g-surface)] p-4">
          <dt className="font-semibold">{t('gate.records.sync.lastSync')}</dt>
          <dd data-testid="gate-sync-last">
            {state.lastSyncAt
              ? `${time(new Date(state.lastSyncAt).toISOString())} (${t('gate.records.age.ago', { age: ageText(now - state.lastSyncAt, t) })})`
              : t('gate.records.sync.never')}
          </dd>
          <dt className="font-semibold">{t('gate.records.sync.connection')}</dt>
          <dd data-testid="gate-sync-net">
            {t(CONNECTIVITY_KEY[state.connectivity])}
            {state.blocked && ` · ${t(`gate.records.sync.blocked.${state.blocked}` as MessageKey)}`}
          </dd>
          <dt className="font-semibold">{t('gate.records.sync.clock')}</dt>
          <dd data-testid="gate-sync-clock">
            {t(`gate.records.sync.trust.${state.clock.trust}` as MessageKey)}
            {state.clock.measuredAt !== null &&
              ` · ${t('gate.records.sync.offset', { seconds: offsetS > 0 ? `+${offsetS}` : String(offsetS) })}`}
          </dd>
        </dl>
      </section>

      <section aria-label={t('gate.records.sync.ages')}>
        <h2 className="mb-2 text-[1.25rem] font-bold">{t('gate.records.sync.ages')}</h2>
        <ul className="flex flex-col gap-2" data-testid="gate-sync-ages">
          <AgeRow
            label={t('gate.records.sync.age.reference')}
            age={refAge}
            old={state.cache.state !== 'FRESH'}
            t={t}
          />
          <AgeRow
            label={t('gate.records.sync.age.vehicles')}
            age={vehAge}
            old={vehAge === null || vehAge > VEHICLES_OLD_MS}
            t={t}
          />
          <AgeRow
            label={t('gate.records.sync.age.history')}
            age={history.savedAt !== null ? now - history.savedAt : null}
            old={history.source !== 'server'}
            t={t}
          />
        </ul>
      </section>

      {conflicts.length > 0 && (
        <section aria-label={t('gate.records.fail.conflicts')}>
          <h2 className="mb-2 text-[1.25rem] font-bold">{t('gate.records.fail.conflicts')}</h2>
          <ul className="flex flex-col gap-2" data-testid="gate-sync-conflicts">
            {conflicts.map(v => (
              <li key={v.clientEventId} className="g-tone-blue rounded-2xl p-3">
                <p className="font-bold">
                  {t(typeKey(v.type))} · {time(v.deviceRecordedAt)}
                </p>
                <p>{t(failureText(v))}</p>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-label={t('gate.records.sync.history')}>
        <h2 className="mb-2 text-[1.25rem] font-bold">{t('gate.records.sync.history')}</h2>
        {history.source === 'cache' && (
          <p
            role="status"
            className="g-tone-amber mb-2 rounded-2xl p-3"
            data-testid="gate-sync-history-cached"
          >
            ⚠ {t('gate.records.log.outdated', { time: time(new Date(history.savedAt!).toISOString()) })}
          </p>
        )}
        {history.error && (
          <div role="alert" className="g-tone-red mb-2 rounded-2xl p-3">
            <p className="font-semibold">{t(codeText(history.error.code))}</p>
            {history.error.requestId && (
              <p className="text-[0.875rem]">{t('gate.error.requestId', { id: history.error.requestId })}</p>
            )}
          </div>
        )}
        {history.source === 'loading' ? (
          <p aria-busy="true" className="text-[var(--g-muted)]">
            {t('gate.records.loading')}
          </p>
        ) : history.rows.length === 0 ? (
          <p className="g-tone-muted rounded-2xl p-3" data-testid="gate-sync-history-empty">
            {history.source === 'none' && !online
              ? t('gate.records.sync.historyNone')
              : t('gate.records.sync.historyEmpty')}
          </p>
        ) : (
          <ul className="flex flex-col gap-2" data-testid="gate-sync-history">
            {history.rows.map(b => (
              <li
                key={b.id}
                data-testid="gate-sync-batch"
                className="flex flex-wrap items-center gap-3 rounded-2xl border-[length:var(--g-border-w)] border-[var(--g-line)] bg-[var(--g-surface)] p-3"
              >
                <span className="min-w-[8rem] font-semibold">{time(b.receivedAt)}</span>
                <span className="min-w-0 flex-1">
                  {t('gate.records.sync.batchLine', {
                    events: b.eventCount,
                    applied: b.appliedCount + b.duplicateCount,
                    conflicts: b.conflictCount,
                    rejected: b.rejectedCount,
                  })}
                </span>
                <span
                  className={`g-chip ${b.status === 'COMPLETED' ? 'g-tone-ok' : b.status === 'PARTIAL' ? 'g-tone-amber' : b.status === 'FAILED' ? 'g-tone-red' : 'g-tone-blue'}`}
                >
                  {t(`gate.records.batch.${b.status}` as MessageKey)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </DailyScreen>
  );
}

function AgeRow({
  label,
  age,
  old,
  t,
}: {
  label: string;
  age: number | null;
  old: boolean;
  t: (k: MessageKey, v?: Record<string, string | number>) => string;
}) {
  return (
    <li
      className={`flex flex-wrap items-center gap-2 rounded-2xl p-3 ${old ? 'g-tone-amber' : 'border-[length:var(--g-border-w)] border-[var(--g-line)] bg-[var(--g-surface)]'}`}
    >
      <span className="min-w-0 flex-1 font-semibold">{label}</span>
      <span>
        {age === null ? t('gate.records.sync.never') : t('gate.records.age.ago', { age: ageText(age, t) })}
      </span>
      {old && <span className="g-chip g-tone-amber">⚠ {t('gate.records.sync.outdated')}</span>}
    </li>
  );
}
