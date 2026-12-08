import { Suspense } from 'react';
import { ReportsPlanGate } from '@/components/reports/ReportsPlanGate';
import { ReportsHubScreen } from '@/components/reports/hub/ReportsHubScreen';

export const metadata = { title: 'Reports' };

/** Spec 11.2 Reports hub: `reports.reports.view` and any report set in the plan (read mode). */
export default function Page() {
  return (
    <ReportsPlanGate title="Reports">
      <Suspense>
        <ReportsHubScreen />
      </Suspense>
    </ReportsPlanGate>
  );
}
