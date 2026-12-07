'use client';
/**
 * Module 22 part D pieces shared by the resident screens: society-time labels, the per-block error of the
 * governance home, the people picker (proxy holder, proposer, seconder) and the proxy card used by meetings,
 * polls and elections (BR-22-21, BR-22-72).
 */
import Link from 'next/link';
import { useRef, useState, type ReactNode } from 'react';
import { EmptyState } from '@/components/common/EmptyState';
import { ErrorState } from '@/components/common/ErrorState';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Input } from '@/components/ui/Input';
import { fileUploadAvailable, uploadFile } from '@/lib/fileUpload';
import { meGovernanceService } from '@/services/governance.me';
import type { PeoplePurpose, PersonPick, ProxyInfo, ProxyInput } from '@/types/governance';
import {
  GOVERNANCE_DOC_ACCEPT,
  GOVERNANCE_DOC_MAX_BYTES,
  GOVERNANCE_ERROR_TEXT,
  PROXY_STATUS_CHIP,
  governanceError,
  plainGovernanceError,
} from '../format';

const TZ = 'Asia/Kolkata';
/** "30 Nov 2026, 11:00 am" in society time (spec 11.3). */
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
/** "12 Nov 2026" from `YYYY-MM-DD` or an instant. */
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

/** The venue QR token from a scanned text: the `t` (or `token`) parameter of the QR URL, else the text itself. */
export function tokenFromQr(text: string): string {
  const raw = text.trim();
  try {
    const u = new URL(raw);
    return u.searchParams.get('t') ?? u.searchParams.get('token') ?? '';
  } catch {
    return raw;
  }
}

/** A list or detail load: skeleton, error with retry and `requestId`, or the content. */
export function Loading({ label = 'Loading' }: { label?: string }) {
  return <div aria-busy="true" aria-label={label} className="skeleton h-24 w-full rounded-[14px]" />;
}
export function LoadError({ error, retry }: { error: unknown; retry: () => void }) {
  return (
    <ErrorState
      error={plainGovernanceError(error)}
      action={
        <Button size="sm" onClick={retry}>
          Try again
        </Button>
      }
    />
  );
}
/** A home block the server could not build (8.8: each block fails on its own). */
export function BlockError({ code }: { code: string }) {
  return code === 'FEATURE_NOT_IN_PLAN' ? (
    <EmptyState title="Not in your plan" text="Your society's plan does not include this part." />
  ) : (
    <p role="alert" className="py-3 text-[14px] text-bad">
      This part could not load. Pull to refresh or try again later.
    </p>
  );
}

/** A list row linking to a detail (resident app cards, 390 px first). */
export function Row({ href, children }: { href: string; children: ReactNode }) {
  return (
    <li>
      <Link
        href={href}
        className="flex flex-col gap-1 rounded-[14px] px-3 py-3 hover:bg-black/[0.03] focus-visible:bg-black/[0.03]"
      >
        {children}
      </Link>
    </li>
  );
}

/** Two-way segmented switch ("Upcoming" / "Past", "Open" / "Past"). */
export function Segments<K extends string>({
  value,
  onChange,
  items,
  label,
}: {
  value: K;
  onChange: (k: K) => void;
  items: [K, string][];
  label: string;
}) {
  return (
    <div role="tablist" aria-label={label} className="mb-4 inline-flex rounded-full bg-black/[0.06] p-1">
      {items.map(([k, text]) => (
        <button
          key={k}
          type="button"
          role="tab"
          aria-selected={value === k}
          onClick={() => onChange(k)}
          className={`rounded-full px-4 py-1.5 text-[14px] font-semibold ${
            value === k ? 'bg-white text-ink shadow-sm' : 'text-muted'
          }`}
        >
          {text}
        </button>
      ))}
    </div>
  );
}

/** Previous / next when a list has more than one page. */
export function Pager({
  page,
  totalPages,
  onPage,
}: {
  page: number;
  totalPages: number | undefined;
  onPage: (p: number) => void;
}) {
  if (!totalPages || totalPages <= 1) return null;
  return (
    <div className="mt-3 flex items-center justify-between gap-2">
      <Button size="sm" variant="glass" disabled={page <= 1} onClick={() => onPage(page - 1)}>
        Previous
      </Button>
      <span className="text-[13px] text-muted">
        Page {page} of {totalPages}
      </span>
      <Button size="sm" variant="glass" disabled={page >= totalPages} onClick={() => onPage(page + 1)}>
        Next
      </Button>
    </div>
  );
}

/**
 * Picks a person from `GET /me/governance/people` (22.1): the people the caller may name as proxy holder
 * (`*_PROXY`) or sponsor (`ELECTION_SPONSOR`, eligible roll people) for the meeting, poll or election `refId`.
 * The server never offers the caller; `exclude` hides people already chosen in the same form.
 */
