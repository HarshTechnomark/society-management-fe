import { CertificateWizardScreen } from '@/components/documents/me/CertificateWizardScreen';
import { DOCUMENTS_FEATURE, DOCUMENTS_PERMS } from '@/components/documents/keys';
import { DocumentsPlanGate } from '@/components/documents/DocumentsPlanGate';

export const metadata = { title: 'New certificate' };

/** Spec 11.2 "New certificate" wizard: type, flat, details, fee notice, dues warning. */
export default function Page() {
  return (
    <DocumentsPlanGate
      title="New certificate"
      view={DOCUMENTS_PERMS.residentCreate}
      feature={DOCUMENTS_FEATURE.certificateDesk}
    >
      <CertificateWizardScreen />
    </DocumentsPlanGate>
  );
}
