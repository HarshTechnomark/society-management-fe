import { notFound } from 'next/navigation';
import { RuleEditorScreen } from '@/components/documents/rules/RuleEditorScreen';
import { DOCUMENTS_FEATURE, DOCUMENTS_PERMS, routeId } from '@/components/documents/keys';
import { DocumentsPlanGate } from '@/components/documents/DocumentsPlanGate';

export const metadata = { title: 'Rule' };

/** Spec 11.1 Rule book › one version: editor, publish, retire, history, acknowledgement. */
export default async function Page({ params }: { params: Promise<{ ruleId: string }> }) {
  const id = routeId((await params).ruleId);
  if (!id) notFound();
  return (
    <DocumentsPlanGate title="Rule" view={DOCUMENTS_PERMS.rulesView} feature={DOCUMENTS_FEATURE.ruleBook}>
      <RuleEditorScreen ruleId={id} />
    </DocumentsPlanGate>
  );
}
