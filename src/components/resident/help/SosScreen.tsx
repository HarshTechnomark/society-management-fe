'use client';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { SosHoldButton } from '@/components/resident/shell/SosHoldButton';
import { NeedsInternet } from '@/components/resident/states/States';
import { errorText } from '@/components/resident/states/errorKey';
import { Alert } from '@/components/ui/Alert';
import { Button, buttonClasses } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { useToast } from '@/components/ui/Toast';
import { cx } from '@/components/ui/cx';
import { useLoad } from '@/hooks/useLoad';
import { ApiError } from '@/lib/apiClient';
import { useT, type MessageKey } from '@/lib/i18n';
import { useAppConfig } from '@/lib/resident/appConfig';
import { useOnline } from '@/lib/resident/online';
import { residentHref } from '@/lib/resident/routes';
import { useActiveUnit } from '@/lib/resident/units';
import {
  SOS_CATEGORIES,
  SOS_OPEN,
  residentHelpService as svc,
  type SosCategory,
} from '@/services/residentHelp.service';
import { Main } from '@/components/common/Main';

/** Seconds between the hold (or the confirmation) and the automatic send; Cancel stops it (spec 11.8). */
export const SOS_COUNTDOWN_S = 5;

type Phase = 'choose' | 'confirm' | 'countdown' | 'sending';

const newKey = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `sos-${Date.now()}-${Math.random().toString(36).slice(2)}`;

/**
 * SOS (spec 25 section 11.8, module 17 8.8.1): press and hold 2 seconds, or tap then confirm (assistive technology);
 * category chips; the flat when there are several; a 5 second countdown with Cancel, then `POST /me/sos` with one
 * Idempotency-Key per press. Success opens the status screen. Offline: Call 112 and Call the office instead.
 * `?hold=1` (the header button was held) starts the countdown at once.
 */
