import { notFound } from 'next/navigation';
import { MyViolationScreen } from '@/components/documents/me/MyViolationScreen';
import { DOCUMENTS_FEATURE, DOCUMENTS_PERMS, routeId } from '@/components/documents/keys';
import { DocumentsPlanGate } from '@/components/documents/DocumentsPlanGate';

export const metadata = { title: 'Violation' };

/** Spec 11.2 My violations › detail: respond, appeal, fine invoice link. */
export default async function Page({ params }: { params: Promise<{ violationId: string }> }) {
  const id = routeId((await params).violationId);
  if (!id) notFound();
  return (
    <DocumentsPlanGate
      title="Violation"
      view={DOCUMENTS_PERMS.residentView}
      feature={DOCUMENTS_FEATURE.ruleBook}
    >
      <MyViolationScreen violationId={id} />
    </DocumentsPlanGate>
  );
}
