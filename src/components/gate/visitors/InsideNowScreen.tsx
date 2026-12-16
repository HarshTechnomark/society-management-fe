'use client';
/**
 * Inside Now (spec 27 11.2): visitors inside the society. Online it reads `GET /gate/visitors/entries?status=INSIDE`;
 * offline the cached list (locked unless the cache is FRESH, BR-27-14). Entries recorded on this tablet and not sent
 * yet are added. Exit and bulk exit record `VISITOR_ENTRY_EXIT` through the engine (outbox first).
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useEngineState, useGateEngine, useGateSession } from '@/lib/gate/GateProvider';
import { actorOptions } from '@/lib/gate/session/handover';
import type { InsideNowItem, OutboxView } from '@/lib/gate/engine.types';
import { gateVisitorsService } from '@/services/gate/visitors.service';
import { PERMISSIONS } from '@/constants/permissions';
import { useT, type MessageKey } from '@/lib/i18n';
import { useCacheFresh, useDeviceFacts, useGatePermission, useOnline } from '../home/hooks';
import { codeKey, failureOf } from './errorText';
import { mergeInside, type InsideRow } from './insideNow';

/** Exits recorded in this browser session (until the next list read shows them gone). */
const exitedHere = new Set<string>();
export const resetInsideSession = () => exitedHere.clear();

type Source = 'server' | 'cache' | 'locked';

