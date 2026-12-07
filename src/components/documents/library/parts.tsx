'use client';
/**
 * Part A screen pieces shared by the library, packs, compliance and resident documents screens: the load state
 * (skeleton, plan card on a 402, error with its `requestId`, empty), an action runner with busy / error / stale
 * state, society-time dates, a download opener and the staff picker of compliance owners (`GET /members`, BE README 5).
 */
import { useCallback, useState, type ReactNode } from 'react';
import { EmptyState } from '@/components/common/EmptyState';
import { ErrorState } from '@/components/common/ErrorState';
import { PlanLocked } from '@/components/subscription/FeatureGate';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { useToast } from '@/components/ui/Toast';
import type { Loaded } from '@/hooks/useLoad';
import { accessControlService } from '@/services/access-control.service';
import type { DownloadUrl, Person } from '@/types/documents';
import { documentsError, isPlanError, isStale, plainDocumentsError } from '../format';

// ---------------------------------------------------------------- society time (Asia/Kolkata, spec 11.4)

const TZ = 'Asia/Kolkata';
/** "2 Nov 2026, 11:30 am" in society time. */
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
/** "20 Dec 2026" for a `YYYY-MM-DD` date (no time zone shift). */
export function dayText(date: string | null | undefined): string {
  if (!date || !/^\d{4}-\d{2}-\d{2}/.test(date)) return '-';
  const [y, m, d] = date.slice(0, 10).split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

/** Opens a short-lived download link in a new tab. */
export function openDownload(r: DownloadUrl) {
  window.open(r.url, '_blank', 'noopener');
}

// ---------------------------------------------------------------- load state

/** Skeleton rows, the plan card on a 402, the error with its `requestId`, an empty state or the content. */
export function DocLoad<T>({
  load,
  feature,
  empty,
  isEmpty,
  rows = 3,
  children,
}: {
  /** Readers by id answer `T | null` (nothing to load); null shows the skeleton. */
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
export function useDocActions(reload: () => void) {
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [stale, setStale] = useState(false);
  const fail = useCallback((e: unknown) => {
    if (isStale(e)) setStale(true);
    else setError(documentsError(e));
  }, []);
  const run = useCallback(
    async (key: string, fn: () => Promise<unknown>, done?: string | ((r: unknown) => string)) => {
      setBusy(key);
      setError(null);
      try {
        const r = await fn();
        const msg = typeof done === 'function' ? done(r) : done;
        if (msg) toast.show(msg);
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
          <div className="mb-3" data-testid="documents-action-error">
            <Alert tone="bad">{error}</Alert>
          </div>
        )}
      </>
    ),
  };
}

// ---------------------------------------------------------------- staff picker (compliance owners)

/**
 * Finds active society staff by name (`GET /members?search=&scope=society`, module 03) for compliance owners and
 * backups. The API decides eligibility (`422 OWNER_NOT_ELIGIBLE`: active staff holding `documents.compliance.view`);
 * that error stays visible under the chosen person.
 */
export function StaffPicker({
  label,
  value,
  onChange,
  error,
}: {
  label: string;
  value: Person | null;
  onChange: (p: Person | null) => void;
  error?: string | null;
}) {
  const [q, setQ] = useState('');
  const [found, setFound] = useState<Person[] | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  if (value)
    return (
      <div className="mb-3">
        <p className="flex flex-wrap items-center gap-2 text-[14px]">
          {label}: <span className="font-semibold">{value.name}</span>
          <button
            type="button"
            className="text-[13px] font-semibold text-navy underline"
            onClick={() => onChange(null)}
          >
            Change
          </button>
        </p>
        {error && (
          <p role="alert" className="mt-1 text-[12.5px] font-medium text-bad">
            {error}
          </p>
        )}
      </div>
    );
  const search = async (text: string) => {
    setQ(text);
    setFailed(null);
    if (text.trim().length < 2) {
      setFound(null);
      return;
    }
    try {
      const r = await accessControlService.members({
        search: text.trim(),
        status: 'ACTIVE',
        // Office and committee roles only: guards and work staff never see the compliance calendar.
        scope: 'society',
        limit: 8,
      });
      setFound(r.data.map(m => ({ id: m.userId, name: m.name })));
    } catch (e) {
      setFound([]);
      setFailed(documentsError(e));
    }
  };
  return (
    <div>
      <Input
        label={label}
        type="search"
        value={q}
        onChange={e => void search(e.target.value)}
        error={error ?? failed}
        hint="Type at least 2 letters of a name."
      />
      {found && (
        <ul
          aria-label={`${label}: people found`}
          className="-mt-2 mb-3 divide-y divide-[var(--line)] rounded-[14px] border border-[var(--line)] bg-white/70"
        >
          {found.length === 0 && <li className="px-3 py-2 text-[13.5px] text-muted">Nobody found.</li>}
          {found.map(m => (
            <li key={m.id}>
              <button
                type="button"
                className="w-full px-3 py-2 text-left text-[14px] hover:bg-black/5"
                onClick={() => {
                  onChange(m);
                  setQ('');
                  setFound(null);
                }}
              >
                {m.name}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
