'use client';
/**
 * On the SOS Offline screen (BR-27-51): the guard can close the queued SOS (false alarm, or handled) before the
 * network returns. `SOS_RESOLVE` is queued in the priority lane with `targetClientEventId` = the queued raise
 * (BR-27-23, README 10.2); the engine sends it right after the raise.
 */
import { useState } from 'react';
import { useGateEngine, useGateSession } from '@/lib/gate/GateProvider';
import { actorOptions } from '@/lib/gate/session/handover';
import { useT, type MessageKey } from '@/lib/i18n';
import type { SosOutcome } from '@/types/gate';
import { failureOf } from '@/components/gate/visitors/errorText';
import { resolveNoteValid } from './sosState';
import { safetyErrKey } from './text';

export function SosOfflineClose({
  raisedClientEventId,
  onDone,
}: {
  raisedClientEventId: string;
  onDone: () => void;
}) {
  const { t } = useT();
  const engine = useGateEngine();
  const session = useGateSession();
  const [open, setOpen] = useState(false);
  const [outcome, setOutcome] = useState<SosOutcome>('FALSE_ALARM');
  const [note, setNote] = useState('');
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<MessageKey | null>(null);

  const send = async () => {
    setTouched(true);
    if (!resolveNoteValid(note)) return;
    setBusy(true);
    setError(null);
    try {
      const r = await engine.recordEvent(
        'SOS_RESOLVE',
        { outcome, note: note.trim() },
        { targetClientEventId: raisedClientEventId, ...actorOptions(session) },
      );
      if (r.status === 'REJECTED' || r.status === 'EXPIRED') setError(safetyErrKey(r.error?.code));
      else onDone();
    } catch (e) {
      setError(safetyErrKey(failureOf(e).code));
    } finally {
      setBusy(false);
    }
  };

  if (!open)
    return (
      <button
        type="button"
        className="g-btn w-full max-w-md"
        onClick={() => setOpen(true)}
        data-testid="gate-sos-offline-close"
      >
        {t('gate.safety.sos.closeQueued')}
      </button>
    );
  return (
    <form
      className="flex w-full max-w-2xl min-w-0 flex-col gap-3 text-left"
      onSubmit={e => {
        e.preventDefault();
        void send();
      }}
    >
      <div
        className="grid grid-cols-2 gap-[var(--g-gap)]"
        role="group"
        aria-label={t('gate.safety.sos.outcome')}
      >
        {(['FALSE_ALARM', 'RESOLVED'] as SosOutcome[]).map(o => (
          <button
            key={o}
            type="button"
            aria-pressed={outcome === o}
            className={`g-btn min-w-0 ${outcome === o ? 'g-btn-primary' : ''}`}
            onClick={() => setOutcome(o)}
          >
            {outcome === o ? '✓ ' : ''}
            {t(`gate.safety.sos.outcome.${o}` as MessageKey)}
          </button>
        ))}
      </div>
      <label className="flex flex-col gap-1">
        <span className="font-semibold">{t('gate.safety.sos.note')}</span>
        <textarea
          rows={2}
          value={note}
          maxLength={1000}
          onChange={e => setNote(e.target.value)}
          aria-invalid={touched && !resolveNoteValid(note)}
          className="min-h-[4rem] rounded-xl p-2 text-[1.125rem] text-black"
        />
      </label>
      {touched && !resolveNoteValid(note) && (
        <p role="alert" className="font-semibold">
          ! {t('gate.safety.sos.noteShort')}
        </p>
      )}
      {error && (
        <p role="alert" className="font-semibold">
          ! {t(error)}
        </p>
      )}
      <button type="submit" className="g-btn g-btn-primary" disabled={busy}>
        {t('gate.safety.sos.closeQueuedSend')}
      </button>
    </form>
  );
}
