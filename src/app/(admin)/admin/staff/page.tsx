import { Suspense } from 'react';
import { StaffScreen } from '@/components/staff/StaffScreen';

export const metadata = { title: 'Staff' };

export default function Page() {
  return (
    <Suspense>
      <StaffScreen />
    </Suspense>
  );
}
