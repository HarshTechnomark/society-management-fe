import { notFound } from 'next/navigation';
import { ShareCertificateScreen } from '@/components/documents/registers/ShareCertificateScreen';
import { DOCUMENTS_FEATURE, DOCUMENTS_PERMS, routeId } from '@/components/documents/keys';
import { DocumentsPlanGate } from '@/components/documents/DocumentsPlanGate';

export const metadata = { title: 'Share certificate' };

/** Spec 11.1 Registers › Share certificates › detail: submit, duplicate, cancel, PDF. */
export default async function Page({ params }: { params: Promise<{ certificateId: string }> }) {
  const id = routeId((await params).certificateId);
  if (!id) notFound();
  return (
    <DocumentsPlanGate
      title="Share certificate"
      view={DOCUMENTS_PERMS.registersView}
      feature={DOCUMENTS_FEATURE.statutoryRegisters}
    >
      <ShareCertificateScreen certificateId={id} />
    </DocumentsPlanGate>
  );
}
