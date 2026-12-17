'use client';
/**
 * Pairing (spec 27 11.2, F01, US-27-01; BR-27-2, BR-27-20): the 8-character code, then the install and kiosk checklist
 * with the permission steps. Needs the network ("Internet needed once to pair"). A tablet that lost its pairing
 * (`DEVICE_NOT_PAIRED`) says its data is kept for 24 hours; pairing to another society asks first and lists the
 * unsent count.
 */
import { useEffect, useState, type FormEvent } from 'react';
import type { DeviceFacts } from '@/lib/gate/engine.types';
import { useEngineState, useGateEngine, useGateSession } from '@/lib/gate/GateProvider';
import {
  cleanPairingInput,
  finishPairing,
  holdPairingLock,
  formatPairingCode,
  isCompletePairingCode,
  pairErrorKey,
  pairTablet,
  unsentCount,
  type PairOutcome,
} from '@/lib/gate/session/pairing';
import { askNotifications, askStorage } from '@/lib/gate/session/permissions';
import { useT, type MessageKey } from '@/lib/i18n';
import { AuthDialog } from './AuthDialog';
import { KioskChecklist } from './KioskChecklist';

type Step =
  | { kind: 'code' }
  | { kind: 'confirm'; outcome: Extract<PairOutcome, { kind: 'CONFIRM_OTHER_SOCIETY' }> }
  | { kind: 'checklist'; facts: DeviceFacts };

const browserOnline = () => typeof navigator === 'undefined' || navigator.onLine !== false;

