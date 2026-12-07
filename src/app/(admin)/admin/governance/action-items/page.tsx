import { ActionItemsScreen } from '@/components/governance/actionItems/ActionItemsScreen';
import { GOVERNANCE_FEATURE, GOVERNANCE_PERMS } from '@/components/governance/keys';
import { GovernancePlanGate } from '@/components/governance/GovernancePlanGate';

export const metadata = { title: 'Action items' };

/** Spec 11.1 Action items (`?open=<id>` from a deep link). */
export default function Page() {
  return (
    <GovernancePlanGate
      title="Action items"
      view={GOVERNANCE_PERMS.meetingsView}
      feature={GOVERNANCE_FEATURE.actionItems}
    >
      <ActionItemsScreen />
    </GovernancePlanGate>
  );
}
