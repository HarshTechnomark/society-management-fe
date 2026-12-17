'use client';
/**
 * Approval Waiting (spec 27 11.2): live status of a walk-in sent for resident approval. Polls
 * `GET /gate/visitors/entries/:id` while online, shows the countdown to `approvalExpiresAt`, lets the guard call the
 * flat, resend after a time-out (online only) and record a phone decision (outbox first). Status changes open the
 * Approved (closes after 3 s), Denied and Timed out takeovers (BR-27-61).
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { useGateNavigate } from '@/lib/gate/navigation';
import { useGateEngine, useTakeover, useGateSession } from '@/lib/gate/GateProvider';
import { actorOptions } from '@/lib/gate/session/handover';
import { useCorrectedNow } from '@/lib/gate/device';
import { gateVisitorsService } from '@/services/gate/visitors.service';
import type { EntryDto, EntryStatus } from '@/types/gate';
import { useT, type MessageKey } from '@/lib/i18n';
import { useOnline } from '../home/hooks';
import { codeKey, failureOf } from './errorText';

export const POLL_MS = 4000;

type Ask = null | 'phone' | 'deny';

export function ApprovalWaitingScreen({ entryId, callFlat }: { entryId: number; callFlat?: boolean }) {
  const { t } = useT();
  const go = useGateNavigate();
  const engine = useGateEngine();
  const takeover = useTakeover();
  const online = useOnline();
  const actor = actorOptions(useGateSession());
  const now = useCorrectedNow(1000);
  const [entry, setEntry] = useState<EntryDto | null>(null);
  const [loadError, setLoadError] = useState<{ key: MessageKey; requestId?: string } | null>(null);
  const [actionError, setActionError] = useState<{ key: MessageKey; requestId?: string } | null>(null);
  const [ask, setAsk] = useState<Ask>(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const handled = useRef<EntryStatus | null>(null);

  const load = useCallback(async () => {
    try {
      const e = await gateVisitorsService.getEntry(entryId);
      setEntry(e);
      setLoadError(null);
    } catch (err) {
      const f = failureOf(err);
      if (f.code !== 'OFFLINE') setLoadError({ key: codeKey(f.code), requestId: f.requestId });
    }
  }, [entryId]);

  const status = entry?.status ?? null;
  const waiting = status === null || status === 'WAITING';
  useEffect(() => {
    if (!online || !waiting) return;
    void Promise.resolve().then(load);
    const id = setInterval(() => void load(), POLL_MS);
    return () => clearInterval(id);
  }, [online, waiting, load]);

  const goHome = useCallback(() => void go('/gate'), [go]);

  // status → takeover, once per status
  useEffect(() => {
    if (!entry || handled.current === entry.status) return;
    handled.current = entry.status;
    if (entry.status === 'APPROVED') {
      // the resident approved: the guard lets them in now (APPROVED → INSIDE within 60 minutes, BR-17-22)
      void engine
        .recordEvent('VISITOR_ENTRY_CHECK_IN', {}, { targetId: entry.id, ...actor })
        .catch(() => undefined);
      takeover.show({ kind: 'APPROVED', onClose: goHome });
    } else if (entry.status === 'INSIDE') takeover.show({ kind: 'APPROVED', onClose: goHome });
    else if (entry.status === 'DENIED')
      takeover.show({
        kind: 'DENIED',
        ...(entry.decidedByName
          ? { textKey: 'gate.visitor.wait.deniedBy' as MessageKey, values: { name: entry.decidedByName } }
          : {}),
        onClose: goHome,
      });
    else if (entry.status === 'TIMED_OUT')
      takeover.show({ kind: 'TIMED_OUT', textKey: 'gate.visitor.wait.timedOutText' });
    else if (entry.status === 'CANCELLED' || entry.status === 'EXITED' || entry.status === 'AUTO_EXITED')
      goHome();
  }, [entry, engine, takeover, goHome, actor]);

  const decide = async (kind: 'phone' | 'deny') => {
    const value = text.trim();
    if (kind === 'phone' && value.length < 2) return setActionError({ key: 'gate.visitor.err.decidedBy' });
    if (kind === 'deny' && (value.length < 3 || value.length > 200))
      return setActionError({ key: 'gate.visitor.err.denyNote' });
    setBusy(true);
    setActionError(null);
    try {
      const r = await engine.recordEvent(
        'VISITOR_ENTRY_DECISION',
        kind === 'phone'
          ? { decision: 'PHONE_APPROVED', decidedByName: value }
          : { decision: 'DENY', decisionNote: value },
        { targetId: entryId, ...actor },
      );
      if (r.status === 'REJECTED') {
        const f = failureOf(r.error);
        setActionError({ key: codeKey(f.code), requestId: f.requestId });
        if (f.code === 'VISITOR_ALREADY_DECIDED' || f.code === 'INVALID_STATE') void load();
        return;
      }
      handled.current = kind === 'phone' ? 'INSIDE' : 'DENIED';
      const saved = r.status === 'PENDING' || r.status === 'HELD';
      takeover.show({
        kind: kind === 'phone' ? 'APPROVED' : 'DENIED',
        ...(saved ? { textKey: 'gate.queue.saved' as MessageKey } : {}),
        onClose: goHome,
      });
    } catch (err) {
      const f = failureOf(err);
      setActionError({ key: codeKey(f.code), requestId: f.requestId });
    } finally {
      setBusy(false);
    }
  };

  const resend = async () => {
    setBusy(true);
    setActionError(null);
    try {
      const e = await gateVisitorsService.resend(entryId);
      handled.current = e.status;
      setEntry(e);
    } catch (err) {
      const f = failureOf(err);
      setActionError({ key: codeKey(f.code), requestId: f.requestId });
    } finally {
      setBusy(false);
    }
  };

  const cancel = async () => {
    setBusy(true);
    try {
      const r = await engine.recordEvent(
        'VISITOR_ENTRY_CANCEL',
        { reason: t('gate.visitor.wait.leftReason') },
        { targetId: entryId, ...actor },
      );
      if (r.status === 'REJECTED') {
        const f = failureOf(r.error);
        return setActionError({ key: codeKey(f.code), requestId: f.requestId });
      }
      goHome();
    } catch (err) {
      const f = failureOf(err);
      setActionError({ key: codeKey(f.code), requestId: f.requestId });
    } finally {
      setBusy(false);
    }
  };

  const left = entry?.approvalExpiresAt ? Math.max(0, Date.parse(entry.approvalExpiresAt) - now) : null;
  const mmss =
    left === null
      ? null
      : `${Math.floor(left / 60_000)}:${String(Math.floor((left % 60_000) / 1000)).padStart(2, '0')}`;
  const noApprovers = callFlat || entry?.approverCount === 0;
  const open = status === null || status === 'WAITING' || status === 'TIMED_OUT';

  return (
    <main className="mx-auto flex max-w-3xl flex-col gap-5 p-4 md:p-6" data-testid="gate-approval-waiting">
      <div className="flex items-center gap-3">
        <button type="button" className="g-btn" onClick={goHome}>
          ← {t('gate.visitor.home')}
        </button>
        <h1 className="text-[1.75rem] font-bold">{t('gate.visitor.wait.title')}</h1>
      </div>

      {!entry && !loadError && <p>{t('gate.visitor.wait.loading')}</p>}
      {loadError && (
        <div role="alert" className="g-tone-red rounded-2xl p-4">
          <p>{t(loadError.key)}</p>
          {loadError.requestId && (
            <p className="text-[0.875rem]">{t('gate.error.requestId', { id: loadError.requestId })}</p>
          )}
        </div>
      )}

      {entry && (
        <section className="rounded-3xl border-[length:var(--g-border-w)] border-[var(--g-line)] bg-[var(--g-surface)] p-6">
          <p className="text-[1.75rem] font-bold">{entry.visitor.name}</p>
          <p className="text-[1.25rem]">
            {entry.unitLabel ?? t('gate.visitor.dest.office')}
            {entry.visitor.mobileMasked && ` · ${entry.visitor.mobileMasked}`}
          </p>
          <p className="mt-4 text-[1.5rem] font-semibold" aria-live="polite" data-testid="gate-wait-status">
            {t(`gate.visitor.status.${entry.status}` as MessageKey)}
          </p>
          {status === 'WAITING' && mmss !== null && (
            <p className="text-[2.5rem] font-bold tabular-nums" data-testid="gate-wait-countdown">
              ◷ {mmss}
            </p>
          )}
          {status === 'WAITING' && (
            <p className="text-[var(--g-muted)]">
              {t('gate.visitor.wait.sentTo', { count: entry.approverCount })}
            </p>
          )}
        </section>
      )}

      {!online && open && (
        <p
          role="status"
          className="g-tone-amber rounded-2xl p-4 text-[1.25rem] font-bold"
          data-testid="gate-wait-offline"
        >
          ☎ {t('gate.visitor.noInternetCallFlat')}
        </p>
      )}
      {noApprovers && open && (
        <p
          role="status"
          className="g-tone-amber rounded-2xl p-4 text-[1.25rem]"
          data-testid="gate-wait-call-flat"
        >
          ☎ {t('gate.visitor.wait.noApprovers')}
        </p>
      )}

      {actionError && (
        <div role="alert" className="g-tone-red rounded-2xl p-4" data-testid="gate-wait-error">
          <p className="font-semibold">{t(actionError.key)}</p>
          {actionError.requestId && (
            <p className="text-[0.875rem]">{t('gate.error.requestId', { id: actionError.requestId })}</p>
          )}
        </div>
      )}

      {open && (
        <>
          <p className="text-[1.125rem]">{t('gate.visitor.wait.callHint')}</p>
          {ask && (
            <label className="flex flex-col gap-2">
              <span className="text-[1.125rem] font-semibold">
                {t(ask === 'phone' ? 'gate.visitor.decidedBy' : 'gate.visitor.wait.denyNote')}
              </span>
              <input
                value={text}
                autoFocus
                maxLength={200}
                onChange={e => setText(e.target.value)}
                className="g-btn max-w-md justify-start text-left text-[1.25rem] font-normal"
              />
            </label>
          )}
          <div className="flex flex-wrap gap-[var(--g-gap)]">
            <button
              type="button"
              className="g-btn g-btn-primary min-w-[14rem]"
              disabled={busy}
              onClick={() => (ask === 'phone' ? void decide('phone') : (setAsk('phone'), setText('')))}
            >
              ☎ {t('gate.visitor.mode.phone')}
            </button>
            <button
              type="button"
              className="g-btn g-btn-primary min-w-[14rem]"
              disabled={busy}
              onClick={() => (ask === 'deny' ? void decide('deny') : (setAsk('deny'), setText('')))}
            >
              ✕ {t('gate.visitor.wait.deny')}
            </button>
            {status === 'TIMED_OUT' && online && (
              <button
                type="button"
                className="g-btn min-w-[10rem]"
                disabled={busy}
                onClick={() => void resend()}
              >
                ↻ {t('gate.visitor.wait.resend')}
              </button>
            )}
            <button
              type="button"
              className="g-btn min-w-[10rem]"
              disabled={busy}
              onClick={() => void cancel()}
            >
              {t('gate.visitor.wait.left')}
            </button>
          </div>
        </>
      )}
    </main>
  );
}
