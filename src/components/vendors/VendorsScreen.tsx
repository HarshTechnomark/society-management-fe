'use client';
import { useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { Card, Page, PageHead } from '@/components/common/PageHead';
import { EmptyState } from '@/components/common/EmptyState';
import { Tabs } from '@/components/residents/common';
import { PlanLocked } from '@/components/subscription/FeatureGate';
import { useMe } from '@/lib/auth';
import { BillsTab } from './bills/BillsTab';
import { ContractsTab } from './contracts/ContractsTab';
import { useVendorsCaps, type VendorsCaps } from './hooks';
import { PurchaseOrdersTab } from './orders/PurchaseOrdersTab';
import { VendorsTab } from './vendor/VendorsTab';

export type VendorsTabKey = 'vendors' | 'contracts' | 'purchase-orders' | 'bills';

interface TabDef<K extends string, C> {
  key: K;
  label: string;
  /** Shown with its permission and feature (spec 11 "buttons hidden without permission or plan"). */
  show: (c: C) => boolean;
}

/**
 * Spec 11 S1 tab order: Vendors · Contracts · Purchase orders · Bills. `?tab=<key>` opens one directly (deep links
 * and the `/admin/vendors/contracts` style redirects use it). Each tab component is owned by one screen part (A
 * vendors / contracts, B purchase orders / bills) and replaces its placeholder file.
 */
export const VENDORS_TABS: TabDef<VendorsTabKey, VendorsCaps>[] = [
  { key: 'vendors', label: 'Vendors', show: c => c.vendors.read },
  { key: 'contracts', label: 'Contracts', show: c => c.contracts.read },
  { key: 'purchase-orders', label: 'Purchase orders', show: c => c.po.read },
  { key: 'bills', label: 'Bills', show: c => c.bills.read },
];

const PANELS: Record<VendorsTabKey, () => React.JSX.Element> = {
  vendors: VendorsTab,
  contracts: ContractsTab,
  'purchase-orders': PurchaseOrdersTab,
  bills: BillsTab,
};

/** Admin › Vendors (spec 11 S1): a tab per area the member's permissions and plan allow. */
export function VendorsScreen() {
  const { ready } = useMe();
  const caps = useVendorsCaps();
  const params = useSearchParams();
  const tabs = VENDORS_TABS.filter(t => t.show(caps));
  const asked = params?.get('tab') as VendorsTabKey | null;
  const [picked, setPicked] = useState<VendorsTabKey | null>(null);
  const tab = tabs.find(t => t.key === (picked ?? asked))?.key ?? tabs[0]?.key;

  const head = (
    <PageHead title="Vendors" sub="Vendors, contracts and AMCs, purchase orders and vendor bills." />
  );
  if (!ready)
    return (
      <Page>
        {head}
        <div className="skeleton h-40 w-full" />
      </Page>
    );
  if (!caps.vendorsInPlan)
    return (
      <Page>
        {head}
        <PlanLocked title="Vendors" />
      </Page>
    );
  const Panel = tab ? PANELS[tab] : null;
  return (
    <Page>
      {head}
      {!tab || !Panel ? (
        <Card>
          <EmptyState title="Nothing to show" text="You do not have access to any vendor area." />
        </Card>
      ) : (
        <Card>
          <Tabs
            label="Vendors"
            tabs={tabs.map(({ key, label }) => ({ key, label }))}
            value={tab}
            onChange={setPicked}
          />
          <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`}>
            <Panel />
          </div>
        </Card>
      )}
    </Page>
  );
}
