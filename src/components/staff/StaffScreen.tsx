'use client';
import { useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { Card, Page, PageHead } from '@/components/common/PageHead';
import { EmptyState } from '@/components/common/EmptyState';
import { Tabs } from '@/components/residents/common';
import { PlanLocked } from '@/components/subscription/FeatureGate';
import { useMe } from '@/lib/auth';
import { AttendanceTab } from './attendance/AttendanceTab';
import { DomesticHelpTab } from './helps/DomesticHelpTab';
import { useStaffCaps, type StaffCaps } from './hooks';
import { LeaveTab } from './leave/LeaveTab';
import { SocietyStaffTab } from './people/SocietyStaffTab';
import { StaffHead } from './people/StaffHead';
import { ReviewsTab } from './reviews/ReviewsTab';
import { RosterTab } from './roster/RosterTab';
import { VerificationsTab } from './verifications/VerificationsTab';

export type StaffTab = 'staff' | 'help' | 'roster' | 'attendance' | 'leave' | 'verifications' | 'reviews';

interface TabDef {
  key: StaffTab;
  label: string;
  /** Shown with its permission and feature (spec 11.1 "Tabs are shown only with their permission and feature"). */
  show: (c: StaffCaps) => boolean;
}

/**
 * Spec 11.1 tab order. `?tab=<key>` opens one directly (notification deep links use it). Each tab component is
 * owned by one screen part (FE-A people / verifications, FE-B helps / reviews, FE-C roster / attendance / leave)
 * and replaces its placeholder file; the shell already checked the tab's permission and plan (`useStaffCaps`).
 */
export const STAFF_TABS: TabDef[] = [
  { key: 'staff', label: 'Society staff', show: c => c.staff.read },
  { key: 'help', label: 'Domestic help', show: c => c.help.read },
  { key: 'roster', label: 'Roster', show: c => c.roster.read },
  { key: 'attendance', label: 'Attendance', show: c => c.attendance.read },
  { key: 'leave', label: 'Leave', show: c => c.leave.read },
  { key: 'verifications', label: 'Verifications', show: c => c.verifications.read },
  { key: 'reviews', label: 'Reviews', show: c => c.reviews.read },
];

const PANELS: Record<StaffTab, () => React.JSX.Element> = {
  staff: SocietyStaffTab,
  help: DomesticHelpTab,
  roster: RosterTab,
  attendance: AttendanceTab,
  leave: LeaveTab,
  verifications: VerificationsTab,
  reviews: ReviewsTab,
};

/** Admin › Staff (spec 11.1): a tab per area the member's permissions and plan allow. */
export function StaffScreen() {
  const { ready } = useMe();
  const caps = useStaffCaps();
  const params = useSearchParams();
  const tabs = STAFF_TABS.filter(t => t.show(caps));
  const asked = params?.get('tab') as StaffTab | null;
  const [picked, setPicked] = useState<StaffTab | null>(null);
  const tab = tabs.find(t => t.key === (picked ?? asked))?.key ?? tabs[0]?.key;

  const head = <PageHead title="Staff" sub="Society staff, domestic help, roster, attendance and leave." />;
  if (!ready)
    return (
      <Page>
        {head}
        <div className="skeleton h-40 w-full" />
      </Page>
    );
  if (!caps.inPlan)
    return (
      <Page>
        {head}
        <PlanLocked title="Staff" />
      </Page>
    );
  const Panel = tab ? PANELS[tab] : null;
  return (
    <Page>
      <StaffHead />
      {!tab || !Panel ? (
        <Card>
          <EmptyState title="Nothing to show" text="You do not have access to any staff area." />
        </Card>
      ) : (
        <Card>
          <Tabs
            label="Staff"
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
