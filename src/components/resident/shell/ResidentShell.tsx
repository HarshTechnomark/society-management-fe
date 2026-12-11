'use client';
import { usePathname } from 'next/navigation';
import { useEffect, type ReactNode } from 'react';
import { MainLandmarkProvider } from '@/components/common/Main';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { useMe } from '@/lib/auth';
import { useT } from '@/lib/i18n';
import { appConfigOlderThan, loadAppConfig, useAppConfig } from '@/lib/resident/appConfig';
import { visibleTabs } from '@/lib/resident/features';
import { usePreferences } from '@/lib/resident/preferences';
import { switchSociety, useActiveUnit } from '@/lib/resident/units';
import { ensureActiveSociety } from '@/lib/societyAutoPick';
import { Skeleton, PageError } from '../states/States';
import { ClosurePage, OfflineBanner, SocietyBanner } from '../states/Banners';
import { OutboxChips } from '../pwa/OutboxChips';
import { PwaProvider } from '../pwa/PwaProvider';
import { AccountActions } from './AccountActions';
import { ResidentHeader } from './ResidentHeader';
import { Sidebar } from './Sidebar';
import { TabBar } from './TabBar';
import { PER_FLAT_TABS, innerPath, tabOf } from './tabs';

/** Desktop from 1001 px (spec 11.1: phone ≤ 1000 px). */
export const DESKTOP_QUERY = '(min-width: 1001px)';
const FIVE_MINUTES = 5 * 60_000;

/**
 * The resident app frame (spec 25 sections 11.1, 11.3, 11.13): persistent header, phone tab bar or desktop sidebar,
 * the suspended / offline banners and, for a closed society, only the closure page. Tabs come from `app-config`
 * (permissions and plan, never role names). Per-flat tabs remount when the active flat changes (BR-25-10) and every
 * screen remounts after a society switch, so no screen keeps the old society's data (11.12).
 */
export function ResidentShell({ children }: { children: ReactNode }) {
  const { t } = useT();
  const { me } = useMe();
  const { config, error, reload } = useAppConfig();
  usePreferences(); // language, text size, theme
  const { activeUnitId } = useActiveUnit();
  const desktop = useMediaQuery(DESKTOP_QUERY);
  const path = usePathname();
  const tab = tabOf(path);
  const tabs = visibleTabs(config);

  // A session without a society (right after accepting an invitation) picks the only or last-used one.
  const userId = me?.user.id;
  const noSociety = !!me && !me.activeSocietyId;
  useEffect(() => {
    if (userId && noSociety) void ensureActiveSociety({ switcher: switchSociety, fresh: true });
  }, [userId, noSociety]);

  // 8.2: refetch after 5 minutes hidden
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible' && appConfigOlderThan(FIVE_MINUTES))
        void loadAppConfig(true);
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, []);

  const closed = config?.society?.status === 'CLOSED';
  // BR-25-30: a closed society keeps only the closure page, the personal data export (Profile › Privacy) and logout
  const closedAllowed = innerPath(path) === '/profile/privacy';
  const scope = `${me?.activeSocietyId ?? 'none'}:${PER_FLAT_TABS.includes(tab) ? (activeUnitId ?? '') : ''}`;

  let body: ReactNode;
  if (!config && !error) body = <Skeleton lines={6} card className="mx-auto mt-6 max-w-[640px]" />;
  else if (!config) body = <PageError error={error} onRetry={reload} />;
  else if (closed && !closedAllowed) body = <ClosurePage emergency={config.emergencyNumbers.national} />;
  else body = <div key={scope}>{children}</div>;

  const header = <ResidentHeader config={config} sos={!closed && tabs.includes('HELP')} />;
  const main = (
    <main
      id="resident-main"
      tabIndex={-1}
      className="mx-auto w-full max-w-[960px] px-0 pb-28 outline-none min-[1001px]:pb-10"
    >
      {tab === 'HELP' && config && !closed && (
        <div className="px-3">
          <OutboxChips kinds={['TICKET', 'BUILDING_ISSUE']} />
        </div>
      )}
      <MainLandmarkProvider>{body}</MainLandmarkProvider>
    </main>
  );

  return (
    <div className="min-h-screen" aria-busy={config ? undefined : true}>
      <a
        href="#resident-main"
        className="sr-only-focusable fixed left-2 top-2 z-50 inline-flex min-h-[44px] items-center rounded-full bg-navy px-4 text-white"
      >
        {t('shell.skipToContent')}
      </a>
      {desktop ? (
        <div className="flex">
          <Sidebar tabs={tabs} active={tab} footer={<AccountActions />} />
          <div className="min-w-0 flex-1">
            {header}
            <SocietyBanner banner={config?.banner ?? null} />
            <OfflineBanner />
            {main}
          </div>
        </div>
      ) : (
        <>
          {header}
          <SocietyBanner banner={config?.banner ?? null} />
          <OfflineBanner />
          {main}
          <TabBar tabs={tabs} active={tab} />
        </>
      )}
      <PwaProvider />
    </div>
  );
}
