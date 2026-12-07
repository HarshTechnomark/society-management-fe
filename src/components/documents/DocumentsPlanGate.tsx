'use client';
import type { ReactNode } from 'react';
import { EmptyState } from '@/components/common/EmptyState';
import { Page } from '@/components/common/PageHead';
import { PlanLocked } from '@/components/subscription/FeatureGate';
import type { PermissionKey } from '@/constants/permissions';
import { useAnyPermission } from '@/hooks/usePermission';
import { useMe } from '@/lib/auth';
import { useReadableFeature } from '@/lib/entitlements';
import { DOCUMENTS_FEATURE, DOCUMENTS_PERMS } from './keys';

/**
 * Like module 22's `GovernancePlanGate`: "You do not have access" without any of the `view` keys, then "Not in your
 * plan" when the plan lacks the feature (read mode: data stays readable for 90 days after a downgrade, BR-04-18).
 * `view` takes several keys for any-of pages (Settings › Documents shows three namespaces, BE README D14); `feature`
 * takes two keys for any-of plans (Packs: handover or audit pack). Defaults fit the library pages.
 */
export function DocumentsPlanGate({
  title = 'Documents',
  view = DOCUMENTS_PERMS.documentsView,
  feature = DOCUMENTS_FEATURE.folderRepository,
  children,
}: {
  title?: string;
  view?: PermissionKey | PermissionKey[];
  feature?: string | readonly [string, string];
  children: ReactNode;
}) {
  const { ready } = useMe();
  const can = useAnyPermission(...(Array.isArray(view) ? view : [view]));
  const [a, b] = typeof feature === 'string' ? [feature, feature] : feature;
  const inPlan = useReadableFeature(a);
  const alsoInPlan = useReadableFeature(b);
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
  if (!inPlan && !alsoInPlan)
    return (
      <Page>
        <PlanLocked title={title.charAt(0).toUpperCase() + title.slice(1)} />
      </Page>
    );
  return <>{children}</>;
}

/** Public pages (verification) have no session: no permission or plan check here; the API checks the plan. */
export function PublicShell({ children }: { children: ReactNode }) {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-[560px] flex-col justify-center p-4">
      {children}
    </main>
  );
}
