'use client';
/**
 * The SOS card inside the red takeover (spec 27 F11, BR-27-51, BR-27-57, BR-27-61, BR-27-67):
 * - who, where, when, the raiser's number (unmasked, only here);
 * - Acknowledge by "Slide to confirm" (or hold 1.5 s, or keyboard); on the Lock screen only "Unlock to respond";
 * - On the way / Reached for the guard who acknowledged (online only);
 * - Resolve with outcome, note and an optional incident;
 * - the emergency profile (online, memory only).
 * Acknowledge and resolve go through the engine (`SOS_ACK`, `SOS_RESOLVE`, priority lane): offline they are queued.
 */
import { useState } from 'react';
import { useEngineState, useGateSession } from '@/lib/gate/GateProvider';
import { actorOptions } from '@/lib/gate/session/handover';
import { useT, type MessageKey } from '@/lib/i18n';
import { gateSafetyService, type ResponderStatus, type SosActiveItem } from '@/services/gate/safety.service';
import type { SosOutcome } from '@/types/gate';
import { failureOf } from '@/components/gate/visitors/errorText';
import { useDeviceFacts, useFeature } from '@/components/gate/home/hooks';
import { EmergencyProfile } from './EmergencyProfile';
import { SlideToConfirm } from './SlideToConfirm';
import { resolveNoteValid, sosPlace } from './sosState';
import { hhmm, safetyErrKey } from './text';
import { useResubmit } from '@/lib/gate/resubmit';

export interface SosCardProps {
  alert: SosActiveItem;
  /** The guard who acknowledged it (responder buttons, resolve). */
  mine: boolean;
  /** Ringing: no Close button. */
  forced: boolean;
  locked: boolean;
  /** Ack queued or sent from this tablet. */
  ackedHere: boolean;
  alarm: { sounding: boolean; blocked: boolean; silence: () => void; unblock: () => void };
  onAcked: (id: number) => void;
  /** Keep the card on screen (another guard was first: show who). */
  keepOpen: (id: number) => void;
  onResolved: (id: number) => void;
  onClose: () => void;
  onUnlock: () => void;
  refresh: () => void;
}

