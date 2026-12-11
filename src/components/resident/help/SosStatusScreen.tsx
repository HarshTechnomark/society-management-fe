'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { LastUpdated, NeedsInternet, PageError, Skeleton } from '@/components/resident/states/States';
import { errorText } from '@/components/resident/states/errorKey';
import { Alert } from '@/components/ui/Alert';
import { Button, buttonClasses } from '@/components/ui/Button';
import { Chip, type Tone } from '@/components/ui/Chip';
import { useToast } from '@/components/ui/Toast';
import { ApiError } from '@/lib/apiClient';
import { useT, type MessageKey } from '@/lib/i18n';
import { useAppConfig } from '@/lib/resident/appConfig';
import { useOnline } from '@/lib/resident/online';
import { residentHref } from '@/lib/resident/routes';
import { SOS_OPEN, residentHelpService as svc, type SosAlert } from '@/services/residentHelp.service';
import { Main } from '@/components/common/Main';

/** Poll interval while the alert is open and the page is visible (no socket client yet, BR-25-17). */
export const SOS_POLL_MS = 5000;

const TONE: Record<SosAlert['status'], Tone> = {
  RAISED: 'bad',
  ACKNOWLEDGED: 'warn',
  RESOLVED: 'ok',
  CANCELLED: 'neutral',
  FALSE_ALARM: 'neutral',
};

/**
 * SOS status (spec 25 section 11.8): "Guards notified", "Committee notified", who is responding, Cancel while RAISED,
 * the outcome once resolved. Reads `GET /me/sos/:id` and polls every 5 s while
 * open; offline it keeps the last known status with its time.
 */
export function SosStatusScreen({ id }: { id: number }) {
  const { t } = useT();
  const toast = useToast();
  const online = useOnline();
  const { config } = useAppConfig();
  const [sos, setSos] = useState<SosAlert | null>(null);
  const [at, setAt] = useState<number | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [loading, setLoading] = useState(true);
  const [tick, setTick] = useState(0);
  const [cancelling, setCancelling] = useState(false);

  useEffect(() => {
    let live = true;
    (id > 0 ? svc.sos(id) : Promise.resolve(null)).then(
      s => {
        if (!live) return;
        if (!s) setError(new ApiError(404, 'SOS_NOT_FOUND', 'Not found'));
        else {
          setSos(s);
          setAt(Date.now());
          setError(null);
        }
        setLoading(false);
      },
      e => {
        if (!live) return;
        setError(e);
        setLoading(false);
      },
    );
    return () => {
      live = false;
    };
  }, [id, tick]);

  const isOpen = !!sos && SOS_OPEN.includes(sos.status);
  useEffect(() => {
    if (!isOpen || !online) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState !== 'hidden') setTick(n => n + 1);
    }, SOS_POLL_MS);
    return () => window.clearInterval(timer);
  }, [isOpen, online]);

  const cancel = async () => {
    if (!sos) return;
    setCancelling(true);
    try {
      setSos(await svc.cancelSos(sos.id));
      toast.show(t('help.sos.cancelled'));
    } catch (e) {
      toast.show(errorText(e), 'error');
      setTick(n => n + 1);
    } finally {
      setCancelling(false);
    }
  };

  const national = config?.emergencyNumbers.national ?? '112';
  return (
    <Main className="mx-auto w-full max-w-[640px] px-4 py-5 sm:py-8" data-testid="sos-status">
      <Link href={residentHref('/help')} className="text-[13.5px] font-semibold underline">
        {t('tab.help')}
      </Link>
      <h1 className="mt-2 text-[26px] font-bold tracking-tight max-[700px]:text-[22px]">
        {t('help.sosStatus.title')}
      </h1>
      {loading && !sos ? (
        <Skeleton lines={4} card className="mt-4" />
      ) : !sos ? (
        <PageError error={error} onRetry={() => setTick(n => n + 1)} />
      ) : (
        <section className="glass mt-4 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-[17px] font-bold">
              {t(`help.sos.category.${sos.category}` as MessageKey)}
              {sos.unitLabel ? ` · ${sos.unitLabel}` : ''}
            </p>
            <Chip tone={TONE[sos.status]}>{t(`help.sosStatus.status.${sos.status}` as MessageKey)}</Chip>
          </div>
          <ol className="mt-4 grid gap-2" aria-label={t('help.sosStatus.timeline')}>
            <Step done text={t('help.sosStatus.guardsNotified')} />
            <Step done text={t('help.sosStatus.committeeNotified')} />
            {sos.acknowledgedByName ? (
              <Step
                done
                text={
                  sos.responderStatus === 'REACHED'
                    ? t('help.sosStatus.reached', { name: sos.acknowledgedByName })
                    : t('help.sosStatus.responding', { name: sos.acknowledgedByName })
                }
              />
            ) : (
              isOpen && <Step text={t('help.sosStatus.waiting')} />
            )}
            {sos.status === 'RESOLVED' && <Step done text={t('help.sosStatus.resolved')} />}
            {sos.status === 'FALSE_ALARM' && <Step done text={t('help.sosStatus.falseAlarm')} />}
            {sos.status === 'CANCELLED' && <Step done text={t('help.sosStatus.cancelledLine')} />}
          </ol>
          {sos.resolutionNote && (
            <p className="mt-3 text-[14px]">
              <span className="font-semibold">{t('help.sosStatus.note')}</span> {sos.resolutionNote}
            </p>
          )}
          {!online && (
            <div className="mt-3">
              <LastUpdated at={at} />
            </div>
          )}
          {sos.status === 'RAISED' && (
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <Button variant="glass" loading={cancelling} disabled={!online} onClick={() => void cancel()}>
                {t('help.sosStatus.cancel')}
              </Button>
              {!online && <NeedsInternet />}
            </div>
          )}
          {error != null && sos && (
            <Alert tone="warn" className="mt-3">
              {errorText(error)}
            </Alert>
          )}
        </section>
      )}
      <div className="mt-5">
        <a href={`tel:${national}`} className={buttonClasses('danger-soft', 'md', true)}>
          {t('help.callNumber', { number: national })}
        </a>
      </div>
    </Main>
  );
}

function Step({ text, done = false }: { text: string; done?: boolean }) {
  return (
    <li className="flex items-center gap-2 text-[14.5px]">
      <span
        aria-hidden="true"
        className={done ? 'h-2.5 w-2.5 rounded-full bg-ok' : 'h-2.5 w-2.5 rounded-full border-2 border-muted'}
      />
      {text}
    </li>
  );
}
