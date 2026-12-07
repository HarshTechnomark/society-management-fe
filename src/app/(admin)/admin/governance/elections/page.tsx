import { ElectionsScreen } from '@/components/governance/elections/ElectionsScreen';
import { GOVERNANCE_FEATURE, GOVERNANCE_PERMS } from '@/components/governance/keys';
import { GovernancePlanGate } from '@/components/governance/GovernancePlanGate';

export const metadata = { title: 'Elections' };

/** Spec 11.1 Elections list. */
export default function Page() {
  return (
    <GovernancePlanGate
      title="Elections"
      view={GOVERNANCE_PERMS.electionsView}
      feature={GOVERNANCE_FEATURE.elections}
    >
      <ElectionsScreen />
    </GovernancePlanGate>
  );
}
