'use client';
/**
 * Admin › Community (spec 11.8-11.13) frame, like the module 22-24 admin areas: access gate per section (its view key,
 * then its plan key with read mode), page heading, the section tabs the member may open, and the header count chips
 * from `GET /community/admin/summary` (polled every 30 s: the live badge of 11.8, no socket client yet).
 */
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, type ReactNode } from 'react';
import { EmptyState } from '@/components/common/EmptyState';
import { Page, PageHead } from '@/components/common/PageHead';
import { PlanLocked } from '@/components/subscription/FeatureGate';
import { Chip } from '@/components/ui/Chip';
import { cx } from '@/components/ui/cx';
import { hasPermission } from '@/hooks/usePermission';
import { useLoad } from '@/hooks/useLoad';
import { useT, type MessageKey } from '@/lib/i18n';
import { communityAdminService } from '@/services/community/admin.service';
import { pendingTotal } from '@/services/community/mappers';
import type { Me } from '@/types/auth';
import { communityReadable, useCommunityAccess, useCommunityPolling } from '../hooks';
import { ADMIN_SECTIONS, COMMUNITY_PERMS, type AdminSection } from '../keys';

type Section = (typeof ADMIN_SECTIONS)[number];

const canOpen = (me: Me | null, s: Section) =>
  !!me && s.keys.some(k => hasPermission(me, k)) && communityReadable(s.feature);

/** The sections `me` may open, in tab order. */
export function visibleAdminSections(me: Me | null): Section[] {
  return ADMIN_SECTIONS.filter(s => canOpen(me, s));
}

/** Header chips: open reports and waiting approvals (only with `community.posts.view`). */
export function SummaryChips() {
  const { t } = useT();
  const { data, reload } = useLoad(() => communityAdminService.summaryQuiet(), null);
  useCommunityPolling(
    useCallback(() => reload(), [reload]),
    !!data,
  );
  if (!data) return null;
  const waiting = pendingTotal(data);
  return (
    <div className="flex flex-wrap gap-1.5" data-testid="community-summary">
      <Chip tone={data.openReportTargets ? 'bad' : 'neutral'}>
        {t('community.admin.summary.reports', { count: data.openReportTargets })}
      </Chip>
      <Chip tone={waiting ? 'warn' : 'neutral'}>
        {t('community.admin.summary.waiting', { count: waiting })}
      </Chip>
      {data.activeBans > 0 && <Chip>{t('community.admin.summary.bans', { count: data.activeBans })}</Chip>}
    </div>
  );
}

export function AdminCommunityFrame({
  section,
  actions,
  children,
}: {
  section: AdminSection;
  actions?: ReactNode;
  children: ReactNode;
}) {
  const { t } = useT();
  const { me, ready } = useCommunityAccess();
  const current = ADMIN_SECTIONS.find(s => s.key === section)!;
  const tabs = visibleAdminSections(me);
  const title = t(`community.admin.section.${section}` as MessageKey);
  const head = (
    <PageHead
      title={t('community.admin.title')}
      sub={t('community.admin.lead')}
      actions={
        <>
          {me && hasPermission(me, COMMUNITY_PERMS.postsView) && communityReadable(current.feature) && (
            <SummaryChips />
          )}
          {actions}
        </>
      }
    />
  );
  if (!ready)
    return (
      <Page>
        {head}
        <div className="skeleton h-40 w-full" />
      </Page>
    );
  if (!me || !current.keys.some(k => hasPermission(me, k)))
    return (
      <Page>
        {head}
        <EmptyState
          title={t('community.gate.noAccess')}
          text={t('community.admin.noAccessText', { area: title })}
        />
      </Page>
    );
  if (!communityReadable(current.feature))
    return (
      <Page>
        {head}
        <PlanLocked title={title} />
      </Page>
    );
  return (
    <Page>
      {head}
      {tabs.length > 1 && (
        <nav aria-label={t('community.admin.tabs')} className="mb-5 overflow-x-auto">
          <ul className="flex min-w-max gap-1.5">
            {tabs.map(s => (
              <li key={s.key}>
                <Link
                  href={s.href}
                  aria-current={s.key === section ? 'page' : undefined}
                  data-testid={`community-tab-${s.key}`}
                  className={cx(
                    'inline-flex min-h-[36px] items-center rounded-full px-3.5 text-[13.5px] font-semibold',
                    s.key === section ? 'bg-navy text-[#FDF8EE]' : 'glass hover:bg-white/80',
                  )}
                >
                  {t(`community.admin.section.${s.key}` as MessageKey)}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      )}
      <h2 className="sr-only">{title}</h2>
      {children}
    </Page>
  );
}

/**
 * Renders a section screen only when the member may open it (view key, plan key or read mode). Otherwise the frame
 * alone shows the loading, "no access" or plan state, so the screen's own list calls never run (no 403 / 402 noise).
 */
export function AdminSectionGate({ section, children }: { section: AdminSection; children: ReactNode }) {
  const { me, ready } = useCommunityAccess();
  const current = ADMIN_SECTIONS.find(s => s.key === section)!;
  if (ready && canOpen(me, current)) return <>{children}</>;
  return <AdminCommunityFrame section={section}>{null}</AdminCommunityFrame>;
}

/** `/admin/community`: opens the first section the member may see. */
export function AdminCommunityIndex() {
  const { t } = useT();
  const { me, ready } = useCommunityAccess();
  const router = useRouter();
  const first = visibleAdminSections(me)[0]?.href ?? null;
  useEffect(() => {
    if (ready && first) router.replace(first);
  }, [ready, first, router]);
  const head = <PageHead title={t('community.admin.title')} sub={t('community.admin.lead')} />;
  if (!ready || first)
    return (
      <Page>
        {head}
        <div className="skeleton h-40 w-full" />
      </Page>
    );
  const anyKey =
    !!me && [COMMUNITY_PERMS.postsView, COMMUNITY_PERMS.eventsView].some(k => hasPermission(me, k));
  return (
    <Page>
      {head}
      {anyKey ? (
        <PlanLocked title={t('community.admin.title')} />
      ) : (
        <EmptyState title={t('community.gate.noAccess')} text={t('community.admin.noAccessAny')} />
      )}
    </Page>
  );
}
