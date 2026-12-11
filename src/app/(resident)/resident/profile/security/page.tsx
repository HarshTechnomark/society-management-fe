import { SecurityCenter } from '@/components/auth/SecurityCenter';

export const metadata = { title: 'Security' };

/** Spec 11.10 Security: passkeys, signed-in devices, recovery codes and step-up (module 02 security centre). */
export default function Page() {
  return <SecurityCenter />;
}
