'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { HelpHome } from '@/components/helpdesk/resident/HelpHome';
import { SosHoldButton } from '@/components/resident/shell/SosHoldButton';
import { buttonClasses } from '@/components/ui/Button';
import { useT } from '@/lib/i18n';
import { useAppConfig } from '@/lib/resident/appConfig';
import { residentHref } from '@/lib/resident/routes';

/**
 * Help tab entry (spec 25 section 11.8): the large SOS button (2 second hold, or tap then confirm), Call 112, the
 * emergency profile and request status entries, then the module 15 Help home (my complaints, issues near me).
 * Entries come from `app-config.features` (never role names); SOS is on in every plan (BR-17-38).
 */
export function HelpHub() {
  const { t } = useT();
  const router = useRouter();
  const { config } = useAppConfig();
  const f = config?.features ?? {};
  const national = config?.emergencyNumbers.national ?? '112';
  const sosOn = f.sos !== false;
  return (
    <>
      <section
        aria-labelledby="help-sos-title"
        className="mx-auto w-full max-w-[1100px] px-4 pt-5 sm:px-6 sm:pt-8"
        data-testid="help-hub"
      >
        <div className="glass flex flex-wrap items-center gap-4 p-4 sm:p-5">
          {sosOn && (
            <SosHoldButton
              size={84}
              label={t('shell.sos.label')}
              holdingLabel={t('shell.sos.holding')}
              onHeld={() => router.push(residentHref('/help/sos?hold=1'))}
              onActivate={() => router.push(residentHref('/help/sos'))}
            />
          )}
          <div className="min-w-0 flex-1">
            <h2 id="help-sos-title" className="text-[18px] font-bold">
              {t('help.hub.emergencyTitle')}
            </h2>
            <p className="text-[13.5px] text-muted">{sosOn ? t('help.sos.hold') : t('help.hub.call')}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <a href={`tel:${national}`} className={buttonClasses('danger-soft', 'sm')}>
                {t('help.callNumber', { number: national })}
              </a>
              {f.emergencyProfile && (
                <Link href={residentHref('/help/emergency-profile')} className={buttonClasses('glass', 'sm')}>
                  {t('help.hub.emergencyProfile')}
                </Link>
              )}
              {f.approvalRequests && (
                <Link href={residentHref('/help/requests')} className={buttonClasses('glass', 'sm')}>
                  {t('help.hub.requests')}
                </Link>
              )}
            </div>
          </div>
        </div>
      </section>
      <HelpHome />
    </>
  );
}
