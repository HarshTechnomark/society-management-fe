'use client';
import type { ReactNode } from 'react';
import { Page } from '@/components/common/PageHead';
import { FeatureGate, PlanLocked } from '@/components/subscription/FeatureGate';

/**
 * Every amenities route needs this key (spec 18 section 2.2, Standard plan). Read mode: after a downgrade module
 * 04 keeps lists and details for 90 days, so a read-only feature still opens the screens.
 */
export const AMENITY_FEATURE = 'amenities.amenity_catalogue';

/** "Not in your plan" for a resident amenities route opened directly when the plan has no amenities. */
export function AmenityPlanGate({ title = 'Amenities', children }: { title?: string; children: ReactNode }) {
  return (
    <FeatureGate
      feature={AMENITY_FEATURE}
      readable
      title={title}
      fallback={
        <Page>
          <PlanLocked title={title} />
        </Page>
      }
    >
      {children}
    </FeatureGate>
  );
}
