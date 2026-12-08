'use client';
import type { ReactNode } from 'react';
import { EmptyState } from '@/components/common/EmptyState';
import { Page } from '@/components/common/PageHead';
import { PlanLocked } from '@/components/subscription/FeatureGate';
import type { PermissionKey } from '@/constants/permissions';
import { usePermission } from '@/hooks/usePermission';
import { useMe } from '@/lib/auth';
import { useReadableFeature } from '@/lib/entitlements';
import { REPORT_SET_FEATURES, REPORTS_PERMS } from './keys';

/**
 * Like module 23's `DocumentsPlanGate`: "You do not have access" without every key in `view` (all-of: Checks needs
 * `reports.reports.view` and `finance.accounts.view`), then "Not in your plan" when the plan lacks every key in
 * `feature` (any-of, read mode). `feature={null}` skips the plan check (Today is always on). Defaults fit the hub:
 * `reports.reports.view` + any report set.
 */
export function ReportsPlanGate({
  title = 'Reports',
  view = REPORTS_PERMS.reportsView,
  feature = REPORT_SET_FEATURES,
  children,
}: {
  title?: string;
  view?: PermissionKey | readonly PermissionKey[];
  feature?: string | readonly string[] | null;
  children: ReactNode;
}) {
  const { ready } = useMe();
  const keys = typeof view === 'string' ? [view] : view;
  const features = feature === null ? [] : typeof feature === 'string' ? [feature] : feature;
  const can = useAll(keys);
  const inPlan = useAny(features);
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
  if (features.length && !inPlan)
    return (
      <Page>
        <PlanLocked title={title.charAt(0).toUpperCase() + title.slice(1)} />
      </Page>
    );
  return <>{children}</>;
}

/** Hooks in a fixed number per render: at most 3 keys each (the gate never takes more). */
function useAll(keys: readonly PermissionKey[]) {
  const a = usePermission(keys[0] ?? REPORTS_PERMS.todayView);
  const b = usePermission(keys[1] ?? keys[0] ?? REPORTS_PERMS.todayView);
  const c = usePermission(keys[2] ?? keys[0] ?? REPORTS_PERMS.todayView);
  return a && b && c;
}
function useAny(features: readonly string[]) {
  const a = useReadableFeature(features[0] ?? '');
  const b = useReadableFeature(features[1] ?? features[0] ?? '');
  const c = useReadableFeature(features[2] ?? features[0] ?? '');
  return a || b || c;
}
