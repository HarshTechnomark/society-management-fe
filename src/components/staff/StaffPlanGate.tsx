'use client';
import type { ReactNode } from 'react';
import { Gate } from '@/components/setup/Gate';
import type { PermissionKey } from '@/constants/permissions';
import { STAFF_FEATURE, STAFF_PERMS } from './format';

/**
 * Like module 19's `ParkingPlanGate`: "You do not have access" without `view`, then "Not in your plan" when the
 * plan lacks `feature` (read mode: data stays readable after a downgrade). Defaults fit the resident Daily help
 * pages (`resident.household.view` + `staff.multi_flat_help_linking`); gate and work pages pass their own keys.
 */
export function StaffPlanGate({
  title = 'Daily help',
  view = STAFF_PERMS.residentView,
  feature = STAFF_FEATURE.multiFlatLinking,
  children,
}: {
  title?: string;
  view?: PermissionKey;
  feature?: string;
  children: ReactNode;
}) {
  return (
    <Gate view={view} feature={feature} readable title={title}>
      {children}
    </Gate>
  );
}
