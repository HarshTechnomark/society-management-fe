import { Suspense } from 'react';
import { AddVehicleScreen } from '@/components/parking/me/AddVehicleScreen';

export const metadata = { title: 'Add vehicle' };

export default function Page() {
  return (
    <Suspense>
      <AddVehicleScreen />
    </Suspense>
  );
}
