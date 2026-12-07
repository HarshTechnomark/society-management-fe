import { notFound } from 'next/navigation';
import { MemberEntryScreen } from '@/components/documents/registers/MemberEntryScreen';
import { DOCUMENTS_FEATURE, DOCUMENTS_PERMS, routeId } from '@/components/documents/keys';
import { DocumentsPlanGate } from '@/components/documents/DocumentsPlanGate';

export const metadata = { title: 'Member' };

/** Spec 11.1 Registers › Members › entry with its nomination sets. */
export default async function Page({ params }: { params: Promise<{ entryId: string }> }) {
  const id = routeId((await params).entryId);
  if (!id) notFound();
  return (
    <DocumentsPlanGate
      title="Member"
      view={DOCUMENTS_PERMS.registersView}
      feature={DOCUMENTS_FEATURE.statutoryRegisters}
    >
      <MemberEntryScreen entryId={id} />
    </DocumentsPlanGate>
  );
}
