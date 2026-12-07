import { MyCertificatesScreen } from '@/components/documents/me/MyCertificatesScreen';
import { DOCUMENTS_FEATURE, DOCUMENTS_PERMS } from '@/components/documents/keys';
import { DocumentsPlanGate } from '@/components/documents/DocumentsPlanGate';

export const metadata = { title: 'Certificates' };

/** Spec 11.2 Certificates: my requests with status. */
export default function Page() {
  return (
    <DocumentsPlanGate
      title="Certificates"
      view={DOCUMENTS_PERMS.residentView}
      feature={DOCUMENTS_FEATURE.certificateDesk}
    >
      <MyCertificatesScreen />
    </DocumentsPlanGate>
  );
}
