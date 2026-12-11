import { notFound } from 'next/navigation';
import { MyMeetingScreen } from '@/components/governance/me/MyMeetingScreen';
import { GOVERNANCE_FEATURE, GOVERNANCE_PERMS, routeId } from '@/components/governance/keys';
import { GovernancePlanGate } from '@/components/governance/GovernancePlanGate';

export const metadata = { title: 'Meeting' };

/** Spec 11.2 Meeting: notice, agenda, RSVP, QR check-in (`?token=` from the venue QR), join, proxy, minutes. */
export default async function Page({ params }: { params: Promise<{ meetingId: string }> }) {
  const id = routeId((await params).meetingId);
  if (!id) notFound();
  return (
    <GovernancePlanGate
      title="Meetings"
      view={GOVERNANCE_PERMS.residentView}
      feature={GOVERNANCE_FEATURE.meetingScheduler}
    >
      <MyMeetingScreen meetingId={id} />
    </GovernancePlanGate>
  );
}
