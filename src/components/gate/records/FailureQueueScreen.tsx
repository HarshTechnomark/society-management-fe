'use client';
/**
 * Failure Queue (spec 27 F25, BR-27-30, BR-27-31, 5.9, 6.1): this tablet's REJECTED and EXPIRED items, then the
 * CONFLICT ones ("already done", for information). Local only, no server route.
 *
 * Every item: what it was, when, and the reason in plain words in the guard's language (`gate.code.*`), never server
 * text; the `requestId` in small print. Actions follow `failureActions` (lib/gate/records/failures.ts): View, Retry
 * (only "ask your supervisor" codes), Edit and resend (the original screen prefilled where it has one, else an
 * inline form; a new event with a new id and the original time, the old one DISCARDED with the link),
 * Discard with a reason chip, Report incident (`IncidentOfferButton`), and for expired items the paper register
 * (printable list and Share as text).
 */
import { useCallback, useEffect, useState } from 'react';
import { PERMISSIONS } from '@/constants/permissions';
import { useEngineState, useGateEngine, useGateSession } from '@/lib/gate/GateProvider';
import type { DiscardReason, OutboxView } from '@/lib/gate/engine.types';
import {
  DISCARD_REASONS,
  editedPayload,
  editPlanOf,
  failureActions,
  failureTone,
  paperLine,
  resendHref,
  viewFields,
  type EditTextField,
} from '@/lib/gate/records/failures';
import { useResubmit } from '@/lib/gate/resubmit';
import { actorOptions } from '@/lib/gate/session/handover';
import { useT, type MessageKey } from '@/lib/i18n';
import type { OutboxItemType, OutboxPayload } from '@/types/gate';
import { IncidentOfferButton } from '../safety/IncidentOfferButton';
import { DailyScreen, useClock } from '../daily/DailyScreen';
import { GateLink } from '../shell/GateLink';
import { useUnits } from '../visitors/useUnits';
import { failureOf } from '../visitors/errorText';
import { codeText, failureText, statusKey, statusLook, typeKey } from './text';

const TONE = { red: 'g-tone-red', amber: 'g-tone-amber', blue: 'g-tone-blue' };

/** Items of the failure queue, oldest first; reloaded when the queue counts move. */
export function useFailureItems(): { items: OutboxView[] | null; reload: () => void } {
  const engine = useGateEngine();
  const state = useEngineState();
  const [items, setItems] = useState<OutboxView[] | null>(null);
  const [n, setN] = useState(0);
  const tick = `${state.counts.rejected}:${state.counts.expired}:${state.counts.conflict}:${state.counts.queued}`;
  useEffect(() => {
    let live = true;
    void engine
      .listOutbox({ status: ['REJECTED', 'EXPIRED', 'CONFLICT'] })
      .catch(() => [])
      .then(list => {
        if (live) setItems(list);
      });
    return () => {
      live = false;
    };
  }, [engine, tick, n]);
  return { items, reload: useCallback(() => setN(x => x + 1), []) };
}

