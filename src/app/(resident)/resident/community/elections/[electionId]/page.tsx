import { notFound } from 'next/navigation';
import { MyElectionScreen } from '@/components/governance/me/MyElectionScreen';
import { GOVERNANCE_FEATURE, GOVERNANCE_PERMS, routeId } from '@/components/governance/keys';
import { GovernancePlanGate } from '@/components/governance/GovernancePlanGate';

export const metadata = { title: 'Election' };

/** Spec 11.2 Election: timeline, candidates, my nomination, consent requests (`?open=<candidateId>`), ballot, results. */
export default async function Page({ params }: { params: Promise<{ electionId: string }> }) {
  const id = routeId((await params).electionId);
  if (!id) notFound();
  return (
    <GovernancePlanGate
      title="Elections"
      view={GOVERNANCE_PERMS.residentView}
      feature={GOVERNANCE_FEATURE.elections}
    >
      <MyElectionScreen electionId={id} />
    </GovernancePlanGate>
  );
}