export function PairingScreen() {
  const { t } = useT();
  const engine = useGateEngine();
  const state = useEngineState();
  const { notPairedSince, dispatch } = useGateSession();
  const [code, setCode] = useState('');
  const [step, setStep] = useState<Step>({ kind: 'code' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<MessageKey | null>(null);
  const online = state.connectivity !== 'OFFLINE' && browserOnline();
  const unsent = unsentCount(engine);
  // "lost its pairing" only for a tablet that really was paired (device facts kept); a new tablet sees the normal text
  const [knownDevice, setKnownDevice] = useState(false);
  useEffect(() => {
    let live = true;
    void engine
      .getCache()
      .device()
      .then(d => live && setKnownDevice(!!d))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [engine]);
  const lostPairing = notPairedSince !== null && (knownDevice || unsent > 0);

  const paired = (facts: DeviceFacts) => {
    // BR-27-59: notifications and persistent storage are asked at first pairing (inside the tap)
    void askNotifications();
    void askStorage();
    setStep({ kind: 'checklist', facts });
  };

  const submit = async (e?: FormEvent) => {
    e?.preventDefault();
    if (!isCompletePairingCode(code) || busy || !online) return;
    setBusy(true);
    setError(null);
    try {
      const r = await pairTablet(engine, code);
      setCode('');
      if (r.kind === 'PAIRED') paired(r.facts);
      else setStep({ kind: 'confirm', outcome: r });
    } catch (err) {
      setError(pairErrorKey(err));
    } finally {
      setBusy(false);
    }
  };

  /** No to the other society: old data stays locked and the console stays here (see `holdPairingLock`). */
  const cancelOther = () => {
    holdPairingLock();
    setStep({ kind: 'code' });
  };

  const confirmOther = async (facts: DeviceFacts) => {
    setBusy(true);
    try {
      await finishPairing(engine, facts);
      paired(facts);
    } catch {
      setError('gate.pair.error.generic');
      setStep({ kind: 'code' });
    } finally {
      setBusy(false);
    }
  };

  if (step.kind === 'checklist')
    return (
      <main data-testid="gate-pairing" className="mx-auto flex max-w-3xl flex-col gap-4 p-4 sm:p-6">
        <section className="g-tone-ok rounded-3xl p-5" aria-live="polite">
          <h1 className="text-[1.75rem] font-bold">✓ {t('gate.pair.done.title')}</h1>
          <p className="text-[1.25rem]">
            {t('gate.pair.done.text', {
              society: step.facts.societyName,
              gate: step.facts.gateName ?? t('gate.pair.done.noGate'),
            })}
          </p>
        </section>
        <section className="rounded-3xl border-[length:var(--g-border-w)] border-[var(--g-line)] bg-[var(--g-surface)] p-5">
          <h2 className="text-[1.5rem] font-bold">{t('gate.pair.checklist.title')}</h2>
          <p className="text-[var(--g-muted)]">{t('gate.pair.checklist.text')}</p>
          <KioskChecklist />
        </section>
        <button
          type="button"
          className="g-btn g-btn-primary w-full text-[1.25rem]"
          onClick={() => dispatch({ type: 'PAIRED', device: step.facts })}
        >
          {t('gate.pair.checklist.continue')}
        </button>
      </main>
    );

  return (
    <main data-testid="gate-pairing" className="mx-auto flex max-w-2xl flex-col gap-4 p-4 sm:p-6">
      {lostPairing && (
        <section data-testid="gate-not-paired" className="g-tone-amber rounded-3xl p-5" role="status">
          <h2 className="text-[1.25rem] font-bold">! {t('gate.pair.notPaired.title')}</h2>
          <p>{t('gate.pair.notPaired.text')}</p>
          {unsent > 0 && <p className="font-semibold">{t('gate.pair.unsent', { count: unsent })}</p>}
        </section>
      )}
      <form
        onSubmit={submit}
        className="rounded-3xl border-[length:var(--g-border-w)] border-[var(--g-line)] bg-[var(--g-surface)] p-6"
      >
        <h1 className="text-[2rem] font-bold">{t('gate.pairing.title')}</h1>
        <p className="mt-2 text-[1.125rem] text-[var(--g-muted)]">{t('gate.pairing.text')}</p>
        <label htmlFor="gate-pair-code" className="mt-5 block text-[1.125rem] font-bold">
          {t('gate.pair.code.label')}
        </label>
        <input
          id="gate-pair-code"
          value={formatPairingCode(code)}
          onChange={e => {
            setCode(cleanPairingInput(e.target.value));
            setError(null);
          }}
          autoComplete="off"
          autoCapitalize="characters"
          autoCorrect="off"
          spellCheck={false}
          inputMode="text"
          maxLength={9}
          aria-describedby="gate-pair-hint"
          className="mt-2 min-h-[4.5rem] w-full rounded-2xl border-[length:var(--g-border-w)] border-[var(--g-line)] bg-[var(--g-surface-2)] px-4 text-center font-mono text-[2.25rem] font-bold tracking-[0.25em] uppercase"
        />
        <p id="gate-pair-hint" className="mt-1 text-[var(--g-muted)]">
          {t('gate.pair.code.hint')}
        </p>
        {!online && (
          <p
            role="status"
            data-testid="gate-pair-offline"
            className="g-tone-red mt-3 rounded-xl p-3 font-semibold"
          >
            ○ {t('gate.pair.needInternet')}
          </p>
        )}
        {error && (
          <p role="alert" className="g-tone-red mt-3 rounded-xl p-3 font-semibold">
            ! {t(error)}
          </p>
        )}
        <button
          type="submit"
          className="g-btn g-btn-primary mt-4 w-full text-[1.25rem]"
          disabled={!online || busy || !isCompletePairingCode(code)}
        >
          {busy ? t('gate.pair.working') : t('gate.pair.submit')}
        </button>
      </form>
      {step.kind === 'confirm' && (
        <AuthDialog
          title={t('gate.pair.other.title')}
          tone="bad"
          testId="gate-pair-other"
          onCancel={busy ? undefined : cancelOther}
        >
          <p className="text-[1.125rem]">
            {t('gate.pair.other.text', {
              society: step.outcome.facts.societyName,
              previous: step.outcome.previous.societyName,
            })}
          </p>
          <p className="g-tone-red mt-3 rounded-xl p-3 text-[1.125rem] font-bold">
            ! {t('gate.pair.other.unsent', { count: step.outcome.unsent })}
          </p>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <button type="button" className="g-btn" disabled={busy} onClick={cancelOther}>
              {t('gate.auth.cancel')}
            </button>
            <button
              type="button"
              className="g-btn g-btn-primary !bg-[var(--g-bad-solid)] !border-[var(--g-bad-solid)]"
              disabled={busy}
              onClick={() => void confirmOther(step.outcome.facts)}
            >
              {t('gate.pair.other.confirm')}
            </button>
          </div>
        </AuthDialog>
      )}
    </main>
  );
}
