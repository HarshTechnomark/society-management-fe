'use client';
/**
 * Gate Logbook (spec 27 F21, 11.2; gate-console README 11.2): the last 7 days of this gate, newest first.
 *
 * - Server part: `GET /gate/visitors/entries` with all eight statuses, 20 a page ("Load more"), mobiles masked by the
 *   server. Each page is stored sealed in the `logbook` store (`entry:<id>`).
 * - Local part: this tablet's own events (deliveries, staff, keys, patrol, SOS, shift end, ...) from the outbox and
 *   their 7-day copies in the `logbook` store, with their sync state.
 * - Filters: type, status (entry states, "waiting to send", "failed"), day; search by name, flat or last digits.
 * - Offline: the local part plus the stored server pages, with a "may be outdated" note.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { PERMISSIONS } from '@/constants/permissions';
import { useEngineState, useGateEngine } from '@/lib/gate/GateProvider';
import {
  ALL_ENTRY_STATUSES,
  applyFilter,
  dayRange,
  EMPTY_FILTER,
  lastDays,
  localEntryOf,
  LOG_KINDS,
  mergeLogbook,
  newestLocal,
  wantsServer,
  type LocalLogEntry,
  type LogFilter,
  type LogStatusFilter,
} from '@/lib/gate/records/logbook';
import { keepLocalCopies, keepServerRows, readStoredLogbook } from '@/lib/gate/records/store';
import { useT } from '@/lib/i18n';
import { gateVisitorsService } from '@/services/gate/visitors.service';
import type { EntryDto } from '@/types/gate';
import { failureOf } from '../visitors/errorText';
import { useUnits } from '../visitors/useUnits';
import { DailyScreen, useClock } from '../daily/DailyScreen';
import { useDeviceFacts, useOnline } from '../home/hooks';
import { codeText, KIND_ICON, kindKey, statusKey, statusLook, typeKey } from './text';

const PAGE = 20;
const STATUS_OPTIONS: LogStatusFilter[] = ['ALL', ...ALL_ENTRY_STATUSES, 'WAITING_TO_SEND', 'FAILED'];

interface ServerPart {
  /** The request this answer belongs to (filter + online); another key = still loading. */
  key: string;
  rows: EntryDto[];
  page: number;
  totalPages: number;
  source: 'server' | 'cache';
  savedAt: number | null;
  error: { code: string; requestId?: string } | null;
}