export function SosCard(p: SosCardProps) {
  const { t } = useT();
  const resubmit = useResubmit();
  const session = useGateSession();
  const conn = useEngineState().connectivity;
  const online = conn === 'ONLINE' || conn === 'DEGRADED';
  const tz = useDeviceFacts()?.timezone;
  const incidents = useFeature('incidents') !== false;
  const a = p.alert;
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{
    key: MessageKey;
    tone: 'ok' | 'bad';
    values?: Record<string, string>;
  } | null>(null);
  const [resolving, setResolving] = useState(false);
  const [outcome, setOutcome] = useState<SosOutcome>('RESOLVED');
  const [note, setNote] = useState('');
  const [makeIncident, setMakeIncident] = useState(false);
  const [noteTouched, setNoteTouched] = useState(false);

  const acknowledge = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const r = await resubmit.record('SOS_ACK', {}, { targetId: a.id, ...actorOptions(session) });
      if (r.status === 'APPLIED') {
        p.onAcked(a.id);
        setMsg({ key: 'gate.safety.sos.acked', tone: 'ok' });
      } else if (r.status === 'CONFLICT') {
        // another guard was first: the alert is handled (README 10.8)
        p.keepOpen(a.id);
        setMsg({ key: 'gate.safety.err.alreadyAcknowledged', tone: 'ok' });
      } else if (r.status === 'PENDING' || r.status === 'HELD' || r.status === 'SENDING') {
        p.onAcked(a.id);
        setMsg({ key: 'gate.safety.sos.ackQueued', tone: 'ok' });
      } else setMsg({ key: safetyErrKey(r.error?.code), tone: 'bad' });
    } catch (e) {
      setMsg({ key: safetyErrKey(failureOf(e).code), tone: 'bad' });
    } finally {
      setBusy(false);
      p.refresh();
    }
  };

  const responder = async (s: ResponderStatus) => {
    setBusy(true);
    setMsg(null);
    try {
      await gateSafetyService.responderStatus(a.id, s);
      setMsg({
        key: s === 'ON_THE_WAY' ? 'gate.safety.sos.onTheWaySent' : 'gate.safety.sos.reachedSent',
        tone: 'ok',
      });
    } catch (e) {
      setMsg({ key: safetyErrKey(failureOf(e).code), tone: 'bad' });
    } finally {
      setBusy(false);
      p.refresh();
    }
  };

  const resolve = async () => {
    setNoteTouched(true);
    if (!resolveNoteValid(note)) return;
    setBusy(true);
    setMsg(null);
    try {
      const r = await resubmit.record(
        'SOS_RESOLVE',
        { outcome, note: note.trim(), ...(makeIncident ? { createIncident: true } : {}) },
        { targetId: a.id, ...actorOptions(session) },
      );
      if (r.status === 'REJECTED' || r.status === 'EXPIRED')
        setMsg({ key: safetyErrKey(r.error?.code), tone: 'bad' });
      else p.onResolved(a.id);
    } catch (e) {
      setMsg({ key: safetyErrKey(failureOf(e).code), tone: 'bad' });
    } finally {
      setBusy(false);
      p.refresh();
    }
  };

  const place = sosPlace(a);
  const ackedByOther = a.status === 'ACKNOWLEDGED' && !p.mine;
  return (
    <div className="flex w-full max-w-3xl min-w-0 flex-col items-center gap-4" data-testid="gate-sos-card">
      <div className="flex items-center gap-3">
        <span aria-hidden="true" className="text-[3.5rem] leading-none font-black">
          SOS
        </span>
        <div className="text-left">
          <h1 className="text-[2rem] leading-tight font-bold">
            {t(`gate.home.sos.cat.${a.category}` as MessageKey)}
            {place ? ` · ${place}` : ''}
          </h1>
          <p className="text-[1.125rem]">
            {t('gate.safety.sos.raisedAt', { time: hhmm(a.createdAt, tz) })} ·{' '}
            {t(`gate.safety.sos.via.${a.raisedVia}` as MessageKey)}
            {a.escalationLevel > 0 ? ` · ${t('gate.safety.sos.escalated', { n: a.escalationLevel })}` : ''}
          </p>
        </div>
      </div>

      {(a.raisedByName || a.raisedByMobile) && (
        <p className="text-[1.25rem]">
          {a.raisedByName}
          {a.raisedByMobile && (
            <>
              {' · '}
              <a href={`tel:${a.raisedByMobile}`} className="font-bold underline">
                ☎ {a.raisedByMobile}
              </a>
            </>
          )}
        </p>
      )}
      {a.note && <p className="max-w-2xl text-[1.125rem] break-words">“{a.note}”</p>}

      {p.alarm.blocked && (
        <button type="button" className="g-btn g-btn-primary w-full" onClick={p.alarm.unblock}>
          🔇 {t('gate.safety.sos.soundBlocked')}
        </button>
      )}
      {p.alarm.sounding && !p.alarm.blocked && (
        <button type="button" className="g-btn w-full max-w-md" onClick={p.alarm.silence}>
          🔕 {t('gate.safety.sos.silence')}
        </button>
      )}

      {p.locked ? (
        <div className="flex w-full flex-col items-center gap-2">
          <p className="text-[1.25rem] font-semibold">{t('gate.safety.sos.lockedText')}</p>
          <button type="button" className="g-btn g-btn-primary w-full max-w-md" onClick={p.onUnlock}>
            {t('gate.safety.sos.unlock')}
          </button>
        </div>
      ) : (
        <>
          {a.status === 'RAISED' && !p.ackedHere && (
            <SlideToConfirm
              label={t('gate.safety.sos.slide')}
              hint={t('gate.safety.sos.slideHint')}
              onConfirm={() => void acknowledge()}
              disabled={busy}
              testId="gate-sos-ack"
            />
          )}
          {ackedByOther && (
            <p className="text-[1.25rem] font-semibold" data-testid="gate-sos-acked-by">
              ✓ {t('gate.safety.sos.ackedBy', { name: a.acknowledgedByName ?? '' })}
              {a.responderStatus
                ? ` · ${t(`gate.safety.sos.responder.${a.responderStatus}` as MessageKey)}`
                : ''}
            </p>
          )}
          {p.mine && a.status === 'ACKNOWLEDGED' && (
            <div className="grid w-full grid-cols-2 gap-[var(--g-gap)]" data-testid="gate-sos-responder">
              <button
                type="button"
                className="g-btn g-btn-primary min-w-0"
                aria-pressed={a.responderStatus === 'ON_THE_WAY'}
                disabled={busy || !online || a.responderStatus === 'REACHED'}
                onClick={() => void responder('ON_THE_WAY')}
              >
                🏃 {t('gate.safety.sos.onTheWay')}
              </button>
              <button
                type="button"
                className="g-btn g-btn-primary min-w-0"
                aria-pressed={a.responderStatus === 'REACHED'}
                disabled={busy || !online || a.responderStatus === 'REACHED'}
                onClick={() => void responder('REACHED')}
              >
                📍 {t('gate.safety.sos.reached')}
              </button>
              {!online && <p className="col-span-2">{t('gate.safety.sos.responderOnline')}</p>}
            </div>
          )}
          {(p.mine || p.ackedHere) && !resolving && (
            <button type="button" className="g-btn w-full max-w-md" onClick={() => setResolving(true)}>
              ✓ {t('gate.safety.sos.resolve')}
            </button>
          )}
          {resolving && (
            <form
              className="flex w-full min-w-0 flex-col gap-3 text-left"
              onSubmit={e => {
                e.preventDefault();
                void resolve();
              }}
              data-testid="gate-sos-resolve"
            >
              <fieldset className="grid grid-cols-2 gap-[var(--g-gap)]">
                <legend className="mb-2 text-[1.125rem] font-semibold">{t('gate.safety.sos.outcome')}</legend>
                {(['RESOLVED', 'FALSE_ALARM'] as SosOutcome[]).map(o => (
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
              </fieldset>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">{t('gate.safety.sos.note')}</span>
                <textarea
                  value={note}
                  maxLength={1000}
                  rows={3}
                  onChange={e => setNote(e.target.value)}
                  className="min-h-[6rem] rounded-xl p-3 text-[1.125rem] text-black"
                  aria-invalid={noteTouched && !resolveNoteValid(note)}
                />
              </label>
              {noteTouched && !resolveNoteValid(note) && (
                <p role="alert" className="font-semibold">
                  ! {t('gate.safety.sos.noteShort')}
                </p>
              )}
              {incidents && (
                <label className="flex min-h-[3rem] items-center gap-3">
                  <input
                    type="checkbox"
                    className="h-7 w-7"
                    checked={makeIncident}
                    onChange={e => setMakeIncident(e.target.checked)}
                  />
                  {t('gate.safety.sos.alsoIncident')}
                </label>
              )}
              <div className="grid grid-cols-2 gap-[var(--g-gap)]">
                <button type="button" className="g-btn min-w-0" onClick={() => setResolving(false)}>
                  {t('gate.safety.back')}
                </button>
                <button type="submit" className="g-btn g-btn-primary min-w-0" disabled={busy}>
                  {t('gate.safety.sos.resolveSend')}
                </button>
              </div>
            </form>
          )}
          {a.unitId !== null && online && <EmergencyProfile sosId={a.id} />}
        </>
      )}

      {msg && (
        <p
          role={msg.tone === 'bad' ? 'alert' : 'status'}
          className="rounded-xl bg-black/30 p-3 text-[1.125rem] font-semibold"
        >
          {msg.tone === 'bad' ? '! ' : '✓ '}
          {t(msg.key, msg.values)}
        </p>
      )}
      {!p.forced && (
        <button type="button" className="g-btn w-full max-w-md" onClick={p.onClose}>
          {t('gate.takeover.close')}
        </button>
      )}
    </div>
  );
}
