import { notFound } from 'next/navigation';
import { ComplianceItemScreen } from '@/components/documents/compliance/ComplianceItemScreen';
import { DOCUMENTS_FEATURE, DOCUMENTS_PERMS, routeId } from '@/components/documents/keys';
import { DocumentsPlanGate } from '@/components/documents/DocumentsPlanGate';

export const metadata = { title: 'Compliance item' };

/** Spec 11.1 Compliance › item: schedule, owner, occurrences, pause / resume / close. */
export default async function Page({ params }: { params: Promise<{ itemId: string }> }) {
  const id = routeId((await params).itemId);
  if (!id) notFound();
  return (
    <DocumentsPlanGate
      title="Compliance item"
      view={DOCUMENTS_PERMS.complianceView}
      feature={DOCUMENTS_FEATURE.complianceCalendar}
    >
      <ComplianceItemScreen itemId={id} />
    </DocumentsPlanGate>
  );
}
