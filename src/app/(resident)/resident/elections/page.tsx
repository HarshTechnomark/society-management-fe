import { MyElectionsScreen } from '@/components/governance/me/MyElectionsScreen';
import { GOVERNANCE_FEATURE, GOVERNANCE_PERMS } from '@/components/governance/keys';
import { GovernancePlanGate } from '@/components/governance/GovernancePlanGate';

export const metadata = { title: 'Elections' };

/** Spec 11.2 Elections. */
export default function Page() {
  return (
    <GovernancePlanGate
      title="Elections"
      view={GOVERNANCE_PERMS.residentView}
      feature={GOVERNANCE_FEATURE.elections}
    >
      <MyElectionsScreen />
    </GovernancePlanGate>
  );
}
