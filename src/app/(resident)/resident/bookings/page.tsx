import { Suspense } from 'react';
import { MyBookingsScreen } from '@/components/amenities/resident/MyBookingsScreen';

export const metadata = { title: 'My bookings' };

export default function Page() {
  return (
    <Suspense>
      <MyBookingsScreen />
    </Suspense>
  );
}
