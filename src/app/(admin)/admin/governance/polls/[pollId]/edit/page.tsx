import { notFound } from 'next/navigation';
import { PollEditorScreen } from '@/components/governance/polls/PollEditorScreen';
import { GOVERNANCE_FEATURE, GOVERNANCE_PERMS, routeId } from '@/components/governance/keys';
import { GovernancePlanGate } from '@/components/governance/GovernancePlanGate';

export const metadata = { title: 'Edit poll' };

/** Edit a DRAFT poll (PATCH /polls/:id). */
export default async function Page({ params }: { params: Promise<{ pollId: string }> }) {
  const id = routeId((await params).pollId);
  if (!id) notFound();
  return (
    <GovernancePlanGate title="Polls" view={GOVERNANCE_PERMS.pollsEdit} feature={GOVERNANCE_FEATURE.polls}>
      <PollEditorScreen pollId={id} />
    </GovernancePlanGate>
  );
}
