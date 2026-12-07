import { notFound } from 'next/navigation';
import { ElectionDetailScreen } from '@/components/governance/elections/ElectionDetailScreen';
import { GOVERNANCE_FEATURE, GOVERNANCE_PERMS, routeId } from '@/components/governance/keys';
import { GovernancePlanGate } from '@/components/governance/GovernancePlanGate';

export const metadata = { title: 'Election' };

/** Spec 11.1 election detail: announce, roll, candidates, paper nomination, cancel, results. */
export default async function Page({ params }: { params: Promise<{ electionId: string }> }) {
  const id = routeId((await params).electionId);
  if (!id) notFound();
  return (
    <GovernancePlanGate
      title="Elections"
      view={GOVERNANCE_PERMS.electionsView}
      feature={GOVERNANCE_FEATURE.elections}
    >
      <ElectionDetailScreen electionId={id} />
    </GovernancePlanGate>
  );
}
