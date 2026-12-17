import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { FullMessages } from '@/components/common/FullMessages';
import { AppGate } from '@/components/auth/AppGate';
import { EmergencyTakeover } from '@/components/communication/resident/EmergencyTakeover';
import { ResidentShell } from '@/components/resident/shell/ResidentShell';

/** PWA (spec 25 section 11.2): the per-host manifest, home screen icons and the iPhone standalone mode. */
export const metadata: Metadata = {
  manifest: '/resident.webmanifest',
  icons: { icon: '/icons/icon.svg', apple: '/icons/apple-touch-icon.png' },
  appleWebApp: { capable: true, title: 'SocietyApp', statusBarStyle: 'default' },
};

/**
 * The resident app frame (my.societyapp.in, module 25): header, six tabs (phone tab bar, desktop sidebar), banners.
 * The emergency takeover of module 16 sits above every screen.
 */
export default function ResidentLayout({ children }: { children: ReactNode }) {
  return (
    <AppGate app="RESIDENT">
      <FullMessages />
      <ResidentShell>{children}</ResidentShell>
      <EmergencyTakeover />
    </AppGate>
  );
}
