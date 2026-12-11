import { notFound } from 'next/navigation';
import { MyCertificateScreen } from '@/components/documents/me/MyCertificateScreen';
import { DOCUMENTS_FEATURE, DOCUMENTS_PERMS, routeId } from '@/components/documents/keys';
import { DocumentsPlanGate } from '@/components/documents/DocumentsPlanGate';

export const metadata = { title: 'Certificate' };

/** Spec 11.2 Certificates › detail with download. */
export default async function Page({ params }: { params: Promise<{ requestId: string }> }) {
  const id = routeId((await params).requestId);
  if (!id) notFound();
  return (
    <DocumentsPlanGate
      title="Certificate"
      view={DOCUMENTS_PERMS.residentView}
      feature={DOCUMENTS_FEATURE.certificateDesk}
    >
      <MyCertificateScreen requestId={id} />
    </DocumentsPlanGate>
  );
}
