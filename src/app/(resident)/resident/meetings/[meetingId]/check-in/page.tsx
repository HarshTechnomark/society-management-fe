import { notFound } from 'next/navigation';
import { MyMeetingScreen } from '@/components/governance/me/MyMeetingScreen';
import { GOVERNANCE_FEATURE, GOVERNANCE_PERMS, routeId } from '@/components/governance/keys';
import { GovernancePlanGate } from '@/components/governance/GovernancePlanGate';

export const metadata = { title: 'Check in' };

/**
 * The venue QR address (BE README Q-FE2: `/resident/meetings/<id>/check-in?token=<token>`). The meeting screen reads
 * the token, checks in once and replaces the URL with the plain meeting address so the token does not stay.
 */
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
