import { PacksScreen } from '@/components/documents/library/PacksScreen';
import { DOCUMENTS_FEATURE, DOCUMENTS_PERMS } from '@/components/documents/keys';
import { DocumentsPlanGate } from '@/components/documents/DocumentsPlanGate';

export const metadata = { title: 'Packs' };

/** Spec 11.1 Documents › Packs: start a handover or audit pack, status and download (`?open=<packId>`). */
export default function Page() {
  return (
    <DocumentsPlanGate
      title="Packs"
      view={DOCUMENTS_PERMS.documentsEdit}
      feature={[DOCUMENTS_FEATURE.handoverPack, DOCUMENTS_FEATURE.auditPack] as const}
    >
      <PacksScreen />
    </DocumentsPlanGate>
  );
}
