import { DocumentsIndex } from '@/components/documents/DocumentsIndex';

export const metadata = { title: 'Documents' };

/** Spec 11.1 Documents, registers and compliance: the first area the member may see. */
export default function Page() {
  return <DocumentsIndex />;
}