export function PeoplePicker({
  label,
  purpose,
  refId,
  value,
  onChange,
  exclude = [],
  error,
}: {
  label: string;
  purpose: PeoplePurpose;
  refId: number;
  value: PersonPick | null;
  onChange: (p: PersonPick | null) => void;
  exclude?: number[];
  error?: string | null;
}) {
  const [q, setQ] = useState('');
  const [found, setFound] = useState<PersonPick[] | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const seq = useRef(0);
  async function search(text: string) {
    setQ(text);
    setFailed(null);
    const mine = ++seq.current;
    if (text.trim().length < 2) {
      setFound(null);
      return;
    }
    try {
      const list = await meGovernanceService.people({ purpose, refId, q: text.trim(), limit: 8 });
      if (mine === seq.current) setFound(list);
    } catch (e) {
      if (mine !== seq.current) return;
      setFound([]);
      setFailed(governanceError(e));
    }
  }
  if (value)
    return (
      <div className="mb-3">
        <p className="mb-1 text-[14px] font-semibold">{label}</p>
        <div className="flex flex-wrap items-center gap-2 rounded-[14px] bg-white/70 px-3 py-2">
          <span className="text-[14px] font-semibold">{value.name}</span>
          {value.unitLabel && <span className="text-[12.5px] text-muted">{value.unitLabel}</span>}
          <Button
            size="sm"
            variant="glass"
            onClick={() => onChange(null)}
            aria-label={`Change ${label.toLowerCase()}`}
          >
            Change
          </Button>
        </div>
        {error && <p className="mt-1 text-[13px] text-[#9b1c1c]">{error}</p>}
      </div>
    );
  const list = (found ?? []).filter(p => !exclude.includes(p.userId));
  return (
    <div>
      <Input
        label={label}
        type="search"
        value={q}
        onChange={e => void search(e.target.value)}
        error={error ?? failed ?? undefined}
        hint="Type at least 2 letters of the name or the flat."
        required
      />
      {found && (
        <ul
          aria-label={`${label}: people found`}
          className="-mt-2 mb-3 divide-y divide-[var(--line)] rounded-[14px] border border-[var(--line)] bg-white/70"
        >
          {list.length === 0 && <li className="px-3 py-2 text-[13.5px] text-muted">Nobody found.</li>}
          {list.map(p => (
            <li key={p.userId}>
              <button
                type="button"
                className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-[14px] hover:bg-black/5"
                onClick={() => {
                  onChange(p);
                  setQ('');
                  setFound(null);
                }}
              >
                <span className="font-semibold">{p.name}</span>
                {p.unitLabel && <span className="text-[12.5px] text-muted">{p.unitLabel}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/**
 * My proxy for a meeting, poll or election (BR-22-21 / 72): status, holder, the form to name a holder (with an
 * optional signed form, purpose `GOVERNANCE_DOCUMENT`) and withdraw while it is open. The server checks the
 * deadline, the holder and the limits.
 */
export function ProxyCard({
  purpose,
  refId,
  proxy,
  deadlineAt,
  canAct,
  appoint,
  withdraw,
  onDone,
}: {
  /** People picker scope: the meeting, poll or election the proxy is for. */
  purpose: Extract<PeoplePurpose, 'MEETING_PROXY' | 'POLL_PROXY' | 'ELECTION_PROXY'>;
  refId: number;
  proxy: ProxyInfo | null;
  deadlineAt?: string | null;
  canAct: boolean;
  appoint: (body: ProxyInput) => Promise<unknown>;
  withdraw: () => Promise<unknown>;
  onDone: () => void;
}) {
  const [holder, setHolder] = useState<PersonPick | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const status = proxy?.status ?? 'NONE';
  const open = status === 'PENDING_VERIFICATION' || status === 'VERIFIED';
  const [chip, tone] = PROXY_STATUS_CHIP[status];

  async function submit() {
    const id = holder?.userId;
    if (!id) {
      setFieldError('Choose the person who will hold your proxy.');
      return;
    }
    if (file && file.size > GOVERNANCE_DOC_MAX_BYTES) {
      setFieldError('The proxy form must be 10 MB or smaller.');
      return;
    }
    setFieldError(null);
    setProblem(null);
    setBusy(true);
    try {
      const proxyFileId = file ? (await uploadFile(file, 'GOVERNANCE_DOCUMENT')).fileId : undefined;
      await appoint(proxyFileId ? { holderUserId: id, proxyFileId } : { holderUserId: id });
      setHolder(null);
      setFile(null);
      onDone();
    } catch (e) {
      setProblem(governanceError(e));
    } finally {
      setBusy(false);
    }
  }
  async function cancel() {
    setProblem(null);
    setBusy(true);
    try {
      await withdraw();
      onDone();
    } catch (e) {
      setProblem(governanceError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <Chip tone={tone}>{chip}</Chip>
        {proxy?.holderName && <span className="text-[14px]">Held by {proxy.holderName}</span>}
      </div>
      {deadlineAt && (
        <p className="mb-2 text-[13px] text-muted">
          Proxies close {whenText(deadlineAt)} (server time decides).
        </p>
      )}
      {status === 'REJECTED' && proxy?.rejectReason && (
        <Alert tone="warn">Your proxy was rejected: {proxy.rejectReason}</Alert>
      )}
      {problem && <Alert tone="bad">{problem}</Alert>}
      {canAct && open && (
        <Button variant="danger-soft" size="sm" loading={busy} onClick={cancel}>
          Withdraw proxy
        </Button>
      )}
      {canAct && !open && (
        <div className="mt-2">
          <PeoplePicker
            label="Proxy holder"
            purpose={purpose}
            refId={refId}
            value={holder}
            onChange={setHolder}
            error={fieldError}
          />
          {fileUploadAvailable() && (
            <label className="mb-3 block text-[14px]">
              <span className="mb-1 block font-semibold">Signed proxy form (optional)</span>
              <input
                type="file"
                accept={GOVERNANCE_DOC_ACCEPT}
                onChange={e => setFile(e.target.files?.[0] ?? null)}
              />
            </label>
          )}
          <Button loading={busy} onClick={submit} block>
            Appoint proxy
          </Button>
        </div>
      )}
    </div>
  );
}

/** The section 12 text of `REAUTH_REQUIRED` when the step-up was not finished. */
export const REAUTH_TEXT = GOVERNANCE_ERROR_TEXT.REAUTH_REQUIRED;
