import type { ReactNode } from 'react';
import { FullMessages } from '@/components/common/FullMessages';

/** The public group (module 02): every screen draws its own split brand panel through `AuthShell`. */
export default function PublicLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <FullMessages />
      {children}
    </>
  );
}
