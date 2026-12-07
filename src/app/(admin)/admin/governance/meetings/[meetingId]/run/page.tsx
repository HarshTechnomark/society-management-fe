import { notFound } from 'next/navigation';
import { RunMeetingScreen } from '@/components/governance/meetings/RunMeetingScreen';
import { GOVERNANCE_FEATURE, GOVERNANCE_PERMS, routeId } from '@/components/governance/keys';
import { GovernancePlanGate } from '@/components/governance/GovernancePlanGate';

export const metadata = { title: 'Run meeting' };

/** Spec 11.1 Run meeting: quorum meter, venue QR, attendance, agenda notes, resolutions, adjourn, close. */
export default async function Page({ params }: { params: Promise<{ meetingId: string }> }) {
  const id = routeId((await params).meetingId);
  if (!id) notFound();
  return (
    <GovernancePlanGate
      title="Meetings"
      view={GOVERNANCE_PERMS.meetingsView}
      feature={GOVERNANCE_FEATURE.meetingScheduler}
    >
      <RunMeetingScreen meetingId={id} />
    </GovernancePlanGate>
  );
}
