import type { ReactNode } from 'react';
import { FullMessages } from '@/components/common/FullMessages';
import { AppGate } from '@/components/auth/AppGate';
import { PlatformShell } from '@/components/platformOps/PlatformShell';
import { PlatformSupportBanner } from '@/components/societies/platform/PlatformSupportBanner';

/** The platform console frame: navigation, and the red support access banner (module 05 P-07) above every screen. */
export default function PlatformLayout({ children }: { children: ReactNode }) {
  return (
    <AppGate app="PLATFORM">
      <FullMessages />
      <PlatformShell>
        <PlatformSupportBanner />
        {children}
      </PlatformShell>
    </AppGate>
  );
}
