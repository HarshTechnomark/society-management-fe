'use client';
import { useState } from 'react';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Checkbox } from '@/components/ui/Checkbox';
import { Drawer } from '@/components/ui/Drawer';
import { Input } from '@/components/ui/Input';
import { PERMISSIONS } from '@/constants/permissions';
import { useFeature } from '@/hooks/useFeature';
import { usePermission } from '@/hooks/usePermission';
import { committeePackService } from '@/services/reports.checks';
import { PACK_SECTIONS, type PackSection } from '@/types/reports';
import { DEFAULT_TZ, PACK_SECTION_LABEL, REPORTS_FEATURE as F, reportsError } from '../format';
import { useReportsCaps } from '../hooks';
import { ExportProgress } from '../exports/ExportProgress';

/** `YYYY-MM` of today in the society time zone, shifted by `delta` months. */
export function monthOf(delta = 0, now = new Date(), tz = DEFAULT_TZ): string {
  const [y, m] = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit' })
    .format(now)
    .split('-')
    .map(Number);
  const t = y * 12 + (m - 1) + delta;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`;
}

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const NOT_IN_PLAN = 'Not in your plan';
const NO_ACCESS = 'You do not have access to this section';

/**
 * Why each section cannot go in the pack, or null when it can (spec 5.3: each section is rendered from its source
 * report, which needs the report set, the source feature and the report's `requires`). The API leaves such a section
 * out anyway; this only explains it. ALWAYS features (simple cash book) are not checked.
 */
function useSectionReasons(): Record<PackSection, string | null> {
  const finance = useFeature(F.financeReports);
  const ops = useFeature(F.operationsReports);
  const security = useFeature(F.securityReports);
  const efficiency = useFeature('payments.collection_efficiency_analytics');
  const defaulterList = useFeature('billing.defaulter_list');
  const helpdeskAnalytics = useFeature('helpdesk.helpdesk_analytics');
  const visitorAnalytics = useFeature('visitor.visitor_analytics');
  const complianceCal = useFeature('documents.compliance_calendar');
  const billing = usePermission(PERMISSIONS.finance.billing.view);
  const expenses = usePermission(PERMISSIONS.finance.expenses.view);
  const tickets = usePermission(PERMISSIONS.helpdesk.tickets.view);
  const visitors = usePermission(PERMISSIONS.security.visitors.view);
  const compliance = usePermission(PERMISSIONS.documents.compliance.view);
  const why = (plan: boolean, perm: boolean) => (!plan ? NOT_IN_PLAN : !perm ? NO_ACCESS : null);
  return {
    balance: null,
    collection: why(finance && efficiency, billing),
    ageing: why(finance, billing),
    defaulters_top10: why(finance && defaulterList, billing),
    expense_by_head: why(finance, expenses),
    helpdesk: why(ops && helpdeskAnalytics, tickets),
    visitors: why(security && visitorAnalytics, visitors),
    compliance: why(ops && complianceCal, compliance),
  };
}

function PackForm({ onStarted }: { onStarted: (jobId: string) => void }) {
  const caps = useReportsCaps();
  const reasons = useSectionReasons();
  const max = monthOf(0);
  const [month, setMonth] = useState(() => monthOf(-1));
  const [picked, setPicked] = useState<Set<PackSection>>(
    () => new Set(PACK_SECTIONS.filter(s => reasons[s] === null)),
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [monthError, setMonthError] = useState<string | null>(null);
  const sections = PACK_SECTIONS.filter(s => picked.has(s) && reasons[s] === null);

  const toggle = (s: PackSection, on: boolean) =>
    setPicked(p => {
      const n = new Set(p);
      if (on) n.add(s);
      else n.delete(s);
      return n;
    });

  const submit = async () => {
    setError(null);
    if (!MONTH.test(month)) return setMonthError('Pick a month.');
    if (month > max) return setMonthError('Pick this month or an earlier one.');
    setMonthError(null);
    if (sections.length === 0) return setError('Pick at least one section.');
    setBusy(true);
    try {
      const job = await committeePackService.generate(month, sections);
      onStarted(job.jobId);
    } catch (e) {
      setError(reportsError(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      id="committee-pack-form"
      onSubmit={e => {
        e.preventDefault();
        void submit();
      }}
      noValidate
    >
      <Input
        label="Month"
        type="month"
        value={month}
        max={max}
        required
        onChange={e => setMonth(e.target.value)}
        error={monthError}
        hint="Defaults to last month."
      />
      <fieldset className="mt-2">
        <legend className="mb-2 text-[14px] font-semibold">Sections</legend>
        {PACK_SECTIONS.map(s => {
          const why = reasons[s];
          return (
            <Checkbox
              key={s}
              className="mb-2.5"
              checked={why === null && picked.has(s)}
              disabled={why !== null}
              onChange={e => toggle(s, e.target.checked)}
              label={
                <>
                  {PACK_SECTION_LABEL[s]}
                  {why && <span className="block text-[12.5px] text-muted">{why}</span>}
                </>
              }
            />
          );
        })}
      </fieldset>
      <p className="mb-3 text-[12.5px] text-muted">
        Phone numbers and emails are always masked in the pack. A section that cannot be read is printed as
        &quot;Data unavailable&quot;.
      </p>
      {!caps.pack.generate && <Alert tone="warn">{PACK_BLOCKED_TEXT[caps.pack.blocked ?? 'EXPORTS']}</Alert>}
      {error && <Alert tone="bad">{error}</Alert>}
      <Button type="submit" block loading={busy} disabled={!caps.pack.generate}>
        Generate PDF
      </Button>
    </form>
  );
}

/** Why the pack cannot be made, by `caps.pack.blocked`. */
export const PACK_BLOCKED_TEXT: Record<'PLAN' | 'PERMISSION' | 'EXPORTS', string> = {
  PLAN: 'The committee pack is part of the Premium plan, so it cannot be made on your plan.',
  PERMISSION: 'Making the pack needs the rights to export reports and view accounts. Ask your society admin.',
  EXPORTS: 'Exports are not part of your plan right now, so the pack cannot be made.',
};

/**
 * Spec 11.6 committee pack builder (F19, Premium `reports.monthly_committee_pack_pdf`): month (default last month,
 * not in the future), section checkboxes (sections the plan or the viewer's permissions do not allow are disabled with
 * the reason), "Generate PDF" starts the PDF export job of `advanced.committee_pack`, then its progress through
 * part c's `ExportProgress` (inline: polling, Download, Cancel, the sections replaced by "Data unavailable").
 */
export function CommitteePackDrawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [jobId, setJobId] = useState<string | null>(null);
  const close = () => {
    setJobId(null);
    onClose();
  };
  return (
    <Drawer
      open={open}
      onClose={close}
      title="Committee pack"
      description="One PDF with the month's figures for the committee meeting."
    >
      {jobId ? (
        <>
          <ExportProgress jobId={jobId} inline onClose={() => setJobId(null)} />
          <p className="mb-3 text-[13px] text-muted">
            You can close this. The file also appears in My exports when it is ready.
          </p>
          <Button size="sm" variant="ghost" onClick={() => setJobId(null)}>
            Make another pack
          </Button>
        </>
      ) : (
        <PackForm onStarted={setJobId} />
      )}
    </Drawer>
  );
}
