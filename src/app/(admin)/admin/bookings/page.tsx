import { Suspense } from 'react';
import { BookingsScreen } from '@/components/amenities/admin/BookingsScreen';

export const metadata = { title: 'Bookings' };

export default function Page() {
  return (
    <Suspense>
      <BookingsScreen />
    </Suspense>
  );
}
