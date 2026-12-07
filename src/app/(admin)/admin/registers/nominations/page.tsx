import { NominationsScreen } from '@/components/documents/registers/NominationsScreen';
import { DOCUMENTS_FEATURE, DOCUMENTS_PERMS } from '@/components/documents/keys';
import { DocumentsPlanGate } from '@/components/documents/DocumentsPlanGate';

export const metadata = { title: 'Nominations' };

/** Spec 11.1 Registers › Nominations: sets per member, record and revoke. */
export default function Page() {
  return (
    <DocumentsPlanGate
      title="Nominations"
      view={DOCUMENTS_PERMS.registersView}
      feature={DOCUMENTS_FEATURE.statutoryRegisters}
    >
      <NominationsScreen />
    </DocumentsPlanGate>
  );
}
