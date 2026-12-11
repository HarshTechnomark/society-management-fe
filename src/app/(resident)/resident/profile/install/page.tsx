import { InstallScreen } from '@/components/resident/pwa/InstallScreen';

export const metadata = { title: 'Install the app' };

/** Spec 25 section 11.10 Profile › Install (11.2 install flow). Works offline. */
export default function Page() {
  return <InstallScreen />;
}
