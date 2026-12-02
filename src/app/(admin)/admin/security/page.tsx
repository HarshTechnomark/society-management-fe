import { Suspense } from 'react';
import { SecurityScreen } from '@/components/security/SecurityScreen';

export const metadata = { title: 'Security' };

export default function Page() {
  return (
    <Suspense>
      <SecurityScreen />
    </Suspense>
  );
}
