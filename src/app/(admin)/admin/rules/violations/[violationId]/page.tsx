import { notFound } from 'next/navigation';
import { ViolationDetailScreen } from '@/components/documents/rules/ViolationDetailScreen';
import { DOCUMENTS_FEATURE, DOCUMENTS_PERMS, routeId } from '@/components/documents/keys';
import { DocumentsPlanGate } from '@/components/documents/DocumentsPlanGate';

export const metadata = { title: 'Violation' };

/** Spec 11.1 Violations › detail with the step tracker. */
export default async function Page({ params }: { params: Promise<{ violationId: string }> }) {
  const id = routeId((await params).violationId);
  if (!id) notFound();
  return (
    <DocumentsPlanGate
      title="Violation"
      view={DOCUMENTS_PERMS.rulesView}
      feature={DOCUMENTS_FEATURE.ruleBook}
    >
      <ViolationDetailScreen violationId={id} />
    </DocumentsPlanGate>
  );
}
