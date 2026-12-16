'use client';
/**
 * Simple End shift (spec 27 BR-27-6, BR-27-7; the full handover screen with the incoming guard is 27.7): the six
 * checklist items as tick boxes (unticked = false, module 17 needs every key), an optional note, then flush up to
 * 10 s, `POST /gate/shift/end`, logout and Shift Login. Without network the end is stored and the console locks for
 * the offline shift change.
 */
import { useState } from 'react';
import { useEngineState, useGateEngine, useGateSession } from '@/lib/gate/GateProvider';
import { endShift } from '@/lib/gate/session/endShift';
import { offlineHandover } from '@/lib/gate/session/handover';
import { useT, type MessageKey } from '@/lib/i18n';
import { HANDOVER_CHECKLIST_KEYS, type HandoverChecklist } from '@/types/gate';
import { AuthDialog } from './AuthDialog';

export function EndShiftButton({ className = '' }: { className?: string }) {
  const { t } = useT();
  const engine = useGateEngine();
  const state = useEngineState();
  const session = useGateSession();
  const [open, setOpen] = useState(false);
  const [checklist, setChecklist] = useState<HandoverChecklist>({});
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!session.guard) return null;

  const close = () => {
    setOpen(false);
    setChecklist({});
    setNote('');
    setError(null);
  };

  const run = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await endShift(engine, { checklist, note });
      if (r.kind === 'ENDED') {
        close();
        session.dispatch({ type: 'SIGNED_OUT', preselectUserId: null });
      } else if (r.kind === 'SAVED_OFFLINE') {
        close();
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
    }
  };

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
          onCancel={busy ? undefined : close}
        >
          <p className="text-[1.125rem]">{t('gate.endShift.text')}</p>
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
            <button type="button" className="g-btn" disabled={busy} onClick={close}>
              {t('gate.auth.cancel')}
            </button>
            <button type="button" className="g-btn g-btn-primary" disabled={busy} onClick={() => void run()}>
              {t('gate.endShift.confirm')}
            </button>
          </div>
        </AuthDialog>
      )}
    </>
  );
}
