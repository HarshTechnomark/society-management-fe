'use client';
import { useSyncExternalStore } from 'react';
import { useT } from '@/lib/i18n';
import { storageBlocked } from '@/lib/resident/pwa/install';
import { InstallCard } from './InstallCard';
import { PushCard } from './PushPrompt';

const noop = () => () => {};

/**
 * Profile › Install (spec 25 section 11.10, route `/profile/install`): install steps for this device and its status,
 * gate alerts on this device, and what works offline. Needs no API call, so it works offline. With storage blocked
 * (private window) a one-line notice replaces the install and offline parts (spec 14).
 */
export function InstallScreen() {
  const { t } = useT();
  const blocked = useSyncExternalStore(noop, storageBlocked, () => false);
  return (
    <div className="mx-auto flex max-w-[640px] flex-col gap-4 px-3 py-5">
      <h1 className="text-[1.6rem] font-bold tracking-tight">{t('install.title')}</h1>
      {blocked ? (
        <p role="note" className="glass p-4 text-[0.9rem]">
          {t('install.storageBlocked')}
        </p>
      ) : (
        <>
          <InstallCard />
          <section aria-labelledby="install-offline-title" className="glass flex flex-col gap-2 p-5">
            <h2 id="install-offline-title" className="text-[1.05rem] font-bold">
              {t('install.offline.title')}
            </h2>
            <p className="text-[0.9rem] text-muted">{t('install.offline.text')}</p>
          </section>
        </>
      )}
      <PushCard />
    </div>
  );
}
