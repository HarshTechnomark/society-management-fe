import { notFound } from 'next/navigation';
import { ElectionEditorScreen } from '@/components/governance/elections/ElectionEditorScreen';
import { GOVERNANCE_FEATURE, GOVERNANCE_PERMS, routeId } from '@/components/governance/keys';
import { GovernancePlanGate } from '@/components/governance/GovernancePlanGate';

export const metadata = { title: 'Edit election' };

/** Edit a DRAFT election or its timeline before nominations open. */
export default async function Page({ params }: { params: Promise<{ electionId: string }> }) {
  const id = routeId((await params).electionId);
  if (!id) notFound();
  return (
    <GovernancePlanGate
      title="Elections"
      view={GOVERNANCE_PERMS.electionsEdit}
      feature={GOVERNANCE_FEATURE.elections}
    >
      <ElectionEditorScreen electionId={id} />
    </GovernancePlanGate>
  );
}
