'use client';
import { useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { Card, Page, PageHead } from '@/components/common/PageHead';
import { EmptyState } from '@/components/common/EmptyState';
import { Tabs } from '@/components/residents/common';
import { PlanLocked } from '@/components/subscription/FeatureGate';
import { useMe } from '@/lib/auth';
import { AssetsTab } from './assets/AssetsTab';
import { useVendorsCaps, type VendorsCaps } from './hooks';
import { MaintenanceTab } from './maintenance/MaintenanceTab';
import { MetersTab } from './meters/MetersTab';
import { WorkOrdersTab } from './workOrders/WorkOrdersTab';

export type AssetsTabKey = 'assets' | 'maintenance' | 'work-orders' | 'meters';

/**
 * Spec 11 S8, S10, S11, S13 as tabs of Admin › Assets. `?tab=<key>` opens one directly. Meters show on a Standard
 * plan with metered billing too (BR-21-60). Part C owns assets / maintenance / work orders, part D meters.
 */
export const ASSETS_TABS: { key: AssetsTabKey; label: string; show: (c: VendorsCaps) => boolean }[] = [
  { key: 'assets', label: 'Assets', show: c => c.assets.read },
  { key: 'maintenance', label: 'Maintenance', show: c => c.schedules.read },
  { key: 'work-orders', label: 'Work orders', show: c => c.workOrders.read },
  { key: 'meters', label: 'Meters', show: c => c.meters.read },
];

const PANELS: Record<AssetsTabKey, () => React.JSX.Element> = {
  assets: AssetsTab,
  maintenance: MaintenanceTab,
  'work-orders': WorkOrdersTab,
  meters: MetersTab,
};

/** Admin › Assets: the asset register, maintenance plans, work orders and meters the member may see. */
export function AssetsScreen() {
  const { ready } = useMe();
  const caps = useVendorsCaps();
  const params = useSearchParams();
  const tabs = ASSETS_TABS.filter(t => t.show(caps));
  const asked = params?.get('tab') as AssetsTabKey | null;
  const [picked, setPicked] = useState<AssetsTabKey | null>(null);
  const tab = tabs.find(t => t.key === (picked ?? asked))?.key ?? tabs[0]?.key;

  const head = (
    <PageHead title="Assets" sub="Asset register, preventive maintenance, work orders and meter readings." />
  );
  if (!ready)
    return (
      <Page>
        {head}
        <div className="skeleton h-40 w-full" />
      </Page>
    );
  if (!caps.assetsInPlan)
    return (
      <Page>
        {head}
        <PlanLocked title="Assets" />
      </Page>
    );
  const Panel = tab ? PANELS[tab] : null;
  return (
    <Page>
      {head}
      {!tab || !Panel ? (
        <Card>
          <EmptyState title="Nothing to show" text="You do not have access to any asset area." />
        </Card>
      ) : (
        <Card>
          <Tabs
            label="Assets"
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
