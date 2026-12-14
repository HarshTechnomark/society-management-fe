'use client';
/**
 * Frame of every resident Community screen of module 26 (spec 11.1-11.6) inside the module 25 shell: access gate
 * (`resident.community.view` + the area's plan key; Starter → "not in your plan", BR spec 1), the page heading, the
 * segmented control Feed / Events / Market / Groups / Lost and found (only the areas the person may open), and the
 * write banner from `/community/config` (no flat, role not allowed, posting ban until <date>).
 */
import Link from 'next/link';
import type { ReactNode } from 'react';
import { Empty, Skeleton } from '@/components/resident/states/States';
import { Main } from '@/components/common/Main';
import { cx } from '@/components/ui/cx';
import { useT, type MessageKey, type MessageValues } from '@/lib/i18n';
import { residentHref } from '@/lib/resident/routes';
import type { CommunityConfig } from '@/types/community';
import { formatDateTime } from '../format';
import { canSeeResidentArea, useCommunityAccess, useCommunityConfig } from '../hooks';
import { RESIDENT_AREAS, type ResidentArea } from '../keys';

/** The areas `me` may open, in segment order. */
export function useVisibleAreas() {
  const { me, ready } = useCommunityAccess();
  return { ready, areas: RESIDENT_AREAS.filter(a => canSeeResidentArea(me, a.feature)) };
}

/** "You can read but not post until <date>" and friends (spec 11.1); null when the person can write. */
export function writeBlockedText(
  config: CommunityConfig | null,
  t: (k: MessageKey, v?: MessageValues) => string,
) {
  // ROLE_NOT_ALLOWED keeps `canWrite` true (reports, RSVP, ...) but still blocks new posts: show it too (D5)
  if (!config || !config.writeBlockedReason) return null;
  if (config.writeBlockedReason === 'POSTING_RESTRICTED')
    return config.banEndsAt
      ? t('community.banner.banUntil', { date: formatDateTime(config.banEndsAt) })
      : t('community.banner.banOpen');
  return t(`community.banner.${config.writeBlockedReason}` as MessageKey);
}

export function CommunitySegments({ active }: { active: ResidentArea }) {
  const { t } = useT();
  const { areas } = useVisibleAreas();
  if (areas.length < 2) return null;
  return (
    <nav aria-label={t('community.segments')} className="-mx-1 mt-3 overflow-x-auto">
      <ul className="flex min-w-max gap-1.5 px-1">
        {areas.map(a => (
          <li key={a.key}>
            <Link
              href={residentHref(a.path)}
              aria-current={a.key === active ? 'page' : undefined}
              data-testid={`community-segment-${a.key}`}
              className={cx(
                'inline-flex min-h-[36px] items-center rounded-full px-3.5 text-[13.5px] font-semibold',
                a.key === active ? 'bg-navy text-[#FDF8EE]' : 'glass hover:bg-white/80',
              )}
            >
              {t(`community.area.${a.key}` as MessageKey)}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

export function ResidentCommunityFrame({
  area,
  title,
  lead,
  actions,
  segments = true,
  children,
}: {
  area: ResidentArea;
  /** Heading; defaults to the area name. */
  title?: string;
  lead?: string;
  actions?: ReactNode;
  /** Detail and form screens hide the segmented control. */
  segments?: boolean;
  children: ReactNode;
}) {
  const { t } = useT();
  const { me, ready, can } = useCommunityAccess();
  const feature = RESIDENT_AREAS.find(a => a.key === area)!.feature;
  const allowed = canSeeResidentArea(me, feature);
  const { config } = useCommunityConfig(allowed);
  const blocked = writeBlockedText(config, t);
  const back = (
    <Link href={residentHref('/community')} className="font-semibold underline">
      {t('tab.community')}
    </Link>
  );
  return (
    <Main
      className="mx-auto w-full max-w-[1100px] px-4 py-5 sm:px-6 sm:py-8"
      data-testid={`community-${area}`}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-[26px] font-bold tracking-tight max-[700px]:text-[22px]">
            {title ?? t(`community.area.${area}` as MessageKey)}
          </h1>
          {lead && <p className="mt-1 text-[14px] text-muted">{lead}</p>}
        </div>
        {allowed && actions}
      </div>
      {!ready ? (
        <Skeleton lines={4} card className="mt-5" />
      ) : !can('resident.community.view') ? (
        <Empty title={t('community.gate.noAccess')} text={t('community.gate.noAccessText')} action={back} />
      ) : !allowed ? (
        <Empty title={t('community.gate.notInPlan')} text={t('community.gate.notInPlanText')} action={back} />
      ) : (
        <>
          {segments && <CommunitySegments active={area} />}
          {blocked && (
            <p
              role="status"
              data-testid="community-write-blocked"
              className="glass mt-4 px-4 py-3 text-[13.5px]"
            >
              {blocked}
            </p>
          )}
          <div className="mt-5">{children}</div>
        </>
      )}
    </Main>
  );
}
