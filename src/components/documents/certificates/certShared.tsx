'use client';
/**
 * Module 23 part FE-b pieces shared by the certificate screens (admin desk, resident pages): the load state
 * (skeleton, plan card, error with `requestId`, empty), an action runner with busy / error / stale state, society-time
 * date labels, the `details` list of a request (spec 8.5 keys), the status timeline and the download opener.
 */
import { useCallback, useState, type ReactNode } from 'react';
import { EmptyState } from '@/components/common/EmptyState';
import { ErrorState } from '@/components/common/ErrorState';
import { KV } from '@/components/residents/common';
import { PlanLocked } from '@/components/subscription/FeatureGate';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { useToast } from '@/components/ui/Toast';
import type { Loaded } from '@/hooks/useLoad';
import { inr } from '@/lib/money';
import type { CertificateRequestStatus, CertificateTimelineEvent, DownloadUrl } from '@/types/documents';
import {
  CERTIFICATE_STATUS_CHIP,
  DUPLICATE_REASON_LABEL,
  documentsError,
  isPlanError,
  isStale,
  plainDocumentsError,
} from '../format';

const TZ = 'Asia/Kolkata';

/** "12 Nov 2026" from `YYYY-MM-DD` or an instant, in society time. */
export function dayText(v: string | null | undefined): string {
  if (!v) return '-';
  const d = new Date(/^\d{4}-\d{2}-\d{2}$/.test(v) ? `${v}T00:00:00+05:30` : v);
  if (Number.isNaN(d.getTime())) return '-';
  return new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: TZ,
  }).format(d);
}
/** "12 Nov 2026, 11:00 am" in society time. */
export function whenText(iso: string | null | undefined): string {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '-';
  return new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZone: TZ,
  }).format(d);
}

/** Skeleton rows, the plan card on a 402, the error with its `requestId`, an empty state or the content. */
export function CertLoad<T>({
  load,
  feature,
  empty,
  isEmpty,
  rows = 3,
  children,
}: {
  load: Loaded<T | null>;
  feature: string;
  empty?: { title: string; text?: string; action?: ReactNode };
  isEmpty?: (data: T) => boolean;
  rows?: number;
  children: (data: T) => ReactNode;
}) {
  if (load.error != null) {
    if (isPlanError(load.error)) return <PlanLocked title={feature} />;
    return (
      <ErrorState
        error={plainDocumentsError(load.error)}
        action={
          <Button size="sm" onClick={load.reload}>
            Try again
          </Button>
        }
      />
    );
  }
  if (load.loading || load.data === null)
    return (
      <div aria-busy="true" aria-label="Loading">
        {Array.from({ length: rows }, (_, i) => (
          <div key={i} className="skeleton mb-2 h-12 w-full" data-testid="skeleton-row" />
        ))}
      </div>
    );
  const data = load.data as T;
  if (empty && isEmpty?.(data)) return <EmptyState {...empty} />;
  return <>{children(data)}</>;
}

/**
 * Runs screen actions: one busy key at a time, the error in plain words (section 12), `409 STALE_VERSION` as a
 * reload banner. `run` resolves true when the call worked.
 */
export function useCertActions(reload: () => void) {
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [stale, setStale] = useState(false);
  const run = useCallback(
    async (key: string, fn: () => Promise<unknown>, done?: string) => {
      setBusy(key);
      setError(null);
      try {
        await fn();
        if (done) toast.show(done);
        reload();
        return true;
      } catch (e) {
        if (isStale(e)) setStale(true);
        else setError(documentsError(e));
        return false;
      } finally {
        setBusy(null);
      }
    },
    [reload, toast],
  );
  return {
    busy,
    run,
    banner: (
      <>
        {stale && (
          <div className="mb-3">
            <Alert tone="warn">
              Someone else changed this just now.{' '}
              <button
                type="button"
                className="font-semibold underline"
                onClick={() => (setStale(false), reload())}
              >
                Reload
              </button>
            </Alert>
          </div>
        )}
        {error && (
          <div className="mb-3" data-testid="certificate-action-error">
            <Alert tone="bad">{error}</Alert>
          </div>
        )}
      </>
    ),
  };
}

/** Opens a signed download URL (`{ url }` of `…/download-url`) in a new tab. */
export async function openDownload(get: () => Promise<DownloadUrl>) {
  const r = await get();
  if (r.url) window.open(r.url, '_blank', 'noopener');
}

// ---------------------------------------------------------------- details (spec 8.5)

const DETAIL_LABEL: Record<string, string> = {
  buyerName: 'Buyer',
  expectedSaleDate: 'Expected sale date',
  remarks: 'Remarks',
  tenantName: 'Tenant',
  tenantMobile: 'Tenant mobile',
  startDate: 'Licence from',
  endDate: 'Licence until',
  lenderName: 'Bank or lender',
  loanAmountPaise: 'Loan amount',
  loanPurpose: 'Loan purpose',
  addressUse: 'Needed for',
  asOnDate: 'Dues as on',
  membershipUse: 'Needed for',
  shareCertificateId: 'Share certificate',
  reason: 'Reason',
  indemnityFileId: 'Indemnity bond',
};
const DATE_KEYS = new Set(['expectedSaleDate', 'startDate', 'endDate', 'asOnDate']);

/** One `details` value as text (money, dates, duplicate reason, attached file). */
export function detailValue(key: string, v: unknown): string {
  if (v == null || v === '') return '-';
  if (key === 'loanAmountPaise') return inr(Number(v));
  if (DATE_KEYS.has(key)) return dayText(String(v));
  if (key === 'reason') return DUPLICATE_REASON_LABEL[v as keyof typeof DUPLICATE_REASON_LABEL] ?? String(v);
  if (key === 'indemnityFileId') return 'Attached';
  if (key === 'shareCertificateId') return `#${String(v)}`;
  return String(v);
}

/** The request's `details` as label / value rows (keys of spec 8.5 in their order). */
export function DetailsList({ details }: { details: Record<string, unknown> }) {
  const keys = Object.keys(details).filter(k => details[k] != null && details[k] !== '');
  if (keys.length === 0) return null;
  return (
    <dl aria-label="Certificate details">
      {keys.map(k => (
        <KV key={k} label={DETAIL_LABEL[k] ?? k}>
          {detailValue(k, details[k])}
        </KV>
      ))}
    </dl>
  );
}

/** Status changes of a request, oldest first (`timeline` of the detail; no reporter, no other flats). */
export function Timeline({ events }: { events: CertificateTimelineEvent[] }) {
  if (events.length === 0) return <p className="text-[13.5px] text-muted">No changes yet.</p>;
  return (
    <ol aria-label="Timeline" className="space-y-2">
      {events.map((e, i) => {
        const chip = CERTIFICATE_STATUS_CHIP[e.status as CertificateRequestStatus];
        return (
          <li key={i} className="flex flex-col rounded-[12px] bg-white/50 px-3 py-2 text-[14px]">
            <span className="font-semibold">{chip ? chip[0] : e.status}</span>
            <span className="text-[12.5px] text-muted">{whenText(e.at)}</span>
            {e.note && <span className="text-[13px]">{e.note}</span>}
          </li>
        );
      })}
    </ol>
  );
}
