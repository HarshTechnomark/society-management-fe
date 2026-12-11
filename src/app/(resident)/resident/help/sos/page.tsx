import { Suspense } from 'react';
import { SosScreen } from '@/components/resident/help/SosScreen';

export const metadata = { title: 'SOS' };

/** Spec 25 section 11.8: press and hold, category chips, 5 second countdown, `POST /me/sos`. */
export default function Page() {
  return (
    <Suspense>
      <SosScreen />
    </Suspense>
  );
}
