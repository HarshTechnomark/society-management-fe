import { ViolationsScreen } from '@/components/documents/rules/ViolationsScreen';
import { DOCUMENTS_FEATURE, DOCUMENTS_PERMS } from '@/components/documents/keys';
import { DocumentsPlanGate } from '@/components/documents/DocumentsPlanGate';

export const metadata = { title: 'Violations' };

/** Spec 11.1 Violations: list with status filters, record violation. */
export default function Page() {
  return (
    <DocumentsPlanGate
      title="Violations"
      view={DOCUMENTS_PERMS.rulesView}
      feature={DOCUMENTS_FEATURE.ruleBook}
    >
      <ViolationsScreen />
    </DocumentsPlanGate>
  );
}
