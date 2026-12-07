import { ResolutionsScreen } from '@/components/governance/resolutions/ResolutionsScreen';
import { GOVERNANCE_FEATURE, GOVERNANCE_PERMS } from '@/components/governance/keys';
import { GovernancePlanGate } from '@/components/governance/GovernancePlanGate';

export const metadata = { title: 'Resolutions' };

/** Spec 11.1 Resolutions register across meetings (`?open=<id>` from a deep link). */
export default function Page() {
  return (
    <GovernancePlanGate
      title="Resolutions"
      view={GOVERNANCE_PERMS.meetingsView}
      feature={GOVERNANCE_FEATURE.resolutions}
    >
      <ResolutionsScreen />
    </GovernancePlanGate>
  );
}
