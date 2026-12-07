'use client';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { EmptyState } from '@/components/common/EmptyState';
import { Card, Page, PageHead } from '@/components/common/PageHead';
import { PlanLocked } from '@/components/subscription/FeatureGate';
import { useMe } from '@/lib/auth';
import { useGovernanceCaps, type GovernanceCaps } from './hooks';

/** Spec 11.1 More › Governance areas in menu order; each shows with its permission and plan. */
export const GOVERNANCE_AREAS: { href: string; label: string; show: (c: GovernanceCaps) => boolean }[] = [
  { href: '/admin/governance/meetings', label: 'Meetings', show: c => c.meetings.read },
  { href: '/admin/governance/polls', label: 'Polls', show: c => c.polls.read },
  { href: '/admin/governance/elections', label: 'Elections', show: c => c.elections.read },
  { href: '/admin/governance/resolutions', label: 'Resolutions', show: c => c.resolutions.read },
  { href: '/admin/governance/action-items', label: 'Action items', show: c => c.actionItems.read },
];

/** `/admin/governance`: opens the first area the member may see. */
export function GovernanceIndex() {
  const { ready } = useMe();
  const caps = useGovernanceCaps();
  const router = useRouter();
  const first = GOVERNANCE_AREAS.find(a => a.show(caps))?.href ?? null;
  useEffect(() => {
    if (ready && first) router.replace(first);
  }, [ready, first, router]);
  const head = <PageHead title="Governance" sub="Meetings, resolutions, polls and elections." />;
  if (!ready || first)
    return (
      <Page>
        {head}
        <div className="skeleton h-40 w-full" />
      </Page>
    );
  return (
    <Page>
      {head}
      {caps.inPlan ? (
        <Card>
          <EmptyState title="Nothing to show" text="You do not have access to any governance area." />
        </Card>
      ) : (
        <PlanLocked title="Governance" />
      )}
    </Page>
  );
}