export function FailureQueueScreen() {
  const { t } = useT();
  const { items, reload } = useFailureItems();
  const time = useClock(true);
  const { units } = useUnits();
  const flatOf = (v: OutboxView) => {
    const p = v.payload ?? {};
    const ids = Array.isArray(p.unitIds)
      ? (p.unitIds as number[])
      : typeof p.unitId === 'number'
        ? [p.unitId]
        : [];
    return (
      ids
        .map(id => units.find(u => u.id === id)?.label)
        .filter(Boolean)
        .join(', ') || null
    );
  };
  const failed = (items ?? []).filter(i => i.status !== 'CONFLICT');
  const conflicts = (items ?? []).filter(i => i.status === 'CONFLICT');
  const expired = failed.filter(i => i.status === 'EXPIRED');

  return (
    <DailyScreen
      titleKey="gate.records.fail.title"
      perm={PERMISSIONS.gate.visitors.view}
      testId="gate-failures"
    >
      {items === null ? (
        <p aria-busy="true" className="text-[var(--g-muted)]">
          {t('gate.records.loading')}
        </p>
      ) : items.length === 0 ? (
        <p role="status" className="g-tone-ok rounded-2xl p-4 font-semibold" data-testid="gate-fail-empty">
          ✓ {t('gate.records.fail.empty')}
        </p>
      ) : null}
      {failed.length > 0 && (
        <section aria-label={t('gate.records.fail.failedList')} className="flex flex-col gap-3">
          <h2 className="text-[1.25rem] font-bold">{t('gate.records.fail.failedList')}</h2>
          <ul className="flex flex-col gap-3">
            {failed.map(v => (
              <FailureCard key={v.clientEventId} view={v} flat={flatOf(v)} time={time} onDone={reload} />
            ))}
          </ul>
        </section>
      )}
      {expired.length > 0 && <PaperRegister items={expired} flatOf={flatOf} time={time} />}
      {conflicts.length > 0 && (
        <section aria-label={t('gate.records.fail.conflicts')} className="flex flex-col gap-3">
          <h2 className="text-[1.25rem] font-bold">{t('gate.records.fail.conflicts')}</h2>
          <p className="text-[var(--g-muted)]">{t('gate.records.fail.conflictsHint')}</p>
          <ul className="flex flex-col gap-3">
            {conflicts.map(v => (
              <FailureCard key={v.clientEventId} view={v} flat={flatOf(v)} time={time} onDone={reload} />
            ))}
          </ul>
        </section>
      )}
    </DailyScreen>
  );
}

type Panel = 'none' | 'view' | 'retry' | 'edit' | 'discard';

