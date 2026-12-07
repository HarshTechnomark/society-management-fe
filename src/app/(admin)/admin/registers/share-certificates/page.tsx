import { ShareRegisterScreen } from '@/components/documents/registers/ShareRegisterScreen';
import { DOCUMENTS_FEATURE, DOCUMENTS_PERMS } from '@/components/documents/keys';
import { DocumentsPlanGate } from '@/components/documents/DocumentsPlanGate';

export const metadata = { title: 'Share certificates' };

/** Spec 11.1 Registers › Share certificates: share register and draft form. */
export default function Page() {
  return (
    <DocumentsPlanGate
      title="Share certificates"
      view={DOCUMENTS_PERMS.registersView}
      feature={DOCUMENTS_FEATURE.statutoryRegisters}
    >
      <ShareRegisterScreen />
    </DocumentsPlanGate>
  );
}