export function LogbookScreen() {
  const { t } = useT();
  const engine = useGateEngine();
  const state = useEngineState();
  const online = useOnline();
  const device = useDeviceFacts();
  const tz = device?.timezone ?? 'Asia/Kolkata';
  const time = useClock(true);
  const { units } = useUnits();
  const [filter, setFilter] = useState<LogFilter>(EMPTY_FILTER);
  const [search, setSearch] = useState('');
  const [local, setLocal] = useState<LocalLogEntry[]>([]);
  const [got, setServer] = useState<ServerPart | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [days] = useState(() => lastDays(Date.now(), tz));
  const unitLabel = useCallback((id: number) => units.find(u => u.id === id)?.label ?? null, [units]);

  // search waits for typing to stop
  useEffect(() => {
    const id = setTimeout(() => setFilter(f => (f.q === search ? f : { ...f, q: search })), 300);
    return () => clearTimeout(id);
  }, [search]);

  // local part: outbox + stored copies; re-read when the queue moves
  const tick = `${state.counts.queued}:${state.counts.failed}:${state.counts.conflict}:${state.lastSyncAt ?? ''}`;
  useEffect(() => {
    let live = true;
    void (async () => {
      const views = await engine.listOutbox().catch(() => []);
      await keepLocalCopies(engine, views);
      const s = await readStoredLogbook(engine);
      if (live) setLocal(newestLocal(s.local, views.map(localEntryOf)));
    })();
    return () => {
      live = false;
    };
  }, [engine, tick]);

  const query = useCallback(
    (page: number) => ({
      status:
        filter.status !== 'ALL' && filter.status in STATUS_SET
          ? [filter.status as EntryDto['status']]
          : ALL_ENTRY_STATUSES,
      page,
      limit: PAGE,
      ...(filter.day !== 'ALL' ? dayRange(filter.day, tz) : {}),
      ...(filter.q.trim().length >= 2 ? { q: filter.q.trim().slice(0, 50) } : {}),
    }),
    [filter, tz],
  );

  const reqKey = `${JSON.stringify(filter)}:${online}`;
  const skip = !wantsServer(filter);
  const server: ServerPart | null = skip ? null : got && got.key === reqKey ? got : null;
  const loading = !skip && server === null;

  // server part: first page on every filter change while online; the stored pages offline or on failure
  useEffect(() => {
    if (skip) return;
    let live = true;
    const fromStore = async (error: ServerPart['error'] = null) => {
      const s = await readStoredLogbook(engine);
      if (live)
        setServer({
          key: reqKey,
          rows: s.server,
          page: 1,
          totalPages: 1,
          source: 'cache',
          savedAt: s.serverSavedAt,
          error,
        });
    };
    void (async () => {
      if (!online) return fromStore();
      try {
        const r = await gateVisitorsService.listEntries(query(1));
        if (!live) return;
        setServer({
          key: reqKey,
          rows: r.data,
          page: 1,
          totalPages: r.pagination?.totalPages ?? 1,
          source: 'server',
          savedAt: Date.now(),
          error: null,
        });
        void keepServerRows(engine, r.data);
      } catch (e) {
        const f = failureOf(e);
        await fromStore(f.code === 'OFFLINE' ? null : { code: f.code, requestId: f.requestId });
      }
    })();
    return () => {
      live = false;
    };
  }, [engine, online, skip, reqKey, query]);

  const loadMore = async () => {
    if (!server) return;
    setLoadingMore(true);
    try {
      const next = server.page + 1;
      const r = await gateVisitorsService.listEntries(query(next));
      setServer(
        s =>
          s && {
            ...s,
            rows: [...s.rows, ...r.data],
            page: next,
            totalPages: r.pagination?.totalPages ?? s.totalPages,
          },
      );
      void keepServerRows(engine, r.data);
    } catch (e) {
      const f = failureOf(e);
      setServer(s => s && { ...s, error: { code: f.code, requestId: f.requestId } });
    } finally {
      setLoadingMore(false);
    }
  };

  const items = useMemo(
    () =>
      applyFilter(mergeLogbook(server?.rows ?? [], local, unitLabel), filter, tz, {
        // rows fetched with this q were searched by the server (full mobile); stored rows are searched here
        serverSearched: server?.source === 'server',
      }),
    [server, local, unitLabel, filter, tz],
  );

  const dayLabel = (d: string, i: number) =>
    i === 0
      ? t('gate.records.log.today')
      : i === 1
        ? t('gate.records.log.yesterday')
        : new Intl.DateTimeFormat('en-IN', {
            day: 'numeric',
            month: 'short',
            weekday: 'short',
            timeZone: 'UTC',
            numberingSystem: 'latn',
          }).format(new Date(`${d}T00:00:00Z`));

  return (
    <DailyScreen
      titleKey="gate.records.log.title"
      perm={PERMISSIONS.gate.visitors.view}
      testId="gate-logbook"
    >
      <section aria-label={t('gate.records.log.filters')} className="flex min-w-0 flex-col gap-3">
        <div className="flex min-w-0 flex-col gap-1">
          <label htmlFor="gate-log-q" className="text-[1.125rem] font-semibold">
            {t('gate.records.log.search')}
          </label>
          <input
            id="gate-log-q"
            type="search"
            value={search}
            maxLength={50}
            placeholder={t('gate.records.log.searchHint')}
            onChange={e => setSearch(e.target.value)}
            className="g-btn w-full min-w-0 justify-start text-left font-normal"
          />
        </div>
        <div className="grid min-w-0 gap-3 sm:grid-cols-3">
          <Select
            id="gate-log-kind"
            label={t('gate.records.log.type')}
            value={filter.kind}
            onChange={v => setFilter(f => ({ ...f, kind: v as LogFilter['kind'] }))}
            options={[
              { value: 'ALL', label: t('gate.records.log.all') },
              ...LOG_KINDS.map(k => ({ value: k, label: t(kindKey(k)) })),
            ]}
          />
          <Select
            id="gate-log-status"
            label={t('gate.records.log.status')}
            value={filter.status}
            onChange={v => setFilter(f => ({ ...f, status: v as LogStatusFilter }))}
            options={STATUS_OPTIONS.map(s => ({
              value: s,
              label: s === 'ALL' ? t('gate.records.log.all') : t(statusKey(s)),
            }))}
          />
          <Select
            id="gate-log-day"
            label={t('gate.records.log.day')}
            value={filter.day}
            onChange={v => setFilter(f => ({ ...f, day: v }))}
            options={[
              { value: 'ALL', label: t('gate.records.log.allDays') },
              ...days.map((d, i) => ({ value: d, label: dayLabel(d, i) })),
            ]}
          />
        </div>
      </section>

      {server?.source === 'cache' && (
        <p role="status" className="g-tone-amber rounded-2xl p-3" data-testid="gate-log-outdated">
          ⚠{' '}
          {server.savedAt
            ? t('gate.records.log.outdated', { time: time(new Date(server.savedAt).toISOString()) })
            : t('gate.records.log.outdatedNone')}
        </p>
      )}
      {server?.error && (
        <div role="alert" className="g-tone-red rounded-2xl p-3" data-testid="gate-log-error">
          <p className="font-semibold">{t(codeText(server.error.code))}</p>
          {server.error.requestId && (
            <p className="text-[0.875rem]">{t('gate.error.requestId', { id: server.error.requestId })}</p>
          )}
        </div>
      )}

      {loading && items.length === 0 ? (
        <p aria-busy="true" className="text-[var(--g-muted)]" data-testid="gate-log-loading">
          {t('gate.records.loading')}
        </p>
      ) : items.length === 0 ? (
        <p role="status" className="g-tone-muted rounded-2xl p-4" data-testid="gate-log-empty">
          {t('gate.records.log.empty')}
        </p>
      ) : (
        <ul aria-label={t('gate.records.log.title')} className="flex min-w-0 flex-col gap-2">
          {items.map(it => {
            const look = statusLook(it.status);
            return (
              <li
                key={it.id}
                data-testid="gate-log-row"
                data-source={it.source}
                className="flex min-w-0 flex-wrap items-center gap-3 rounded-2xl border-[length:var(--g-border-w)] border-[var(--g-line)] bg-[var(--g-surface)] p-3"
              >
                <span aria-hidden="true" className="text-[1.75rem] leading-none">
                  {KIND_ICON[it.kind]}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="font-bold break-words">
                    {it.name ?? t(typeKey(it.type))}
                    {it.unitLabel && <span className="font-semibold"> · {it.unitLabel}</span>}
                  </p>
                  <p className="text-[0.95rem] break-words text-[var(--g-muted)]">
                    {[time(it.at), t(typeKey(it.type)), it.mobileMasked, it.detail]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                  {it.source === 'local' && it.resultCode && (
                    <p className="text-[0.95rem]">{t(codeText(it.resultCode))}</p>
                  )}
                </div>
                <span className={`g-chip ${look.tone}`}>
                  <span aria-hidden="true">{look.icon}</span>
                  {t(statusKey(it.status))}
                </span>
                {it.source === 'local' && (
                  <span className="g-chip g-tone-muted">{t('gate.records.log.thisTablet')}</span>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {server?.source === 'server' && server.page < server.totalPages && (
        <button
          type="button"
          className="g-btn self-center"
          disabled={loadingMore || !online}
          onClick={() => void loadMore()}
          data-testid="gate-log-more"
        >
          {loadingMore ? t('gate.records.loading') : t('gate.records.log.more')}
        </button>
      )}
    </DailyScreen>
  );
}

const STATUS_SET: Record<string, true> = Object.fromEntries(ALL_ENTRY_STATUSES.map(s => [s, true]));

function Select({
  id,
  label,
  value,
  onChange,
  options,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: { value: string; label: string }[];
}) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <label htmlFor={id} className="text-[1.125rem] font-semibold">
        {label}
      </label>
      <select
        id={id}
        value={value}
        onChange={e => onChange(e.target.value)}
        className="g-btn w-full min-w-0 justify-start"
      >
        {options.map(o => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </div>
  );
}