export function FailureCard({
  view,
  flat,
  time,
  onDone,
}: {
  view: OutboxView;
  flat: string | null;
  time: (iso: string) => string;
  onDone: () => void;
}) {
  const { t } = useT();
  const engine = useGateEngine();
  const acts = failureActions(view);
  const [panel, setPanel] = useState<Panel>('none');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ key: MessageKey; tone: string; requestId?: string } | null>(null);
  const look = statusLook(view.status);
  const who = (() => {
    const f = Object.fromEntries(viewFields(view.payload));
    return f.name ?? f.collectedByName ?? f.issuedToName ?? f.recipientName ?? f.title ?? null;
  })();
  const requestId = view.errorDetail?.requestId ?? view.requestId;
  const toggle = (p: Panel) => setPanel(cur => (cur === p ? 'none' : p));

  const retry = async () => {
    setBusy(true);
    try {
      await engine.retry(view.clientEventId);
      setMsg({ key: 'gate.records.fail.retried', tone: 'g-tone-ok' });
      onDone();
    } finally {
      setBusy(false);
    }
  };
  const discard = async (reason: DiscardReason) => {
    setBusy(true);
    try {
      await engine.discard(view.clientEventId, reason);
      onDone();
    } finally {
      setBusy(false);
    }
  };

  return (
    <li
      data-testid="gate-fail-item"
      data-status={view.status}
      className={`flex min-w-0 flex-col gap-2 rounded-2xl border-[length:var(--g-border-w)] border-[var(--g-line)] bg-[var(--g-surface)] p-3`}
    >
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <p className="min-w-0 flex-1 font-bold break-words">
          {t(typeKey(view.type))}
          {who && <span className="font-semibold"> · {who}</span>}
          {flat && <span className="font-semibold"> · {flat}</span>}
        </p>
        <span className={`g-chip ${look.tone}`}>
          <span aria-hidden="true">{look.icon}</span>
          {t(statusKey(view.status))}
        </span>
      </div>
      <p className="text-[0.95rem] text-[var(--g-muted)]">{time(view.deviceRecordedAt)}</p>
      <p className={`rounded-xl p-2 font-semibold ${TONE[failureTone(view)]}`} data-testid="gate-fail-text">
        {t(failureText(view))}
      </p>
      {requestId && (
        <p className="text-[0.8rem] text-[var(--g-muted)]">{t('gate.error.requestId', { id: requestId })}</p>
      )}
      {msg && (
        <p role="status" className={`rounded-xl p-2 ${msg.tone}`}>
          {t(msg.key)}
          {msg.requestId && ` ${t('gate.error.requestId', { id: msg.requestId })}`}
        </p>
      )}
      <div className="flex flex-wrap gap-[var(--g-gap)]">
        <button
          type="button"
          className="g-btn"
          aria-expanded={panel === 'view'}
          onClick={() => toggle('view')}
        >
          {t('gate.records.fail.view')}
        </button>
        {acts.retry && (
          <button
            type="button"
            className="g-btn"
            aria-expanded={panel === 'retry'}
            onClick={() => toggle('retry')}
          >
            ↻ {t('gate.records.fail.retry')}
          </button>
        )}
        {acts.edit && resendHref(view) ? (
          // BR-27-31: the original screen opens prefilled (New visitor, Parcels, Building issue)
          <GateLink href={resendHref(view)!} className="g-btn" data-testid="gate-fail-edit-open">
            ✎ {t('gate.records.fail.edit')}
          </GateLink>
        ) : acts.edit ? (
          <button
            type="button"
            className="g-btn"
            aria-expanded={panel === 'edit'}
            onClick={() => toggle('edit')}
          >
            ✎ {t('gate.records.fail.edit')}
          </button>
        ) : null}
        {acts.discard && (
          <button
            type="button"
            className="g-btn"
            aria-expanded={panel === 'discard'}
            onClick={() => toggle('discard')}
          >
            🗑 {t('gate.records.fail.discard')}
          </button>
        )}
        {acts.incident && <IncidentOfferButton view={view} unitLabel={flat} />}
      </div>

      {panel === 'view' && (
        <dl className="grid grid-cols-[minmax(0,auto)_minmax(0,1fr)] gap-x-3 gap-y-1 rounded-xl bg-[var(--g-surface-2)] p-3">
          {viewFields(view.payload).map(([k, v]) => (
            <div key={k} className="contents">
              <dt className="font-semibold">{k}</dt>
              <dd className="break-words">{v}</dd>
            </div>
          ))}
        </dl>
      )}
      {panel === 'retry' && (
        <div className="g-tone-amber flex flex-col gap-2 rounded-xl p-3">
          <p className="font-semibold">{t('gate.records.fail.retryAsk')}</p>
          <button type="button" className="g-btn g-btn-primary" disabled={busy} onClick={() => void retry()}>
            {t('gate.records.fail.retryNow')}
          </button>
        </div>
      )}
      {panel === 'discard' && (
        <fieldset className="flex flex-col gap-2 rounded-xl bg-[var(--g-surface-2)] p-3" disabled={busy}>
          <legend className="font-semibold">{t('gate.records.fail.reason')}</legend>
          <div className="flex flex-wrap gap-[var(--g-gap)]">
            {DISCARD_REASONS.map(r => (
              <button key={r} type="button" className="g-btn" onClick={() => void discard(r)}>
                {t(`gate.records.fail.reason.${r}` as MessageKey)}
              </button>
            ))}
          </div>
        </fieldset>
      )}
      {panel === 'edit' && (
        <EditResend
          view={view}
          onCancel={() => setPanel('none')}
          onSaved={() => {
            setPanel('none');
            onDone();
          }}
          onError={(code, rid) => setMsg({ key: codeText(code), tone: 'g-tone-red', requestId: rid })}
        />
      )}
    </li>
  );
}

/**
 * Edit and resend (BR-27-31) for types without a prefilled screen: the guard corrects the flat or the text, and the
 * resubmit helper records a NEW event (new id from the engine, the original `deviceRecordedAt`) and discards the old
 * one with the link.
 */
