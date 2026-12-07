import { ElectionEditorScreen } from '@/components/governance/elections/ElectionEditorScreen';
import { GOVERNANCE_FEATURE, GOVERNANCE_PERMS } from '@/components/governance/keys';
import { GovernancePlanGate } from '@/components/governance/GovernancePlanGate';

export const metadata = { title: 'New election' };

/** Spec 11.1 election wizard (POST /elections). */
export default function Page() {
  return (
    <GovernancePlanGate
      title="Elections"
      view={GOVERNANCE_PERMS.electionsCreate}
      feature={GOVERNANCE_FEATURE.elections}
    >
      <ElectionEditorScreen />
    </GovernancePlanGate>
  );
}
