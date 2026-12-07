import { MeetingEditorScreen } from '@/components/governance/meetings/MeetingEditorScreen';
import { GOVERNANCE_FEATURE, GOVERNANCE_PERMS } from '@/components/governance/keys';
import { GovernancePlanGate } from '@/components/governance/GovernancePlanGate';

export const metadata = { title: 'New meeting' };

/** Spec 11.1 create wizard (POST /meetings). */
export default function Page() {
  return (
    <GovernancePlanGate
      title="Meetings"
      view={GOVERNANCE_PERMS.meetingsCreate}
      feature={GOVERNANCE_FEATURE.meetingScheduler}
    >
      <MeetingEditorScreen />
    </GovernancePlanGate>
  );
}
