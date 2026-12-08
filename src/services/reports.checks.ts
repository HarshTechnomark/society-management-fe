/** Module 24 part d: reconciliation checks R1-R9 (spec 8.9) and the committee pack export (8.5, PDF only). */
import { api } from '@/lib/apiClient';
import type { CheckId, PackSection } from '@/types/reports';
import { COMMITTEE_PACK_KEY } from '@/types/reports';
import { exportsService } from './reports.exports';
import { mapReconciliation } from './reportsMappers';

export const reconciliationService = {
  /** Runs now on the primary database; `checks` limits the run (repeatable `check=R1&check=R6`, BE README 4.6). */
  run: (checks: CheckId[] = []) => {
    const q = new URLSearchParams(checks.map(c => ['check', c])).toString();
    return api<unknown>(`/reports/reconciliation${q ? `?${q}` : ''}`).then(mapReconciliation);
  },
};

export const committeePackService = {
  /** Starts the PDF export job of `advanced.committee_pack` for `month` (`YYYY-MM`, not in the future). */
  generate: (month: string, sections: PackSection[]) =>
    exportsService.start(COMMITTEE_PACK_KEY, { format: 'PDF', params: { month, sections } }),
};
