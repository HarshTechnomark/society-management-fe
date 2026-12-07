import { Suspense } from 'react';
import { VendorsScreen } from '@/components/vendors/VendorsScreen';

export const metadata = { title: 'Vendors' };

export default function Page() {
  return (
    <Suspense>
      <VendorsScreen />
    </Suspense>
  );
}
