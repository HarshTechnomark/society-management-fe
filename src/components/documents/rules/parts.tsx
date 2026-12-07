'use client';
/**
 * Part D screen pieces shared by the rule book, violations, settings and resident rule screens: society-time dates,
 * the load state (skeleton, plan card on a 402, error with its `requestId`, empty), an action runner with busy / error
 * / stale state, the violation step tracker (6.7) and the `RULE_EVIDENCE` multi-file field (0-5 files, spec 2.4).
 */
import { useCallback, useId, useState, type ReactNode } from 'react';
import { EmptyState } from '@/components/common/EmptyState';
import { ErrorState } from '@/components/common/ErrorState';
import { PlanLocked } from '@/components/subscription/FeatureGate';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { cx } from '@/components/ui/cx';
import { useToast } from '@/components/ui/Toast';
import type { Loaded } from '@/hooks/useLoad';
import { fileUploadAvailable, uploadFile } from '@/lib/fileUpload';
import type { DownloadUrl, ViolationStatus, ViolationView } from '@/types/documents';
import {
  RULE_EVIDENCE_ACCEPT,
  RULE_EVIDENCE_MAX_BYTES,
  RULE_EVIDENCE_MAX_FILES,
  VIOLATION_STEPS,
  documentsError,
  isPlanError,
  isStale,
  plainDocumentsError,
} from '../format';

export const RULES_HREF = '/admin/rules';
export const ruleHref = (id: number) => `${RULES_HREF}/${id}`;
export const VIOLATIONS_HREF = '/admin/rules/violations';
export const violationHref = (id: number) => `${VIOLATIONS_HREF}/${id}`;
export const myViolationHref = (id: number) => `/resident/violations/${id}`;

// ---------------------------------------------------------------- society time (Asia/Kolkata, spec 11.4)

const TZ = 'Asia/Kolkata';
/** "2 Dec 2026, 10:30 am" in society time. */
export function dateTime(iso: string | null | undefined): string {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '-';
  return d.toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZone: TZ,
  });
}
/** "9 Dec 2026" for a `YYYY-MM-DD` date (no time zone shift) or an instant (society day). */
export function dayText(v: string | null | undefined): string {
  if (!v) return '-';
  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) {
    const [y, m, d] = v.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      timeZone: 'UTC',
    });
  }
  const d = new Date(v);
  return Number.isNaN(d.getTime())
    ? '-'
    : d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: TZ });
}
/** `YYYY-MM-DD` plus `days`. */
export function addDays(date: string, days: number): string {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}
/** `datetime-local` value (society time) → ISO instant; empty or bad → null. */
export function localToIso(v: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(v)) return null;
  const d = new Date(`${v}:00+05:30`);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}
/** ISO instant → `datetime-local` value in society time. */
export function isoToLocal(iso: string | null | undefined): string {
  if (!iso) return '';
  const t = Date.parse(iso);
  return Number.isNaN(t) ? '' : new Date(t + 330 * 60_000).toISOString().slice(0, 16);
}

/** Rupees as typed ("750", "750.50") → paise; empty or bad → null. */
export function rupeesToPaise(v: string): number | null {
  const t = v.trim();
  if (!/^\d{1,7}(\.\d{1,2})?$/.test(t)) return null;
  return Math.round(Number(t) * 100);
}
export const paiseToRupees = (p: number | null | undefined) =>
  p == null ? '' : (p / 100).toFixed(2).replace(/\.00$/, '');

/** Opens a short-lived download link in a new tab. */
export function openDownload(r: DownloadUrl) {
  window.open(r.url, '_blank', 'noopener');
}

// ---------------------------------------------------------------- load state

/** Skeleton rows, the plan card on a 402, the error with its `requestId`, an empty state or the content. */
export function RuleLoad<T>({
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

export function StaleBanner({ onReload }: { onReload: () => void }) {
  return (
    <div className="mb-3">
      <Alert tone="warn">
        Someone else changed this just now.{' '}
        <button type="button" className="font-semibold underline" onClick={onReload}>
          Reload
        </button>
      </Alert>
    </div>
  );
}

/**
 * Runs screen actions: one busy key at a time, the error in plain words (section 12), `409 STALE_VERSION` raised as
 * `stale`. `run` resolves true when the call worked. Step-up (`401 REAUTH_REQUIRED`) is handled by the API client.
 */
export function useRuleActions(reload: () => void) {
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [stale, setStale] = useState(false);
  const fail = useCallback((e: unknown) => {
    if (isStale(e)) setStale(true);
    else setError(documentsError(e));
  }, []);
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
        fail(e);
        return false;
      } finally {
        setBusy(null);
      }
    },
    [fail, reload, toast],
  );
  return {
    busy,
    error,
    stale,
    run,
    fail,
    banner: (
      <>
        {stale && <StaleBanner onReload={() => (setStale(false), reload())} />}
        {error && (
          <div className="mb-3" data-testid="rules-action-error">
            <Alert tone="bad">{error}</Alert>
          </div>
        )}
      </>
    ),
  };
}

// ---------------------------------------------------------------- step tracker (6.7)

type StepState = 'done' | 'current' | 'todo' | 'skipped';
const FINAL: ViolationStatus[] = ['WARNED', 'FINED', 'APPEAL_PENDING', 'WAIVED', 'DISMISSED', 'CLOSED'];

