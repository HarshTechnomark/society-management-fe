import { LibraryScreen } from '@/components/documents/library/LibraryScreen';
import { DOCUMENTS_FEATURE, DOCUMENTS_PERMS } from '@/components/documents/keys';
import { DocumentsPlanGate } from '@/components/documents/DocumentsPlanGate';

export const metadata = { title: 'Library' };

/** Spec 11.1 Documents › Library: folder tree, list, upload, document drawer (`?documentId=`, `?tab=expiring|storage`, `?folderId=`). */
export default function Page() {
  return (
    <DocumentsPlanGate
      title="Library"
      view={DOCUMENTS_PERMS.documentsView}
      feature={DOCUMENTS_FEATURE.folderRepository}
    >
      <LibraryScreen />
    </DocumentsPlanGate>
  );
}
