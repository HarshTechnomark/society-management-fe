import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { GateShell } from '@/components/gate/shell/GateShell';
import './gate.css';

export const metadata: Metadata = {
  title: 'Gate console',
  manifest: '/gate.webmanifest',
  appleWebApp: { capable: true, title: 'Gate console', statusBarStyle: 'black' },
};

export const viewport: Viewport = { themeColor: '#002b45' };

/**
 * The guard console (module 27) on the `gate.` host: the device and PIN flow of the console shell replaces the
 * normal sign-in (`AppGate app="GATE"`). The gate pages of modules 15-20 render inside the shell once a guard is
 * signed in, below the module 16 emergency banner.
 */
export default function GateLayout({ children }: { children: ReactNode }) {
  return <GateShell>{children}</GateShell>;
}
