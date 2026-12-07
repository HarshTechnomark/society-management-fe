'use client';
import type { ReactNode } from 'react';
import { Gate } from '@/components/setup/Gate';
import type { PermissionKey } from '@/constants/permissions';
import { VENDORS_FEATURE, VENDORS_PERMS } from './keys';

/**
 * Like module 20's `StaffPlanGate`: "You do not have access" without `view`, then "Not in your plan" when the plan
 * lacks `feature` (read mode: data stays readable for 90 days after a downgrade, BR-04-18). Defaults fit the vendor
 * pages (`vendors.vendors.view` + `procurement.vendor_master`); PO, asset, scan and resident pages pass their own keys.
 */
export function VendorsPlanGate({
  title = 'Vendors',
  view = VENDORS_PERMS.vendorsView,
  feature = VENDORS_FEATURE.vendorMaster,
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
