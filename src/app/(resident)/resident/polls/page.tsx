import { MyPollsScreen } from '@/components/governance/me/MyPollsScreen';
import { GOVERNANCE_FEATURE, GOVERNANCE_PERMS } from '@/components/governance/keys';
import { GovernancePlanGate } from '@/components/governance/GovernancePlanGate';

export const metadata = { title: 'Polls and votes' };

/** Spec 11.2 Polls: open and past. */
export default function Page() {
  return (
    <GovernancePlanGate title="Polls" view={GOVERNANCE_PERMS.residentView} feature={GOVERNANCE_FEATURE.polls}>
      <MyPollsScreen />
    </GovernancePlanGate>
  );
}
