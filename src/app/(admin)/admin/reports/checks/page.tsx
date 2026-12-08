import { ReportsPlanGate } from '@/components/reports/ReportsPlanGate';
import { REPORTS_PERMS } from '@/components/reports/keys';
import { ChecksScreen } from '@/components/reports/checks/ChecksScreen';

export const metadata = { title: 'Checks' };

/** Spec 11.5 Checks: `reports.reports.view` and `finance.accounts.view` (route 25); no plan key (Starter). */
export default function Page() {
  return (
    <ReportsPlanGate
      title="Checks"
      view={[REPORTS_PERMS.reportsView, REPORTS_PERMS.accountsView]}
      feature={null}
    >
      <ChecksScreen />
    </ReportsPlanGate>
  );
}
