'use client';
import type { ReactNode } from 'react';
import { buttonClasses } from '@/components/ui/Button';
import { useFeature } from '@/hooks/useFeature';
import { usePermission } from '@/hooks/usePermission';
import { PERMISSIONS } from '@/constants/permissions';
import { useMe } from '@/lib/auth';
import { useReadableFeature } from '@/lib/entitlements';
import { SUBSCRIPTION_PATH } from './planLock';

/**
 * What a locked area shows: a prompt with **See plans** for holders of `settings.subscription.view` in the admin app.
 * Residents (and guards, staff) never see an upgrade prompt: the resident app says "Not available in your society's
 * plan" with no button, even for a committee member who could buy plans in the admin app (module 25 browser test).
 */
export function PlanLocked({ title }: { title?: string }) {
  const canSee = usePermission(PERMISSIONS.settings.subscription.view);
  const { me } = useMe(false);
  const app = me?.session.clientApp;
  const upgrade = canSee && app !== 'RESIDENT' && app !== 'GATE' && app !== 'WORK';
  const resident = app === 'RESIDENT';
  return (
    <div role="status" className="glass flex flex-col items-center gap-2 p-6 text-center">
      <h2 className="text-[17px] font-bold">
        {upgrade
          ? 'Not in your plan'
          : resident
            ? "Not available in your society's plan"
            : 'Not available in your plan'}
      </h2>
      <p className="max-w-sm text-[14px] text-muted">
        {upgrade
          ? `${title ?? 'This feature'} is not part of your current plan. Compare plans to unlock it.`
          : resident
            ? `${title ?? 'This feature'} is not part of your society's plan.`
            : `${title ?? 'This feature'} is not available in your plan.`}
      </p>
      {upgrade && (
        <a href={SUBSCRIPTION_PATH} className={buttonClasses('primary', 'sm')}>
          See plans
        </a>
      )}
    </div>
  );
}

/**
 * Renders `children` when the plan includes `feature`; otherwise `fallback` (default: the locked prompt). With
 * `readable`, a feature kept read-only after a downgrade also passes (lists and details still work).
 */
export function FeatureGate({
  feature,
  title,
  fallback,
  readable = false,
  children,
}: {
  feature: string;
  title?: string;
  fallback?: ReactNode;
  readable?: boolean;
  children: ReactNode;
}) {
  const inPlan = useFeature(feature);
  const canRead = useReadableFeature(feature);
  const on = readable ? canRead : inPlan;
  const { ready } = useMe();
  if (!ready) return null;
  if (on) return <>{children}</>;
  return <>{fallback ?? <PlanLocked title={title} />}</>;
}
