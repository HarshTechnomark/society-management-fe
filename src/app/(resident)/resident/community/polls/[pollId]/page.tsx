import { notFound } from 'next/navigation';
import { MyPollScreen } from '@/components/governance/me/MyPollScreen';
import { GOVERNANCE_FEATURE, GOVERNANCE_PERMS, routeId } from '@/components/governance/keys';
import { GovernancePlanGate } from '@/components/governance/GovernancePlanGate';

export const metadata = { title: 'Poll' };

/** Spec 11.2 vote screen with confirmation; results by visibility. */
export default async function Page({ params }: { params: Promise<{ pollId: string }> }) {
  const id = routeId((await params).pollId);
  if (!id) notFound();
  return (
    <GovernancePlanGate title="Polls" view={GOVERNANCE_PERMS.residentView} feature={GOVERNANCE_FEATURE.polls}>
      <MyPollScreen pollId={id} />
    </GovernancePlanGate>
  );
}