function EditResend({
  view,
  onCancel,
  onSaved,
  onError,
}: {
  view: OutboxView;
  onCancel: () => void;
  onSaved: () => void;
  onError: (code: string, requestId?: string) => void;
}) {
  const { t } = useT();
  const resubmit = useResubmit();
  const session = useGateSession();
  const { units } = useUnits();
  const plan = editPlanOf(view);
  const p = view.payload ?? {};
  const [unitId, setUnitId] = useState<number | null>(null);
  const [texts, setTexts] = useState<Partial<Record<EditTextField, string>>>(() =>
    Object.fromEntries(plan.texts.map(k => [k, String(p[k] ?? '')])),
  );
  const [busy, setBusy] = useState(false);

  const save = async () => {
    setBusy(true);
    try {
      const payload = editedPayload(view, { unitId, texts });
      const type = view.type as OutboxItemType;
      // a new item refused again shows up in this queue with its own reason
      await resubmit.record(type, payload as OutboxPayload<typeof type>, {
        ...(view.targetId ? { targetId: view.targetId } : {}),
        ...actorOptions(session),
        replaces: view.clientEventId,
        deviceRecordedAt: view.deviceRecordedAt,
      });
      onSaved();
    } catch (e) {
      const f = failureOf(e);
      onError(f.code, f.requestId);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      className="flex flex-col gap-3 rounded-xl bg-[var(--g-surface-2)] p-3"
      data-testid="gate-fail-edit"
      onSubmit={e => {
        e.preventDefault();
        void save();
      }}
    >
      {plan.flat && (
        <div className="flex flex-col gap-1">
          <label htmlFor={`edit-flat-${view.seq}`} className="font-semibold">
            {t('gate.records.fail.flat')}
          </label>
          <select
            id={`edit-flat-${view.seq}`}
            className="g-btn w-full justify-start"
            value={unitId ?? ''}
            onChange={e => setUnitId(e.target.value ? Number(e.target.value) : null)}
          >
            <option value="">{t('gate.records.fail.flatSame')}</option>
            {units.map(u => (
              <option key={u.id} value={u.id}>
                {u.label}
              </option>
            ))}
          </select>
        </div>
      )}
      {plan.texts.map(k => (
        <div key={k} className="flex flex-col gap-1">
          <label htmlFor={`edit-${k}-${view.seq}`} className="font-semibold">
            {t(`gate.records.fail.field.${k}` as MessageKey)}
          </label>
          <input
            id={`edit-${k}-${view.seq}`}
            className="g-btn w-full justify-start text-left font-normal"
            value={texts[k] ?? ''}
            maxLength={k === 'description' ? 2000 : 200}
            onChange={e => setTexts(x => ({ ...x, [k]: e.target.value }))}
          />
        </div>
      ))}
      <div className="grid gap-3 sm:grid-cols-2">
        <button type="button" className="g-btn" disabled={busy} onClick={onCancel}>
          {t('gate.auth.cancel')}
        </button>
        <button type="submit" className="g-btn g-btn-primary" disabled={busy}>
          {t('gate.records.fail.resend')}
        </button>
      </div>
    </form>
  );
}

/** BR-27-30: expired items as a printable list and as text to share. Masked mobiles only. */
function PaperRegister({
  items,
  flatOf,
  time,
}: {
  items: OutboxView[];
  flatOf: (v: OutboxView) => string | null;
  time: (iso: string) => string;
}) {
  const { t } = useT();
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState<MessageKey | null>(null);
  const lines = items.map(v => paperLine(v, { time, typeLabel: t(typeKey(v.type)), flat: flatOf(v) }));
  const text = [t('gate.records.fail.paperTitle'), ...lines].join('\n');
  const share = async () => {
    try {
      if (typeof navigator.share === 'function') {
        await navigator.share({ title: t('gate.records.fail.paperTitle'), text });
        return;
      }
      await navigator.clipboard.writeText(text);
      setNote('gate.records.fail.copied');
    } catch {
      setNote('gate.records.fail.shareFailed');
    }
  };
  return (
    <section className="g-tone-amber flex flex-col gap-2 rounded-2xl p-3" data-testid="gate-fail-paper">
      <p className="font-semibold">⚠ {t('gate.records.fail.paperHint', { count: items.length })}</p>
      <button
        type="button"
        className="g-btn self-start"
        aria-expanded={open}
        onClick={() => setOpen(o => !o)}
      >
        📝 {t('gate.records.fail.paper')}
      </button>
      {open && (
        <>
          <pre
            className="rounded-xl bg-[var(--g-surface)] p-3 text-[1rem] whitespace-pre-wrap text-[var(--g-text)]"
            data-testid="gate-fail-paper-text"
          >
            {text}
          </pre>
          <div className="flex flex-wrap gap-[var(--g-gap)]">
            <button type="button" className="g-btn" onClick={() => window.print()}>
              🖨 {t('gate.records.fail.print')}
            </button>
            <button type="button" className="g-btn" onClick={() => void share()}>
              ⇪ {t('gate.records.fail.share')}
            </button>
          </div>
          {note && <p role="status">{t(note)}</p>}
        </>
      )}
    </section>
  );
}
