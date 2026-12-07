import { Suspense } from 'react';
import { AssetsScreen } from '@/components/vendors/AssetsScreen';

export const metadata = { title: 'Assets' };

export default function Page() {
  return (
    <Suspense>
      <AssetsScreen />
    </Suspense>
  );
}