export function SosScreen() {
  const { t } = useT();
  const router = useRouter();
  const params = useSearchParams();
  const toast = useToast();
  const online = useOnline();
  const { config } = useAppConfig();
  const { units, activeUnitId } = useActiveUnit();
  const [category, setCategory] = useState<SosCategory>('OTHER');
  const [unitId, setUnitId] = useState<number | null>(null);
  const [phase, setPhase] = useState<Phase>(() => (params?.get('hold') === '1' ? 'countdown' : 'choose'));
  const [left, setLeft] = useState(SOS_COUNTDOWN_S);
  const [error, setError] = useState<unknown>(null);
  const key = useRef<string | null>(null);
  const open = useLoad(
    () => svc.mySos(5).then(l => l.find(s => SOS_OPEN.includes(s.status)) ?? null),
    'open',
  );
  const several = (units?.length ?? 0) > 1;
  const chosenUnit = unitId ?? activeUnitId;
  const national = config?.emergencyNumbers.national ?? '112';
  const office = config?.society?.contactPhone ?? null;

  const start = () => {
    key.current = newKey();
    setError(null);
    setLeft(SOS_COUNTDOWN_S);
    setPhase('countdown');
  };

  const send = useCallback(async () => {
    setPhase('sending');
    key.current ??= newKey();
    try {
      const r = await svc.raiseSos(
        { category, ...(several && chosenUnit ? { unitId: chosenUnit } : {}) },
        key.current,
      );
      if (r.duplicate) toast.show(t('help.sos.duplicate'), 'warning');
      router.replace(residentHref(`/help/sos/${r.id}`));
    } catch (e) {
      setError(e);
      setPhase('choose');
    }
  }, [category, several, chosenUnit, router, toast, t]);

  // the latest `send` without restarting the 1 second tick on every render
  const sendRef = useRef(send);
  useEffect(() => {
    sendRef.current = send;
  });
  useEffect(() => {
    if (phase !== 'countdown' || !online) return;
    const id = window.setTimeout(() => {
      if (left <= 1) void sendRef.current();
      else setLeft(left - 1);
    }, 1000);
    return () => window.clearTimeout(id);
  }, [phase, left, online]);

  const unitNeeded = error instanceof ApiError && error.code === 'SOS_UNIT_REQUIRED';

  return (
    <Main className="mx-auto w-full max-w-[640px] px-4 py-5 sm:py-8" data-testid="sos-screen">
      <h1 className="text-[26px] font-bold tracking-tight max-[700px]:text-[22px]">{t('help.sos.title')}</h1>
      <p className="mt-1 text-[14px] text-muted">{t('help.sos.lead')}</p>

      {open.data && (
        <Alert tone="warn" className="mt-4">
          {t('help.sos.openAlready')}{' '}
          <Link className="font-semibold underline" href={residentHref(`/help/sos/${open.data.id}`)}>
            {t('help.sos.seeStatus')}
          </Link>
        </Alert>
      )}

      {(phase === 'countdown' && online) || phase === 'sending' ? (
        <section
          role="alertdialog"
          aria-labelledby="sos-countdown"
          className="glass mt-5 flex flex-col items-center gap-3 p-6 text-center"
        >
          <p id="sos-countdown" className="text-[20px] font-bold text-bad" aria-live="assertive">
            {phase === 'sending' ? t('help.sos.sending') : t('help.sos.countdown', { seconds: left })}
          </p>
          <p className="text-[14px] text-muted">{t(`help.sos.category.${category}` as MessageKey)}</p>
          <div className="flex flex-wrap justify-center gap-2">
            <Button
              variant="glass"
              disabled={phase === 'sending'}
              onClick={() => {
                key.current = null;
                setPhase('choose');
              }}
            >
              {t('help.sos.cancel')}
            </Button>
            <Button variant="danger" loading={phase === 'sending'} onClick={() => void send()}>
              {t('help.sos.sendNow')}
            </Button>
          </div>
        </section>
      ) : (
        <>
          {error != null && (
            <Alert tone="bad" className="mt-4">
              {unitNeeded ? t('help.sos.chooseFlat') : errorText(error)}
            </Alert>
          )}
          <fieldset className="mt-5">
            <legend className="mb-2 text-[15px] font-bold">{t('help.sos.whatHappened')}</legend>
            <div className="flex flex-wrap gap-2">
              {SOS_CATEGORIES.map(c => (
                <button
                  key={c}
                  type="button"
                  aria-pressed={category === c}
                  onClick={() => setCategory(c)}
                  className={cx(
                    'min-h-[44px] rounded-full px-4 text-[14px] font-semibold',
                    category === c ? 'bg-bad text-white' : 'bg-white/60 text-ink-2 hover:bg-white/90',
                  )}
                >
                  {t(`help.sos.category.${c}` as MessageKey)}
                </button>
              ))}
            </div>
          </fieldset>

          {several && (
            <fieldset className="mt-4">
              <legend className="mb-2 text-[15px] font-bold">{t('help.sos.whichFlat')}</legend>
              <div className="flex flex-wrap gap-2">
                {units!.map(u => (
                  <button
                    key={u.unitId}
                    type="button"
                    aria-pressed={chosenUnit === u.unitId}
                    onClick={() => setUnitId(u.unitId)}
                    className={cx(
                      'min-h-[44px] rounded-full px-4 text-[14px] font-semibold',
                      chosenUnit === u.unitId ? 'bg-navy text-[#FDF8EE]' : 'bg-white/60 text-ink-2',
                    )}
                  >
                    {u.label}
                  </button>
                ))}
              </div>
            </fieldset>
          )}

          <div className="mt-6 flex flex-col items-center gap-3">
            {online ? (
              <>
                <SosHoldButton
                  size={168}
                  label={t('shell.sos.label')}
                  holdingLabel={t('shell.sos.holding')}
                  onHeld={start}
                  onActivate={() => setPhase('confirm')}
                />
                <p className="text-[14px] font-semibold">{t('help.sos.hold')}</p>
                <p className="text-[13px] text-muted">{t('help.sos.tapHint')}</p>
              </>
            ) : (
              <>
                <NeedsInternet />
                <p className="text-center text-[14px] text-muted">{t('help.sos.offline')}</p>
              </>
            )}
          </div>
        </>
      )}

      <div className="mt-6 grid gap-2 min-[420px]:grid-cols-2">
        <a href={`tel:${national}`} className={buttonClasses('danger-soft', 'md', true)}>
          {t('help.callNumber', { number: national })}
        </a>
        {office && (
          <a href={`tel:${office}`} className={buttonClasses('glass', 'md', true)}>
            {t('help.sos.callOffice')}
          </a>
        )}
      </div>

      <Modal
        open={phase === 'confirm'}
        onClose={() => setPhase('choose')}
        title={t('help.sos.confirmTitle')}
        description={t('help.sos.confirmText')}
        footer={
          <>
            <Button variant="glass" onClick={() => setPhase('choose')}>
              {t('help.sos.cancel')}
            </Button>
            <Button variant="danger" onClick={start}>
              {t('help.sos.confirm')}
            </Button>
          </>
        }
      >
        <p className="text-[14px]">{t(`help.sos.category.${category}` as MessageKey)}</p>
      </Modal>
    </Main>
  );
}
