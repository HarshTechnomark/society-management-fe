import { Suspense } from 'react';
import { CheckoutScreen } from '@/components/resident/pay/CheckoutScreen';

export const metadata = { title: 'Checkout' };

export default function Page() {
  return (
    <Suspense>
      <CheckoutScreen />
    </Suspense>
  );
}
