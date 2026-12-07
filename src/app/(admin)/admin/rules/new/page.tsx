import { RuleEditorScreen } from '@/components/documents/rules/RuleEditorScreen';
import { DOCUMENTS_FEATURE, DOCUMENTS_PERMS } from '@/components/documents/keys';
import { DocumentsPlanGate } from '@/components/documents/DocumentsPlanGate';

export const metadata = { title: 'New rule' };

/** Spec 11.1 Rule book › editor (create; `documents.rules.create` checked in the screen). */
export default function Page() {
  return (
    <DocumentsPlanGate title="New rule" view={DOCUMENTS_PERMS.rulesView} feature={DOCUMENTS_FEATURE.ruleBook}>
      <RuleEditorScreen />
    </DocumentsPlanGate>
  );
}
