import { MyViolationsScreen } from '@/components/documents/me/MyViolationsScreen';
import { DOCUMENTS_FEATURE, DOCUMENTS_PERMS } from '@/components/documents/keys';
import { DocumentsPlanGate } from '@/components/documents/DocumentsPlanGate';

export const metadata = { title: 'My violations' };

/** Spec 11.2 My violations: notices, hearing date, fine. */
export default function Page() {
  return (
    <DocumentsPlanGate
      title="My violations"
      view={DOCUMENTS_PERMS.residentView}
      feature={DOCUMENTS_FEATURE.ruleBook}
    >
      <MyViolationsScreen />
    </DocumentsPlanGate>
  );
}
