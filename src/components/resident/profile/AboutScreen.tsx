'use client';
import Link from 'next/link';
import { AccountActions } from '@/components/resident/shell/AccountActions';
import { PageError, Skeleton } from '@/components/resident/states/States';
import { useT } from '@/lib/i18n';
import { useAppConfig } from '@/lib/resident/appConfig';
import { residentHref } from '@/lib/resident/routes';
import { ProfilePage } from './ProfileList';

/** Build version of this web app (set `NEXT_PUBLIC_APP_VERSION` at build time); else the latest the API reports. */
const BUILD_VERSION = process.env.NEXT_PUBLIC_APP_VERSION ?? null;
export const TERMS_URL = 'https://societyapp.in/terms';
export const PRIVACY_URL = 'https://societyapp.in/privacy';

/**
 * About (spec 25 section 11.10): app version, society contact (phone, email, office hours) from `GET /me/app-config`,
 * terms and privacy links, Help and Sign out.
 */
export function AboutScreen() {
  const { t } = useT();
  const { config, error, reload } = useAppConfig();
  const s = config?.society ?? null;
  const version = BUILD_VERSION ?? config?.client.latestVersion ?? null;
  return (
    <ProfilePage title={t('profile.about.title')} backLabel={t('tab.profile')} testId="about-screen">
      {!config && error != null ? (
        <PageError error={error} onRetry={reload} />
      ) : !config ? (
        <Skeleton lines={4} card />
      ) : (
        <div className="grid gap-4">
          <section className="glass p-4 sm:p-5">
            <p className="text-[17px] font-bold">{t('shell.appName')}</p>
            <p className="text-[14px] text-muted">
              {version ? t('profile.about.version', { version }) : t('profile.about.versionUnknown')}
            </p>
          </section>
          {s && (
            <section className="glass p-4 sm:p-5" aria-labelledby="about-society">
              <h2 id="about-society" className="text-[17px] font-bold">
                {s.name}
              </h2>
              <dl className="mt-2 grid gap-1.5 text-[14px]">
                {s.contactPhone && (
                  <div className="flex flex-wrap gap-2">
                    <dt className="text-muted">{t('profile.about.phone')}</dt>
                    <dd>
                      <a className="font-semibold underline" href={`tel:${s.contactPhone}`}>
                        {s.contactPhone}
                      </a>
                    </dd>
                  </div>
                )}
                {s.contactEmail && (
                  <div className="flex flex-wrap gap-2">
                    <dt className="text-muted">{t('profile.about.email')}</dt>
                    <dd>
                      <a className="font-semibold underline" href={`mailto:${s.contactEmail}`}>
                        {s.contactEmail}
                      </a>
                    </dd>
                  </div>
                )}
                {s.officeHours && (
                  <div className="flex flex-wrap gap-2">
                    <dt className="text-muted">{t('profile.about.hours')}</dt>
                    <dd>
                      {t('profile.about.hoursValue', {
                        open: s.officeHours.open,
                        close: s.officeHours.close,
                      })}
                    </dd>
                  </div>
                )}
                {!s.contactPhone && !s.contactEmail && !s.officeHours && (
                  <p className="text-muted">{t('profile.about.noContact')}</p>
                )}
              </dl>
            </section>
          )}
          <section className="glass flex flex-wrap gap-x-5 gap-y-2 p-4 text-[14px] font-semibold sm:p-5">
            <a className="underline" href={TERMS_URL} target="_blank" rel="noreferrer">
              {t('profile.about.terms')}
            </a>
            <a className="underline" href={PRIVACY_URL} target="_blank" rel="noreferrer">
              {t('profile.about.privacy')}
            </a>
            <Link className="underline" href={residentHref('/help')}>
              {t('tab.help')}
            </Link>
          </section>
        </div>
      )}
      <div className="mt-6 flex justify-center">
        <AccountActions />
      </div>
    </ProfilePage>
  );
}
