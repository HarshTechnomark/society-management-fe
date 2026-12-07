import { PollsScreen } from '@/components/governance/polls/PollsScreen';
import { GOVERNANCE_FEATURE, GOVERNANCE_PERMS } from '@/components/governance/keys';
import { GovernancePlanGate } from '@/components/governance/GovernancePlanGate';

export const metadata = { title: 'Polls' };

/** Spec 11.1 Polls list. */
export default function Page() {
  return (
    <GovernancePlanGate title="Polls" view={GOVERNANCE_PERMS.pollsView} feature={GOVERNANCE_FEATURE.polls}>
      <PollsScreen />
    </GovernancePlanGate>
  );
}
