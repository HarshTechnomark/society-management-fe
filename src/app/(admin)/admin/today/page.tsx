import { Suspense } from 'react';
import { ReportsPlanGate } from '@/components/reports/ReportsPlanGate';
import { REPORTS_PERMS } from '@/components/reports/keys';
import { TodayScreen } from '@/components/reports/today/TodayScreen';

export const metadata = { title: 'Today' };

/** Spec 11.1 Today: always on in every plan (no plan check), `dashboard.today.view` (every society role). */
export default function Page() {
  return (
    <ReportsPlanGate title="Today" view={REPORTS_PERMS.todayView} feature={null}>
      <Suspense>
        <TodayScreen />
      </Suspense>
    </ReportsPlanGate>
  );
}