export function InsideNowScreen() {
  const { t } = useT();
  const router = useRouter();
  const engine = useGateEngine();
  const state = useEngineState();
  const online = useOnline();
  const fresh = useCacheFresh();
  const device = useDeviceFacts();
  const actor = actorOptions(useGateSession());
  const canExit = useGatePermission(PERMISSIONS.gate.visitors.edit);
  const [rows, setRows] = useState<InsideRow[] | null>(null);
  const [source, setSource] = useState<Source>('server');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [confirmBulk, setConfirmBulk] = useState(false);
  const [q, setQ] = useState('');
  const [notice, setNotice] = useState<MessageKey | null>(null);
  const [error, setError] = useState<{ key: MessageKey; requestId?: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const lastBootstrapAt = state.cache.lastBootstrapAt;

  const load = useCallback(async () => {
    const cache = engine.getCache();
    const [outbox, units, passes] = await Promise.all([
      engine.listOutbox().catch((): OutboxView[] => []),
      cache.units().catch(() => []),
      cache.passes().catch(() => []),
    ]);
    let server: (InsideNowItem & { mobileMasked?: string | null })[] = [];
    let src: Source = 'locked';
    let since: number | null = lastBootstrapAt;
    if (online) {
      try {
        const startedAt = Date.now();
        const res = await gateVisitorsService.listEntries({
          status: ['INSIDE'],
          limit: 100,
          sortBy: 'checkedInAt',
          sortOrder: 'desc',
        });
        server = res.data.map(e => ({
          entryId: e.id,
          clientEventId: null,
          visitorName: e.visitor.name,
          unitLabel: e.unitLabel,
          checkedInAt: e.checkedInAt,
          mobileMasked: e.visitor.mobileMasked,
        }));
        src = 'server';
        since = startedAt;
        // the server list is the truth: forget local exits it no longer shows
        const ids = new Set(server.map(s => `e:${s.entryId}`));
        for (const k of [...exitedHere]) if (k.startsWith('e:') && !ids.has(k)) exitedHere.delete(k);
      } catch {
        src = fresh ? 'cache' : 'locked';
      }
    } else src = fresh ? 'cache' : 'locked';
    if (src === 'cache') server = await cache.insideNow().catch(() => []);
    setSource(src);
    setRows(
      mergeInside({
        server,
        outbox,
        unitLabels: new Map(units.map(u => [u.id, u.label])),
        passes,
        since,
        exited: exitedHere,
      }),
    );
  }, [engine, online, fresh, lastBootstrapAt]);

  useEffect(() => {
    void Promise.resolve().then(load);
    const off = engine.on('itemSettled', () => void load());
    const id = online ? setInterval(() => void load(), 30_000) : undefined;
    return () => {
      off();
      if (id) clearInterval(id);
    };
  }, [engine, load, online]);

  const shown = useMemo(() => {
    const want = q.trim().toLowerCase();
    if (!rows) return [];
    if (!want) return rows;
    return rows.filter(
      r =>
        (r.visitorName ?? '').toLowerCase().includes(want) ||
        (r.unitLabel ?? '').toLowerCase().includes(want),
    );
  }, [rows, q]);

  const exitRows = async (list: InsideRow[]) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    let queued = false;
    try {
      for (const r of list) {
        const target =
          r.entryId !== null ? { targetId: r.entryId } : { targetClientEventId: r.clientEventId! };
        const res = await engine.recordEvent('VISITOR_ENTRY_EXIT', {}, { ...target, ...actor });
        if (res.status === 'REJECTED' && res.error?.code !== 'EXIT_DUPLICATE') {
          const f = failureOf(res.error);
          setError({ key: codeKey(f.code), requestId: f.requestId });
          continue;
        }
        if (res.status === 'PENDING' || res.status === 'HELD') queued = true;
        exitedHere.add(r.key);
      }
      setNotice(queued ? 'gate.queue.saved' : 'gate.inside.exited');
    } catch (e) {
      const f = failureOf(e);
      setError({ key: codeKey(f.code), requestId: f.requestId });
    } finally {
      setSelected(new Set());
      setConfirmBulk(false);
      setBusy(false);
      await load();
    }
  };

  const toggle = (key: string) =>
    setSelected(s => {
      const n = new Set(s);
      if (n.has(key)) n.delete(key);
      else n.add(key);
      return n;
    });

  const time = (iso: string | null) =>
    iso
      ? new Intl.DateTimeFormat('en-IN', {
          hour: '2-digit',
          minute: '2-digit',
          hour12: false,
          numberingSystem: 'latn',
          timeZone: device?.timezone ?? 'Asia/Kolkata',
        }).format(new Date(iso))
      : '–';

  const chosen = shown.filter(r => selected.has(r.key));

  return (
    <main
      className="mx-auto flex max-w-5xl flex-col gap-4 p-4 pb-32 md:p-6 md:pb-32"
      data-testid="gate-inside-now"
    >
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className="g-btn" onClick={() => router.push('/gate')}>
          ← {t('gate.visitor.home')}
        </button>
        <h1 className="text-[1.75rem] font-bold">{t('gate.inside.title')}</h1>
        {rows && (
          <span className="g-chip" data-testid="gate-inside-count">
            {t('gate.inside.count', { count: rows.length })}
          </span>
        )}
      </div>

      {source === 'locked' && (
        <p role="status" className="g-tone-amber rounded-2xl p-4" data-testid="gate-inside-locked">
          ⚠ {t('gate.inside.locked')}
        </p>
      )}
      {source === 'cache' && (
        <p role="status" className="g-chip g-tone-blue self-start whitespace-normal">
          ⓘ {t('gate.inside.fromCache')}
        </p>
      )}
      {notice && (
        <p role="status" className="g-tone-ok rounded-2xl p-3 font-semibold" data-testid="gate-inside-notice">
          ✓ {t(notice)}
        </p>
      )}
      {error && (
        <div role="alert" className="g-tone-red rounded-2xl p-3">
          <p className="font-semibold">{t(error.key)}</p>
          {error.requestId && (
            <p className="text-[0.875rem]">{t('gate.error.requestId', { id: error.requestId })}</p>
          )}
        </div>
      )}

      <input
        type="search"
        value={q}
        onChange={e => setQ(e.target.value)}
        placeholder={t('gate.inside.search')}
        aria-label={t('gate.inside.search')}
        className="g-btn max-w-md justify-start text-left font-normal"
      />

      {rows === null ? (
        <p>{t('gate.inside.loading')}</p>
      ) : shown.length === 0 ? (
        <p data-testid="gate-inside-empty">{t('gate.inside.empty')}</p>
      ) : (
        <ul className="flex flex-col gap-[var(--g-gap)]" aria-label={t('gate.inside.title')}>
          {shown.map(r => (
            <li
              key={r.key}
              data-testid="gate-inside-row"
              className="flex flex-wrap items-center gap-3 rounded-2xl border-[length:var(--g-border-w)] border-[var(--g-line)] bg-[var(--g-surface)] p-3"
            >
              {canExit && (
                <input
                  type="checkbox"
                  className="h-8 w-8"
                  checked={selected.has(r.key)}
                  onChange={() => toggle(r.key)}
                  aria-label={t('gate.inside.select', {
                    name: r.visitorName ?? t('gate.inside.passVisitor'),
                  })}
                />
              )}
              <div className="min-w-[10rem] flex-1">
                <p className="text-[1.25rem] font-semibold">
                  {r.visitorName ?? t('gate.inside.passVisitor')}
                </p>
                <p className="text-[var(--g-muted)]">
                  {r.unitLabel ?? t('gate.visitor.dest.office')} ·{' '}
                  {t('gate.inside.since', { time: time(r.checkedInAt) })}
                  {r.mobileMasked && ` · ${r.mobileMasked}`}
                </p>
              </div>
              {r.local && <span className="g-chip g-tone-amber">◷ {t('gate.inside.notSent')}</span>}
              {canExit && (
                <button
                  type="button"
                  className="g-btn min-w-[7rem]"
                  disabled={busy}
                  onClick={() => void exitRows([r])}
                  aria-label={t('gate.inside.exitOne', {
                    name: r.visitorName ?? t('gate.inside.passVisitor'),
                  })}
                >
                  ⇥ {t('gate.inside.exit')}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      {canExit && chosen.length > 0 && (
        <div className="fixed right-0 bottom-0 left-0 z-40 flex flex-wrap items-center justify-center gap-[var(--g-gap)] border-t-[length:var(--g-border-w)] border-[var(--g-line)] bg-[var(--g-bg)] p-3">
          {confirmBulk ? (
            <>
              <span className="text-[1.25rem] font-semibold">
                {t('gate.inside.bulkConfirm', { count: chosen.length })}
              </span>
              <button
                type="button"
                className="g-btn g-btn-primary min-w-[10rem]"
                disabled={busy}
                onClick={() => void exitRows(chosen)}
              >
                {t('gate.inside.yes')}
              </button>
              <button type="button" className="g-btn min-w-[8rem]" onClick={() => setConfirmBulk(false)}>
                {t('gate.visitor.cancel')}
              </button>
            </>
          ) : (
            <button
              type="button"
              className="g-btn g-btn-primary min-w-[16rem]"
              onClick={() => setConfirmBulk(true)}
            >
              ⇥ {t('gate.inside.exitSelected', { count: chosen.length })}
            </button>
          )}
        </div>
      )}
    </main>
  );
}
