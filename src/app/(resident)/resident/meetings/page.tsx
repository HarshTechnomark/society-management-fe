import { MyMeetingsScreen } from '@/components/governance/me/MyMeetingsScreen';
import { GOVERNANCE_FEATURE, GOVERNANCE_PERMS } from '@/components/governance/keys';
import { GovernancePlanGate } from '@/components/governance/GovernancePlanGate';

export const metadata = { title: 'Meetings' };

/** Spec 11.2 Meetings the resident is invited to. */
export default function Page() {
  return (
    <GovernancePlanGate
      title="Meetings"
      view={GOVERNANCE_PERMS.residentView}
      feature={GOVERNANCE_FEATURE.meetingScheduler}
    >
      <MyMeetingsScreen />
    </GovernancePlanGate>
  );
}
