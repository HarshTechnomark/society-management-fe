import { notFound } from 'next/navigation';
import { OfficerDeskScreen } from '@/components/governance/elections/OfficerDeskScreen';
import { GOVERNANCE_FEATURE, GOVERNANCE_PERMS, routeId } from '@/components/governance/keys';
import { GovernancePlanGate } from '@/components/governance/GovernancePlanGate';

export const metadata = { title: 'Officer desk' };

/**
 * Spec 11.1 Officer desk: `governance.elections.view` (BE README D16: a resident-only person cannot be the officer);
 * only the assigned officer acts (BR-22-69).
 */
export default async function Page({ params }: { params: Promise<{ electionId: string }> }) {
  const id = routeId((await params).electionId);
  if (!id) notFound();
  return (
    <GovernancePlanGate
      title="Officer desk"
      view={GOVERNANCE_PERMS.electionsView}
      feature={GOVERNANCE_FEATURE.elections}
    >
      <OfficerDeskScreen electionId={id} />
    </GovernancePlanGate>
  );
}
