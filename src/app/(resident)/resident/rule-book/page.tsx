import { MyRuleBookScreen } from '@/components/documents/me/MyRuleBookScreen';
import { DOCUMENTS_FEATURE, DOCUMENTS_PERMS } from '@/components/documents/keys';
import { DocumentsPlanGate } from '@/components/documents/DocumentsPlanGate';

export const metadata = { title: 'Rules' };

/** Spec 11.2 Rules: published rules with Acknowledge; bye-laws folder. */
export default function Page() {
  return (
    <DocumentsPlanGate title="Rules" view={DOCUMENTS_PERMS.residentView} feature={DOCUMENTS_FEATURE.ruleBook}>
      <MyRuleBookScreen />
    </DocumentsPlanGate>
  );
}
