import { GovernanceHomeScreen } from '@/components/governance/me/GovernanceHomeScreen';
import { GOVERNANCE_FEATURE, GOVERNANCE_PERMS } from '@/components/governance/keys';
import { GovernancePlanGate } from '@/components/governance/GovernancePlanGate';

export const metadata = { title: 'Governance' };

/** Spec 11.2 Governance home (8.8). */
export default function Page() {
  return (
    <GovernancePlanGate
      title="Governance"
      view={GOVERNANCE_PERMS.residentView}
      feature={GOVERNANCE_FEATURE.timeline}
    >
      <GovernanceHomeScreen />
    </GovernancePlanGate>
  );
}
