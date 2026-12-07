import { MyMembershipScreen } from '@/components/documents/me/MyMembershipScreen';
import { DOCUMENTS_FEATURE, DOCUMENTS_PERMS } from '@/components/documents/keys';
import { DocumentsPlanGate } from '@/components/documents/DocumentsPlanGate';

export const metadata = { title: 'My membership' };

/** Spec 11.2 My membership: register entry, share certificate, nominations count. */
export default function Page() {
  return (
    <DocumentsPlanGate
      title="My membership"
      view={DOCUMENTS_PERMS.residentView}
      feature={DOCUMENTS_FEATURE.statutoryRegisters}
    >
      <MyMembershipScreen />
    </DocumentsPlanGate>
  );
}
