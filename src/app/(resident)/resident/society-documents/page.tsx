import { SocietyDocumentsScreen } from '@/components/documents/me/SocietyDocumentsScreen';
import { DOCUMENTS_FEATURE, DOCUMENTS_PERMS } from '@/components/documents/keys';
import { DocumentsPlanGate } from '@/components/documents/DocumentsPlanGate';

export const metadata = { title: 'Society documents' };

/** Spec 11.2 Documents: folders and documents the resident may see; download. */
export default function Page() {
  return (
    <DocumentsPlanGate
      title="Society documents"
      view={DOCUMENTS_PERMS.residentView}
      feature={DOCUMENTS_FEATURE.folderRepository}
    >
      <SocietyDocumentsScreen />
    </DocumentsPlanGate>
  );
}
