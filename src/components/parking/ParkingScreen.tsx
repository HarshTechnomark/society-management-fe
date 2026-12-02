'use client';
import { useSearchParams } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import { Card, Page, PageHead } from '@/components/common/PageHead';
import { EmptyState } from '@/components/common/EmptyState';
import { Tabs } from '@/components/residents/common';
import { PlanLocked } from '@/components/subscription/FeatureGate';
import { PERMISSIONS } from '@/constants/permissions';
import { useFeature } from '@/hooks/useFeature';
import { usePermission } from '@/hooks/usePermission';
import { useMe } from '@/lib/auth';
import { useReadableFeature } from '@/lib/entitlements';
import type { Slot } from '@/types/parking.slots';
import { AllotmentsTab } from './allotments/AllotmentsTab';
import { PARKING_ADMIN_TABS_C, type ParkingTabEntry } from './hookups.feC';
import { ParkingSettingsTab } from './settings/ParkingSettingsTab';
import { SlotsTab } from './slots/SlotsTab';
import { isTabB, ParkingTabB } from './vehicles/parkingTabsB';
import { WAITLIST_TAB, WaitlistTab } from './waitlist';

/** Every parking route needs one of these Standard keys; without the base one the page is "Not in your plan". */
export const PARKING_FEATURE = 'parking.parking_structure';

export type ParkingTab =
  'slots' | 'allotments' | 'vehicles' | 'stickers' | 'violations' | 'waitlist' | 'guest' | 'settings';

interface TabDef {
  key: ParkingTab;
  label: string;
  /** Permission that shows the tab (spec 2.1). */
  view: string;
  /** Plan feature the tab's GET routes need (spec 2.2, read mode). Settings has none. */
  feature?: string;
}

/** Spec 11.1 tab order. Vehicles/Stickers come from FE-B, Violations/Guest parking from FE-C, Waitlist from FE-D. */
export const PARKING_TABS: TabDef[] = [
  { key: 'slots', label: 'Slots', view: 'parking.slots.view', feature: 'parking.parking_structure' },
  { key: 'allotments', label: 'Allotments', view: 'parking.slots.view', feature: 'parking.slot_allotment' },
  { key: 'vehicles', label: 'Vehicles', view: 'parking.vehicles.view', feature: 'parking.vehicle_registry' },
  {
    key: 'stickers',
    label: 'Stickers',
    view: 'parking.vehicles.view',
    feature: 'parking.stickers_rfid_tags',
  },
  {
    key: 'violations',
    label: 'Violations',
    view: 'parking.violations.view',
    feature: 'parking.parking_fines',
  },
  {
    key: 'waitlist',
    label: 'Waitlist',
    view: 'parking.slots.view',
    feature: 'parking.waitlist_fair_lottery',
  },
  { key: 'guest', label: 'Guest parking', view: 'parking.slots.view', feature: 'parking.visitor_parking' },
  { key: 'settings', label: 'Settings', view: 'parking.slots.view' },
];

/** Violations and Guest parking (FE-C): each component gates itself (permission + plan). */
function TabC({ tab }: { tab: ParkingTabEntry['key'] }) {
  const entry = PARKING_ADMIN_TABS_C.find(t => t.key === tab);
  return entry ? <entry.Component /> : null;
}

/** Shows `children` when the plan has (or keeps read-only) the tab's feature, else the upgrade card. */
function TabPlan({ feature, title, children }: { feature?: string; title: string; children: ReactNode }) {
  const readable = useReadableFeature(feature ?? '');
  if (feature && !readable) return <PlanLocked title={title} />;
  return <>{children}</>;
}

/** Admin › Parking (spec 11.1): a tab per area the member's permissions allow; `?tab=allotments` opens one directly. */
export function ParkingScreen() {
  const P = PERMISSIONS.parking;
  const { ready } = useMe();
  const slotsView = usePermission(P.slots.view);
  const vehiclesView = usePermission(P.vehicles.view);
  const violationsView = usePermission(P.violations.view);
  const slotsCreate = usePermission(P.slots.create);
  const slotsEdit = usePermission(P.slots.edit);
  const slotsDelete = usePermission(P.slots.delete);
  // Reads stay open read-only after a downgrade; writes need the feature in the plan (spec 2.2).
  const inPlan = useReadableFeature(PARKING_FEATURE);
  const structureOn = useFeature('parking.parking_structure');
  const allotOn = useFeature('parking.slot_allotment');
  const chargesRead = useReadableFeature('parking.parking_charges');
  const chargesOn = useFeature('parking.parking_charges');
  const marketplaceOn = useFeature('parking.slot_swap_rental_marketplace');
  const evOn = useFeature('parking.ev_charging');
  const mapOn = useReadableFeature('parking.parking_map');
  const mapWrite = useFeature('parking.parking_map');
  const params = useSearchParams();
  const allowed: Record<string, boolean> = {
    'parking.slots.view': slotsView,
    'parking.vehicles.view': vehiclesView,
    'parking.violations.view': violationsView,
  };
  const tabs = PARKING_TABS.filter(t => allowed[t.view]);
  const asked = params?.get('tab') as ParkingTab | null;
  const [picked, setPicked] = useState<ParkingTab | null>(null);
  const [allotSlot, setAllotSlot] = useState<Slot | null>(null);
  const tab = tabs.find(t => t.key === (picked ?? asked))?.key ?? tabs[0]?.key;
  const def = tabs.find(t => t.key === tab);

  const head = (
    <PageHead title="Parking" sub="Slots, allotments, vehicles, stickers, complaints and the waitlist." />
  );
  if (!ready)
    return (
      <Page>
        {head}
        <div className="skeleton h-40 w-full" />
      </Page>
    );
  if (!inPlan)
    return (
      <Page>
        {head}
        <PlanLocked title="Parking" />
      </Page>
    );
  return (
    <Page>
      {head}
      {!tab || !def ? (
        <Card>
          <EmptyState title="Nothing to show" text="You do not have access to any parking area." />
        </Card>
      ) : (
        <Card>
          <Tabs
            label="Parking"
            tabs={tabs.map(({ key, label }) => ({ key, label }))}
            value={tab}
            onChange={setPicked}
          />
          <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`}>
            <TabPlan feature={def.feature} title={def.label}>
              {tab === 'slots' && (
                <SlotsTab
                  canCreate={slotsCreate && structureOn}
                  canEdit={slotsEdit && structureOn}
                  canDelete={slotsDelete && structureOn}
                  canAllot={slotsEdit && allotOn}
                  plan={{ ev: evOn, map: mapWrite }}
                  mapView={mapOn}
                  onAllot={s => {
                    setAllotSlot(s);
                    setPicked('allotments');
                  }}
                />
              )}
              {tab === 'allotments' && (
                <AllotmentsTab
                  canEdit={slotsEdit && allotOn}
                  charges={chargesRead}
                  chargesWrite={chargesOn}
                  marketplace={marketplaceOn}
                  allotSlot={allotSlot}
                  onAllotHandled={() => setAllotSlot(null)}
                />
              )}
              {isTabB(tab) && <ParkingTabB tab={tab} />}
              {tab === 'violations' && <TabC tab="violations" />}
              {tab === WAITLIST_TAB.key && <WaitlistTab />}
              {tab === 'guest' && <TabC tab="guest" />}
              {tab === 'settings' && <ParkingSettingsTab canEdit={slotsEdit} />}
            </TabPlan>
          </div>
        </Card>
      )}
    </Page>
  );
}
