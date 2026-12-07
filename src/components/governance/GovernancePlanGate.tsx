'use client';
import type { ReactNode } from 'react';
import { EmptyState } from '@/components/common/EmptyState';
import { Page } from '@/components/common/PageHead';
import { FeatureGate, PlanLocked } from '@/components/subscription/FeatureGate';
import type { PermissionKey } from '@/constants/permissions';
import { useAnyPermission } from '@/hooks/usePermission';
import { useMe } from '@/lib/auth';
import { GOVERNANCE_FEATURE, GOVERNANCE_PERMS } from './keys';

/**
 * Like module 21's `VendorsPlanGate`: "You do not have access" without any of the `view` keys, then "Not in your
 * plan" when the plan lacks `feature` (read mode: data stays readable for 90 days after a downgrade, BR-04-18).
 * `view` takes several keys for any-of routes of spec 2.1 (the returning officer desk needs
 * `governance.elections.view` alone, BE README D16). Defaults fit the meetings pages.
 */
export function GovernancePlanGate({
  title = 'Meetings',
  view = GOVERNANCE_PERMS.meetingsView,
  feature = GOVERNANCE_FEATURE.meetingScheduler,
  children,
}: {
  title?: string;
  view?: PermissionKey | PermissionKey[];
  feature?: string;
  children: ReactNode;
}) {
  const { ready } = useMe();
  const can = useAnyPermission(...(Array.isArray(view) ? view : [view]));
  if (!ready)
    return (
      <Page>
        <div className="skeleton h-40 w-full" />
      </Page>
    );
  if (!can)
    return (
      <Page>
        <EmptyState
          title="You do not have access"
          text={`Ask your chairman or secretary for access to ${title}.`}
        />
      </Page>
    );
  const heading = title.charAt(0).toUpperCase() + title.slice(1);
  // resident pages (only `resident.*` keys): a resident cannot buy a plan, so no "Compare plans" (browser test bug 19)
  const resident = (Array.isArray(view) ? view : [view]).every(k => k.startsWith('resident.'));
  return (
    <FeatureGate
      feature={feature}
      readable
      title={heading}
      fallback={
        <Page>
          {resident ? (
            <EmptyState title="Not in your plan" text={`Your society's plan does not include ${title}.`} />
          ) : (
            <PlanLocked title={heading} />
          )}
        </Page>
      }
    >
      {children}
    </FeatureGate>
  );
}