/** Where a violation stands on `VIOLATION_STEPS` (Reported, Notice, Response, Hearing, Decision, Appeal). */
export function violationSteps(
  v: Pick<
    ViolationView,
    'status' | 'noticeIssuedAt' | 'respondedAt' | 'hearingAt' | 'decision' | 'appealFiledAt' | 'appealOutcome'
  >,
  now = Date.now(),
): StepState[] {
  const decided = FINAL.includes(v.status);
  // A scheduled hearing is done once its time has passed (or the violation is decided), not when it is booked.
  const heard = !!v.hearingAt && (decided || Date.parse(v.hearingAt) <= now);
  const step = (done: boolean): StepState => (done ? 'done' : decided ? 'skipped' : 'todo');
  const appeal: StepState =
    v.appealFiledAt && v.status !== 'APPEAL_PENDING'
      ? 'done'
      : v.status === 'FINED' || v.status === 'APPEAL_PENDING' || !decided
        ? 'todo'
        : 'skipped';
  const states: StepState[] = [
    'done',
    step(!!v.noticeIssuedAt),
    step(!!v.respondedAt),
    step(heard),
    decided ? 'done' : 'todo',
    appeal,
  ];
  // The step the violation waits on now: the first one not done yet.
  const at = states.indexOf('todo');
  if (at >= 0) states[at] = 'current';
  return states;
}

const STEP_STYLE: Record<StepState, string> = {
  done: 'bg-[#dcefe5] text-[#14583a]',
  current: 'bg-navy text-[#FDF8EE]',
  todo: 'bg-white/60 text-muted',
  skipped: 'bg-white/40 text-muted line-through',
};
const STEP_WORD: Record<StepState, string> = {
  done: 'done',
  current: 'now',
  todo: 'not yet',
  skipped: 'skipped',
};

export function StepTracker({ violation }: { violation: Parameters<typeof violationSteps>[0] }) {
  const states = violationSteps(violation);
  return (
    <ol aria-label="Steps" className="mb-4 flex flex-wrap gap-1.5" data-testid="violation-steps">
      {VIOLATION_STEPS.map((s, i) => (
        <li
          key={s}
          aria-current={states[i] === 'current' ? 'step' : undefined}
          className={cx('rounded-full px-3 py-1 text-[12.5px] font-semibold', STEP_STYLE[states[i]])}
        >
          {s}
          <span className="sr-only"> ({STEP_WORD[states[i]]})</span>
        </li>
      ))}
    </ol>
  );
}

// ---------------------------------------------------------------- evidence (RULE_EVIDENCE, 0-5 files)

export interface EvidenceItem {
  key: string;
  name: string;
  fileId: number | null;
  busy: boolean;
  error: string | null;
}

/**
 * Photos, PDF or MP4 (25 MB each, at most 5) uploaded with purpose `RULE_EVIDENCE`. `onChange` gets every row;
 * the form sends the `fileId`s of the finished ones and waits while any is `busy`.
 */
export function EvidenceField({
  items,
  onChange,
  error,
}: {
  items: EvidenceItem[];
  onChange: (next: (prev: EvidenceItem[]) => EvidenceItem[]) => void;
  error?: string | null;
}) {
  const id = useId();
  const available = fileUploadAvailable();
  const full = items.length >= RULE_EVIDENCE_MAX_FILES;
  const add = async (files: File[]) => {
    const room = RULE_EVIDENCE_MAX_FILES - items.length;
    for (const f of files.slice(0, Math.max(0, room))) {
      const key = `${f.name}-${f.size}-${Math.random().toString(36).slice(2, 8)}`;
      const types = RULE_EVIDENCE_ACCEPT.split(',');
      const bad =
        f.type && !types.includes(f.type)
          ? 'Use a photo, a PDF or an MP4 video.'
          : f.size > RULE_EVIDENCE_MAX_BYTES
            ? 'The file is too large. The limit is 25 MB.'
            : null;
      onChange(prev => [...prev, { key, name: f.name, fileId: null, busy: !bad, error: bad }]);
      if (bad) continue;
      try {
        const r = await uploadFile(f, 'RULE_EVIDENCE');
        onChange(prev => prev.map(x => (x.key === key ? { ...x, fileId: r.fileId, busy: false } : x)));
      } catch {
        onChange(prev =>
          prev.map(x =>
            x.key === key ? { ...x, busy: false, error: 'The file could not be uploaded. Try again.' } : x,
          ),
        );
      }
    }
  };
  return (
    <div className="mb-4">
      <label htmlFor={id} className="mb-1.5 block text-[13px] font-semibold">
        Evidence (optional)
      </label>
      <input
        id={id}
        type="file"
        multiple
        accept={RULE_EVIDENCE_ACCEPT}
        disabled={!available || full}
        onChange={e => {
          const files = Array.from(e.target.files ?? []);
          e.target.value = '';
          void add(files);
        }}
        className="block w-full text-[14px]"
      />
      <p className="mt-1.5 text-[12.5px] text-muted">
        Up to 5 photos, PDFs or MP4 videos, 25 MB each. Location data is removed from photos.
      </p>
      {!available && <p className="mt-1.5 text-[12.5px] text-muted">File upload is not available yet.</p>}
      {items.length > 0 && (
        <ul aria-label="Evidence files" className="mt-2 flex flex-col gap-1">
          {items.map(x => (
            <li key={x.key} className="flex items-center justify-between gap-2 text-[13px]">
              <span className={x.error ? 'text-bad' : undefined}>
                {x.name}
                {x.busy ? ' (uploading...)' : x.error ? `: ${x.error}` : ''}
              </span>
              <button
                type="button"
                className="font-semibold text-navy underline"
                onClick={() => onChange(prev => prev.filter(y => y.key !== x.key))}
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}
      {error && (
        <p role="alert" className="mt-1.5 text-[12.5px] font-medium text-bad">
          {error}
        </p>
      )}
    </div>
  );
}
