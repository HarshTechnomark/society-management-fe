'use client';
/**
 * End shift and handover (spec 27 BR-27-6, BR-27-7, F22): the six checklist items as tick boxes (unticked = false,
 * module 17 needs every key), an optional note, "hand over to" (27.7: a guard of `GET /gate/shift/guards`, or any
 * guard of the next shift), then flush up to 10 s, `POST /gate/shift/end`, logout and Shift Login. Without network
 * the end is stored and the console locks for the offline shift change. `EndShiftForm` is the same form inline (the
 * 27.7 Shift Handover screen); `EndShiftButton` opens it in a dialog.
 */
import { useEffect, useState } from 'react';
import { useEngineState, useGateEngine, useGateSession } from '@/lib/gate/GateProvider';
import { endShift } from '@/lib/gate/session/endShift';
import { offlineHandover } from '@/lib/gate/session/handover';
import { useT, type MessageKey } from '@/lib/i18n';
import { gateShiftService } from '@/services/gate/shift.service';
import { HANDOVER_CHECKLIST_KEYS, type GuardTile, type HandoverChecklist } from '@/types/gate';
import { AuthDialog } from './AuthDialog';

/** Guards to hand over to: the live list, else the tiles cached at the last shift login (offline). */
function useHandoverGuards(selfId: number | null): GuardTile[] {
  const engine = useGateEngine();
  const [guards, setGuards] = useState<GuardTile[]>([]);
  useEffect(() => {
    let live = true;
    void (async () => {
      let list: GuardTile[] = [];
      try {
        list = (await gateShiftService.guards()) ?? [];
      } catch {
        list = await engine
          .getCache()
          .guards()
          .catch(() => []);
      }
      if (live) setGuards((list ?? []).filter(g => g.userId !== selfId));
    })();
    return () => {
      live = false;
    };
  }, [engine, selfId]);
  return guards;
}

/** The end-of-shift form. `onClose` after the shift ended or was saved offline (and for Cancel). */
export function EndShiftForm({
  onClose,
  onBusy,
  inline = false,
}: {
  onClose: (ended: boolean) => void;
  onBusy?: (busy: boolean) => void;
  inline?: boolean;
}) {
  const { t } = useT();
  const engine = useGateEngine();
  const state = useEngineState();
  const session = useGateSession();
  const [checklist, setChecklist] = useState<HandoverChecklist>({});
  const [note, setNote] = useState('');
  const [to, setTo] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const guards = useHandoverGuards(session.guard?.userId ?? null);

  const run = async () => {
    setBusy(true);
    onBusy?.(true);
    setError(null);
    try {
      const r = await endShift(engine, { checklist, note, ...(to ? { handoverToUserId: to } : {}) });
      if (r.kind === 'ENDED') {
        onClose(true);
        session.dispatch({ type: 'SIGNED_OUT', preselectUserId: to ?? null });
      } else if (r.kind === 'SAVED_OFFLINE') {
        onClose(true);
        offlineHandover.set({ outgoing: session.guard!, clientEventId: r.clientEventId, at: Date.now() });
        session.dispatch({ type: 'LOCK' });
      } else
        setError(
          r.requestId
            ? `${t('gate.endShift.failed')} ${t('gate.error.requestId', { id: r.requestId })}`
            : t('gate.endShift.failed'),
        );
    } catch {
      setError(t('gate.endShift.failed'));
    } finally {
      setBusy(false);
      onBusy?.(false);
    }
  };

  return (
    <div data-testid={inline ? 'gate-end-shift-form' : undefined}>
      <p className="text-[1.125rem]">{t('gate.endShift.text')}</p>
      <p className="mt-1 text-[1rem] text-[var(--g-muted)]">🔊 {t('gate.records.handover.volume')}</p>
      <fieldset className="mt-3 flex flex-col gap-2" disabled={busy}>
        {HANDOVER_CHECKLIST_KEYS.map(k => (
          <label
            key={k}
            className="flex min-h-[3rem] items-center gap-3 rounded-xl border-[length:var(--g-border-w)] border-[var(--g-line)] px-3 text-[1.125rem]"
          >
            <input
              type="checkbox"
              className="h-7 w-7"
              checked={checklist[k] === true}
              onChange={e => setChecklist(c => ({ ...c, [k]: e.target.checked }))}
            />
            {t(`gate.endShift.item.${k}` as MessageKey)}
          </label>
        ))}
      </fieldset>
      <label htmlFor="gate-end-note" className="mt-3 block font-bold">
        {t('gate.endShift.note')}
      </label>
      <textarea
        id="gate-end-note"
        value={note}
        maxLength={1000}
        disabled={busy}
        onChange={e => setNote(e.target.value)}
        className="mt-1 min-h-[5rem] w-full rounded-xl border-[length:var(--g-border-w)] border-[var(--g-line)] bg-[var(--g-surface-2)] p-3 text-[1.125rem]"
      />
      <label htmlFor="gate-end-to" className="mt-3 block font-bold">
        {t('gate.records.handover.to')}
      </label>
      <select
        id="gate-end-to"
        className="g-btn mt-1 w-full justify-start"
        value={to ?? ''}
        disabled={busy}
        onChange={e => setTo(e.target.value ? Number(e.target.value) : null)}
      >
        <option value="">{t('gate.records.handover.anyGuard')}</option>
        {guards.map(g => (
          <option key={g.userId} value={g.userId}>
            {g.rosteredNow ? `${g.name} · ${t('gate.records.handover.rostered')}` : g.name}
          </option>
        ))}
      </select>
      {state.counts.queued > 0 && (
        <p className="g-tone-amber mt-3 rounded-xl p-3 font-semibold">
          ↻ {t('gate.endShift.unsent', { count: state.counts.queued })}
        </p>
      )}
      {busy && (
        <p aria-live="polite" className="mt-3 font-semibold">
          {t('gate.endShift.working')}
        </p>
      )}
      {error && (
        <p role="alert" className="g-tone-red mt-3 rounded-xl p-3 font-semibold">
          ! {error}
        </p>
      )}
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <button type="button" className="g-btn" disabled={busy} onClick={() => onClose(false)}>
          {t('gate.auth.cancel')}
        </button>
        <button type="button" className="g-btn g-btn-primary" disabled={busy} onClick={() => void run()}>
          {t('gate.endShift.confirm')}
        </button>
      </div>
    </div>
  );
}

export function EndShiftButton({ className = '' }: { className?: string }) {
  const { t } = useT();
  const session = useGateSession();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  if (!session.guard) return null;

  return (
    <>
      <button
        type="button"
        data-testid="gate-end-shift"
        className={`g-btn ${className}`}
        onClick={() => setOpen(true)}
      >
        {t('gate.endShift.button')}
      </button>
      {open && (
        <AuthDialog
          title={t('gate.endShift.title')}
          testId="gate-end-shift-dialog"
          onCancel={busy ? undefined : () => setOpen(false)}
        >
          <EndShiftForm onClose={() => setOpen(false)} onBusy={setBusy} />
        </AuthDialog>
      )}
    </>
  );
}
