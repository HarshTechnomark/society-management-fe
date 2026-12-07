import { RuleBookScreen } from '@/components/documents/rules/RuleBookScreen';
import { DOCUMENTS_FEATURE, DOCUMENTS_PERMS } from '@/components/documents/keys';
import { DocumentsPlanGate } from '@/components/documents/DocumentsPlanGate';

export const metadata = { title: 'Rule book' };

/** Spec 11.1 Rule book: rules with their published and draft versions. */
export default function Page() {
  return (
    <DocumentsPlanGate
      title="Rule book"
      view={DOCUMENTS_PERMS.rulesView}
      feature={DOCUMENTS_FEATURE.ruleBook}
    >
      <RuleBookScreen />
    </DocumentsPlanGate>
  );
}
