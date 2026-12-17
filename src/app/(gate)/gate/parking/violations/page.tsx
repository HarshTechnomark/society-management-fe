import { Suspense } from 'react';
import { GateReportViolationScreen } from '@/components/parking/violations/GateReportViolationScreen';

export const metadata = { title: 'Report violation' };

export default function Page() {
  return (
    <Suspense>
      <GateReportViolationScreen />
    </Suspense>
  );
}
