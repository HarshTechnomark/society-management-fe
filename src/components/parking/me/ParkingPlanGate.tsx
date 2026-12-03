'use client';
import type { ReactNode } from 'react';
import { Gate } from '@/components/setup/Gate';
import { PERMISSIONS } from '@/constants/permissions';
import { PARKING_FEATURE } from '@/components/parking/waitlist/format';

/** The resident Parking entry needs `parking.vehicle_registry` (spec 19 section 2.2: `/me/parking`, `/me/vehicles`). */
export const PARKING_ME_FEATURE = PARKING_FEATURE.vehicleRegistry;

/**
 * Like module 18's `AmenityPlanGate`: "Not in your plan" for a resident parking route opened directly when the plan
 * has no parking, and no access card without `resident.household.view`. Read mode: data stays readable for 90 days
 * after a downgrade. `feature` overrides the key (the waitlist screen needs `parking.waitlist_fair_lottery`).
 */
export function ParkingPlanGate({
  title = 'Parking',
  feature = PARKING_ME_FEATURE,
  children,
}: {
  title?: string;
  feature?: string;
  children: ReactNode;
}) {
  return (
    <Gate view={PERMISSIONS.resident.household.view} feature={feature} readable title={title}>
      {children}
    </Gate>
  );
}
