import { CertificateRequestsScreen } from '@/components/documents/certificates/CertificateRequestsScreen';
import { DOCUMENTS_FEATURE, DOCUMENTS_PERMS } from '@/components/documents/keys';
import { DocumentsPlanGate } from '@/components/documents/DocumentsPlanGate';

export const metadata = { title: 'Certificates' };

/** Spec 11.1 Certificates › Requests: list, detail drawer (`?open=<requestId>`), raise on behalf, bulk. */
export default function Page() {
  return (
    <DocumentsPlanGate
      title="Certificates"
      view={DOCUMENTS_PERMS.certificatesView}
      feature={DOCUMENTS_FEATURE.certificateDesk}
    >
      <CertificateRequestsScreen />
    </DocumentsPlanGate>
  );
}
