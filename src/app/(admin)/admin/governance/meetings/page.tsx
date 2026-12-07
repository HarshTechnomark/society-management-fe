import { MeetingsScreen } from '@/components/governance/meetings/MeetingsScreen';
import { GOVERNANCE_FEATURE, GOVERNANCE_PERMS } from '@/components/governance/keys';
import { GovernancePlanGate } from '@/components/governance/GovernancePlanGate';

export const metadata = { title: 'Meetings' };

/** Spec 11.1 More › Governance › Meetings: list with status chips. */
export default function Page() {
  return (
    <GovernancePlanGate
      title="Meetings"
      view={GOVERNANCE_PERMS.meetingsView}
      feature={GOVERNANCE_FEATURE.meetingScheduler}
    >
      <MeetingsScreen />
    </GovernancePlanGate>
  );
}
