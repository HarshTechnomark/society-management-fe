import { DocumentsSettingsScreen } from '@/components/documents/settings/DocumentsSettingsScreen';
import { DOCUMENTS_FEATURE, DOCUMENTS_PERMS } from '@/components/documents/keys';
import { DocumentsPlanGate } from '@/components/documents/DocumentsPlanGate';

export const metadata = { title: 'Documents settings' };

/** Spec 11.1 Settings › Documents: namespaces `documents`, `registers`, `rules`, `compliance` (BE README D14). */
export default function Page() {
  return (
    <DocumentsPlanGate
      title="Documents settings"
      view={[DOCUMENTS_PERMS.documentsView, DOCUMENTS_PERMS.rulesView, DOCUMENTS_PERMS.complianceView]}
      feature={[DOCUMENTS_FEATURE.folderRepository, DOCUMENTS_FEATURE.ruleBook] as const}
    >
      <DocumentsSettingsScreen />
    </DocumentsPlanGate>
  );
}
