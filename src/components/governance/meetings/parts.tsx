'use client';
/**
 * Part A screen pieces shared by the meetings, resolutions, action items and settings screens: India-time date and
 * time helpers, the load state (skeleton, plan card, error with `requestId`, empty), the stale banner, an action
 * runner with busy / error / stale state and a member search for invitees and action item owners.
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
import { governancePeopleService } from '@/services/governance.meetings';
import { governanceError, isPlanError, isStale, plainGovernanceError } from '../format';

export const meetingHref = (id: number, tab?: string) =>
  `/admin/governance/meetings/${id}${tab ? `?tab=${tab}` : ''}`;
export const runHref = (id: number) => `/admin/governance/meetings/${id}/run`;

// ---------------------------------------------------------------- society time (Asia/Kolkata, spec 11.3)

const TZ = 'Asia/Kolkata';
/** "30 Nov 2026, 11:00 am" in society time. */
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
/** "11:00 am" in society time. */
export function timeOf(iso: string | null | undefined): string {
  if (!iso) return '-';
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? '-'
    : d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', timeZone: TZ });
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
  if (Number.isNaN(t)) return '';
  return new Date(t + 330 * 60_000).toISOString().slice(0, 16);
}
/** Society-local date (`YYYY-MM-DD`) of an instant. */
export const localDateOf = (iso: string) => isoToLocal(iso).slice(0, 10);

// ---------------------------------------------------------------- load state

/** Skeleton rows, the plan card on a 402, the error with its `requestId`, an empty state or the content. */
export function GovLoad<T>({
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
        error={plainGovernanceError(load.error)}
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
 * Runs screen actions: one busy key at a time, the error in plain words (section 12, `requestId` kept by the
 * `ErrorState` of loads), `409 STALE_VERSION` raised as `stale`. `run` resolves true when the call worked.
 */
export function useActions(reload: () => void) {
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [stale, setStale] = useState(false);
  const fail = useCallback((e: unknown) => {
    if (isStale(e)) setStale(true);
    else setError(governanceError(e));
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
    clearError: () => setError(null),
    banner: (
      <>
        {stale && <StaleBanner onReload={() => (setStale(false), reload())} />}
        {error && (
          <div className="mb-3" data-testid="governance-action-error">
            <Alert tone="bad">{error}</Alert>
          </div>
        )}
      </>
    ),
  };
}

// ---------------------------------------------------------------- member search

export interface MemberPick {
  userId: number;
  name: string;
  detail: string | null;
}

/**
 * Searches the society's active members by name with the governance people picker (`GET /governance/people`,
 * purpose MEETING_INVITEE, 22.1 D25; works for a Secretary without `GET /members`) and hands one pick to `onPick`.
 * `exclude` hides people already chosen; `meetingId` leaves out people already invited to that meeting (invitee
 * adds only: presenters and action-item owners are usually invitees).
 */
export function MemberSearch({
  label = 'Find a member',
  onPick,
  exclude = [],
  meetingId,
  error,
}: {
  label?: string;
  onPick: (m: MemberPick) => void;
  exclude?: number[];
  meetingId?: number;
  error?: string | null;
}) {
  const [q, setQ] = useState('');
  const [found, setFound] = useState<MemberPick[] | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const search = async (text: string) => {
    setQ(text);
    setFailed(null);
    if (text.trim().length < 2) {
      setFound(null);
      return;
    }
    try {
      const r = await governancePeopleService.search({
        purpose: 'MEETING_INVITEE',
        q: text.trim(),
        meetingId,
        limit: 8,
      });
      setFound(r.items.map(m => ({ userId: m.userId, name: m.name, detail: m.unitLabel ?? m.roleName })));
    } catch (e) {
      setFound([]);
      setFailed(governanceError(e));
    }
  };
  const list = (found ?? []).filter(m => !exclude.includes(m.userId));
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
          aria-label="Members found"
          className="-mt-2 mb-3 divide-y divide-[var(--line)] rounded-[14px] border border-[var(--line)] bg-white/70"
        >
          {list.length === 0 && <li className="px-3 py-2 text-[13.5px] text-muted">Nobody found.</li>}
          {list.map(m => (
            <li key={m.userId}>
              <button
                type="button"
                className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-[14px] hover:bg-black/5"
                onClick={() => {
                  onPick(m);
                  setQ('');
                  setFound(null);
                }}
              >
                <span className="font-semibold">{m.name}</span>
                {m.detail && <span className="text-[12.5px] text-muted">{m.detail}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Small "count" tile for a summary row (quorum, RSVP). */
export function Stat({ label, value, tone }: { label: string; value: ReactNode; tone?: 'ok' | 'warn' }) {
  return (
    <div className="rounded-[14px] bg-white/60 px-3 py-2">
      <p className="text-[12px] uppercase tracking-wide text-muted">{label}</p>
      <p
        className={`text-[20px] font-bold ${tone === 'ok' ? 'text-[#14583a]' : tone === 'warn' ? 'text-[#6f4200]' : ''}`}
      >
        {value}
      </p>
    </div>
  );
}
