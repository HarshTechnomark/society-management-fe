import { notFound } from 'next/navigation';
import { PollDetailScreen } from '@/components/governance/polls/PollDetailScreen';
import { GOVERNANCE_FEATURE, GOVERNANCE_PERMS, routeId } from '@/components/governance/keys';
import { GovernancePlanGate } from '@/components/governance/GovernancePlanGate';

export const metadata = { title: 'Poll' };

/** Spec 11.1 poll detail: roll preview, publish, turnout, results by visibility, named export. */
export default async function Page({ params }: { params: Promise<{ pollId: string }> }) {
  const id = routeId((await params).pollId);
  if (!id) notFound();
  return (
    <GovernancePlanGate title="Polls" view={GOVERNANCE_PERMS.pollsView} feature={GOVERNANCE_FEATURE.polls}>
      <PollDetailScreen pollId={id} />
    </GovernancePlanGate>
  );
}
