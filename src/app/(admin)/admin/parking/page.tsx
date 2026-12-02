import { Suspense } from 'react';
import { ParkingScreen } from '@/components/parking/ParkingScreen';

export const metadata = { title: 'Parking' };

export default function Page() {
  return (
    <Suspense>
      <ParkingScreen />
    </Suspense>
  );
}
