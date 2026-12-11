import { Suspense } from 'react';
import { PayHub } from '@/components/resident/pay/PayHub';

export const metadata = { title: 'Pay' };

export default function Page() {
  return (
    <Suspense>
      <PayHub />
    </Suspense>
  );
}
