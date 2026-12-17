import { Suspense } from 'react';
import { RollCallScreen } from '@/components/gate/safety/RollCallScreen';

export const metadata = { title: 'Emergency roll call' };

export default function Page() {
  return (
    <Suspense>
      <RollCallScreen />
    </Suspense>
  );
}
