'use client';
/**
 * First-time sign-in on this tablet (spec 27 BR-27-3, US-27-02): a guard whose tile shows `hasPin = false` signs in
 * once with a mobile OTP (module 02), picks a PIN (`POST /gate/shift/pin`), and is then logged in with that PIN.
 * The new PIN is held in a ref only until the login ends, then dropped (BR-27-4).
 */
import { useRef, useState } from 'react';
import { useGateEngine } from '@/lib/gate/GateProvider';
import {
  isValidMobile,
  otpErrorKey,
  sendLoginOtp,
  setFirstPin,
  shiftSignIn,
  verifyLoginOtp,
  type LoginOutcome,
} from '@/lib/gate/session/login';
import { isPinStrongEnough } from '@/lib/gate/session/pinBuffer';
import { useT, type MessageKey } from '@/lib/i18n';
import type { GateLanguage, GuardTile } from '@/types/gate';
import { NumberEntry, PinPad } from './Keypad';

type Step = 'mobile' | 'code' | 'newPin' | 'confirmPin' | 'saving';

export function FirstTimeSetup({
  tile,
  language,
  onLoggedIn,
  onCancel,
}: {
  tile: GuardTile;
  language: GateLanguage;
  /** The login result after the PIN was set (the parent handles it like a normal PIN login). */
  onLoggedIn: (outcome: LoginOutcome) => void;
  onCancel: () => void;
}) {
  const { t } = useT();
  const engine = useGateEngine();
  const [step, setStep] = useState<Step>('mobile');
  const [mobile, setMobile] = useState('');
  const [code, setCode] = useState('');
  const [challenge, setChallenge] = useState<{ id: string; masked: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<MessageKey | null>(null);
  const [round, setRound] = useState(0);
  const firstPin = useRef('');

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(otpErrorKey(e));
    } finally {
      setBusy(false);
    }
  };

  const send = () =>
    run(async () => {
      const c = await sendLoginOtp(mobile);
      setChallenge({ id: c.challengeId, masked: c.maskedMobile });
      setCode('');
      setStep('code');
    });

  const verify = () =>
    run(async () => {
      await verifyLoginOtp(challenge!.id, code, tile.userId);
      setCode('');
      setStep('newPin');
    });

  const pickPin = (pin: string) => {
    if (!isPinStrongEnough(pin)) {
      setError('gate.auth.error.pinWeak');
      setRound(r => r + 1);
      return;
    }
    setError(null);
    firstPin.current = pin;
    setStep('confirmPin');
  };

  const confirmPin = (pin: string) => {
    if (pin !== firstPin.current) {
      firstPin.current = '';
      setError('gate.auth.setup.mismatch');
      setStep('newPin');
      setRound(r => r + 1);
      return;
    }
    setStep('saving');
    void run(async () => {
      try {
        await setFirstPin(pin);
        const outcome = await shiftSignIn(engine, { userId: tile.userId, pin, language });
        onLoggedIn(outcome);
      } catch (e) {
        setStep('newPin');
        throw e;
      } finally {
        firstPin.current = '';
      }
    });
  };

  return (
    <section data-testid="gate-first-time" className="flex flex-col gap-4">
      <h2 className="text-[1.5rem] font-bold">{t('gate.auth.setup.title', { name: tile.name })}</h2>
      {step === 'mobile' && (
        <>
          <p className="text-[1.25rem]">{t('gate.auth.setup.mobile')}</p>
          <NumberEntry
            value={mobile}
            onChange={setMobile}
            max={10}
            label={t('gate.auth.setup.mobile')}
            testId="gate-mobile-value"
            disabled={busy}
          />
          {mobile.length === 10 && !isValidMobile(mobile) && (
            <p role="alert" className="g-tone-red rounded-xl p-3 font-semibold">
              ! {t('gate.auth.setup.invalidMobile')}
            </p>
          )}
          <button
            type="button"
            className="g-btn g-btn-primary w-full"
            disabled={busy || !isValidMobile(mobile)}
            onClick={() => void send()}
          >
            {busy ? t('gate.auth.setup.sending') : t('gate.auth.setup.sendCode')}
          </button>
        </>
      )}
      {step === 'code' && challenge && (
        <>
          <p className="text-[1.25rem]">{t('gate.auth.setup.code', { mobile: challenge.masked })}</p>
          <NumberEntry
            value={code}
            onChange={setCode}
            max={6}
            label={t('gate.auth.setup.verify')}
            testId="gate-otp-value"
            disabled={busy}
          />
          <button
            type="button"
            className="g-btn g-btn-primary w-full"
            disabled={busy || code.length !== 6}
            onClick={() => void verify()}
          >
            {busy ? t('gate.login.checking') : t('gate.auth.setup.verify')}
          </button>
          <button type="button" className="g-btn" disabled={busy} onClick={() => setStep('mobile')}>
            {t('gate.auth.setup.changeNumber')}
          </button>
        </>
      )}
      {(step === 'newPin' || step === 'confirmPin') && (
        <>
          <p className="text-[1.25rem] font-semibold">
            {t(step === 'newPin' ? 'gate.auth.setup.newPin' : 'gate.auth.setup.confirmPin')}
          </p>
          <PinPad
            key={step}
            resetKey={round}
            onComplete={step === 'newPin' ? pickPin : confirmPin}
            disabled={busy}
          />
        </>
      )}
      {step === 'saving' && (
        <p aria-live="polite" className="text-[1.25rem] font-semibold">
          {t('gate.auth.setup.saving')}
        </p>
      )}
      {error && (
        <p role="alert" className="g-tone-red rounded-xl p-3 font-semibold">
          ! {t(error)}
        </p>
      )}
      <button type="button" className="g-btn" disabled={busy} onClick={onCancel}>
        {t('gate.auth.back')}
      </button>
    </section>
  );
}
