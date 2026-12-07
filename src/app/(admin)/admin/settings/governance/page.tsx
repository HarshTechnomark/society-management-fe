import { GovernanceSettingsScreen } from '@/components/governance/settings/GovernanceSettingsScreen';
import { GOVERNANCE_FEATURE, GOVERNANCE_PERMS } from '@/components/governance/keys';
import { GovernancePlanGate } from '@/components/governance/GovernancePlanGate';

export const metadata = { title: 'Governance settings' };

/** Spec 11.1 Settings › Governance: module 08 namespace `governance` (7.11); edit needs `governance.meetings.approve`. */
export default function Page() {
  return (
    <GovernancePlanGate
      title="Governance settings"
      view={GOVERNANCE_PERMS.meetingsView}
      feature={GOVERNANCE_FEATURE.meetingScheduler}
    >
      <GovernanceSettingsScreen />
    </GovernancePlanGate>
  );
}
