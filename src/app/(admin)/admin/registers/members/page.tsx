import { MemberRegisterScreen } from '@/components/documents/registers/MemberRegisterScreen';
import { DOCUMENTS_FEATURE, DOCUMENTS_PERMS } from '@/components/documents/keys';
import { DocumentsPlanGate } from '@/components/documents/DocumentsPlanGate';

export const metadata = { title: 'Register of members' };

/** Spec 11.1 Registers › Members: as-on table, admit, cease, import, export (`?export=<exportId>`). */
export default function Page() {
  return (
    <DocumentsPlanGate
      title="Register of members"
      view={DOCUMENTS_PERMS.registersView}
      feature={DOCUMENTS_FEATURE.statutoryRegisters}
    >
      <MemberRegisterScreen />
    </DocumentsPlanGate>
  );
}
