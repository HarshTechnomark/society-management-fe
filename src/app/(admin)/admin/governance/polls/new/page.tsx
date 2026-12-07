import { PollEditorScreen } from '@/components/governance/polls/PollEditorScreen';
import { GOVERNANCE_FEATURE, GOVERNANCE_PERMS } from '@/components/governance/keys';
import { GovernancePlanGate } from '@/components/governance/GovernancePlanGate';

export const metadata = { title: 'New poll' };

/** Spec 11.1 poll create wizard (POST /polls). */
export default function Page() {
  return (
    <GovernancePlanGate title="Polls" view={GOVERNANCE_PERMS.pollsCreate} feature={GOVERNANCE_FEATURE.polls}>
      <PollEditorScreen />
    </GovernancePlanGate>
  );
}
