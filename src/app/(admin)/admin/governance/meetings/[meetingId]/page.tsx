import { notFound } from 'next/navigation';
import { MeetingDetailScreen } from '@/components/governance/meetings/MeetingDetailScreen';
import { GOVERNANCE_FEATURE, GOVERNANCE_PERMS, routeId } from '@/components/governance/keys';
import { GovernancePlanGate } from '@/components/governance/GovernancePlanGate';

export const metadata = { title: 'Meeting' };

/** Spec 11.1 meeting detail: tabs Agenda, Invitees, Attendance, Resolutions, Minutes (`?tab=`). */
export default async function Page({ params }: { params: Promise<{ meetingId: string }> }) {
  const id = routeId((await params).meetingId);
  if (!id) notFound();
  return (
    <GovernancePlanGate
      title="Meetings"
      view={GOVERNANCE_PERMS.meetingsView}
      feature={GOVERNANCE_FEATURE.meetingScheduler}
    >
      <MeetingDetailScreen meetingId={id} />
    </GovernancePlanGate>
  );
}
