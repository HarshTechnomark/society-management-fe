import { notFound } from 'next/navigation';
import { MeetingEditorScreen } from '@/components/governance/meetings/MeetingEditorScreen';
import { GOVERNANCE_FEATURE, GOVERNANCE_PERMS, routeId } from '@/components/governance/keys';
import { GovernancePlanGate } from '@/components/governance/GovernancePlanGate';

export const metadata = { title: 'Edit meeting' };

/** Edit or reschedule (PATCH /meetings/:id). */
export default async function Page({ params }: { params: Promise<{ meetingId: string }> }) {
  const id = routeId((await params).meetingId);
  if (!id) notFound();
  return (
    <GovernancePlanGate
      title="Meetings"
      view={GOVERNANCE_PERMS.meetingsEdit}
      feature={GOVERNANCE_FEATURE.meetingScheduler}
    >
      <MeetingEditorScreen meetingId={id} />
    </GovernancePlanGate>
  );
}
