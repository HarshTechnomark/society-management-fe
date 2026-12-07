import { CertificateSettingsScreen } from '@/components/documents/certificates/CertificateSettingsScreen';
import { DOCUMENTS_FEATURE, DOCUMENTS_PERMS } from '@/components/documents/keys';
import { DocumentsPlanGate } from '@/components/documents/DocumentsPlanGate';

export const metadata = { title: 'Certificate settings' };

/** Spec 11.1 Certificates › Settings: setting `certificates.config`; edit needs `documents.certificates.approve`. */
export default function Page() {
  return (
    <DocumentsPlanGate
      title="Certificate settings"
      view={DOCUMENTS_PERMS.certificatesView}
      feature={DOCUMENTS_FEATURE.certificateDesk}
    >
      <CertificateSettingsScreen />
    </DocumentsPlanGate>
  );
}
