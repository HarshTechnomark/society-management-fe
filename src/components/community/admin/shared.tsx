'use client';
/**
 * Part d shared pieces of Admin › Community (spec 11.8-11.13): labels in plain English (the admin screens of modules
 * 22-24 use plain English, not `t()`), the action runner (toast, spec 12 error text, stale reload), list states, the
 * page pager, the `?open=<id>` reader, the reason dialog (5-300), the user history drawer and the warn / ban form.
 */
import { useSearchParams } from 'next/navigation';
import { useCallback, useState, type ReactNode } from 'react';
import { ConfirmReason } from '@/components/common/ConfirmReason';
import { EmptyState } from '@/components/common/EmptyState';
import { ErrorState } from '@/components/common/ErrorState';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Drawer } from '@/components/ui/Drawer';
import { Input } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { Select } from '@/components/ui/Select';
import { Textarea } from '@/components/ui/Textarea';
import { useToast } from '@/components/ui/Toast';
import { useLoad } from '@/hooks/useLoad';
import { ApiError } from '@/lib/apiClient';
import { accessControlService } from '@/services/access-control.service';
import { residentsService } from '@/services/residents.service';
import { communityErrorText } from '@/services/community/errors';
import { moderationService } from '@/services/community/feed.service';
import {
  REPORT_REASONS,
  type ModerationPathType,
  type PendingTargetType,
  type ReportTargetType,
  type SanctionReason,
  type SanctionType,
} from '@/types/community';
import { formatDateTime, fromLocalInput, toLocalInput } from '../format';
import { useCommunityAccess } from '../hooks';
import { COMMUNITY_PERMS } from '../keys';
import { StatusChip } from '../shared/Chips';

// ---------------------------------------------------------------- labels

export const REASON_LABEL: Record<SanctionReason, string> = {
  SPAM: 'Spam',
  ABUSE: 'Abuse',
  HARASSMENT: 'Harassment',
  SCAM: 'Scam',
  UNSAFE: 'Unsafe',
  PRIVACY: 'Privacy',
  PROHIBITED_ITEM: 'Prohibited item',
  MISLEADING: 'Misleading',
  OTHER: 'Other',
  REPEAT_VIOLATION: 'Repeat violation',
};
export const TARGET_LABEL: Record<ReportTargetType | PendingTargetType, string> = {
  POST: 'Post',
  COMMENT: 'Comment',
  LISTING: 'Listing',
  LOST_FOUND: 'Lost and found',
  USER: 'User',
  GROUP: 'Group',
  EVENT: 'Event proposal',
};
export const SANCTION_LABEL: Record<SanctionType, string> = {
  WARNING: 'Warning',
  POSTING_BAN: 'Posting ban',
};
export const STATUS_REASON_LABEL: Record<string, string> = {
  FIRST_POSTS: 'First posts of a new author',
  ALL: 'Approval for every post',
  APPROVAL_MODE: 'Approval mode',
  SOCIETY_WORD: 'Society word list',
  REPORTS: 'Hidden by reports',
  MODERATOR: 'Hidden by a moderator',
};

/** Moderation path segment of a report or pending target (spec 8.11); USER and EVENT have none. */
export const PATH_OF: Partial<Record<ReportTargetType | PendingTargetType, ModerationPathType>> = {
  POST: 'posts',
  COMMENT: 'comments',
  LISTING: 'listings',
  LOST_FOUND: 'lost-found',
  GROUP: 'groups',
};

export const who = (name: string | null | undefined, unit: string | null | undefined) =>
  [name, unit].filter(Boolean).join(', ');

export const options = <K extends string>(keys: readonly K[], label: (k: K) => string, all?: string) => [
  ...(all ? [{ value: '', label: all }] : []),
  ...keys.map(k => ({ value: k, label: label(k) })),
];

export const isStale = (e: unknown) => e instanceof ApiError && e.code === 'STALE_VERSION';

// ---------------------------------------------------------------- action runner

/**
 * Runs one admin write: busy key while it runs, a toast with `done`, the spec 12 text on failure
 * (`COMMUNITY_SELF_MODERATION`, `COMMUNITY_PIN_LIMIT`, 402, 423, ...), `after()` on success and on a stale version.
 */
export function useRunner(after: () => void) {
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const run = useCallback(
    async (key: string, fn: () => Promise<unknown>, done: string): Promise<boolean> => {
      setBusy(key);
      try {
        await fn();
        toast.show(done);
        after();
        return true;
      } catch (e) {
        toast.show(communityErrorText(e), 'error');
        if (isStale(e)) after();
        return false;
      } finally {
        setBusy(null);
      }
    },
    [toast, after],
  );
  return { busy, run };
}

/**
 * BR-26-23: a moderator never acts on their own content; the API answers 403 COMMUNITY_SELF_MODERATION. `moderationOnly`
 * when the row still offers the owner's own actions (lost-found Mark returned / Close): the note then covers only Hide and
 * Remove and sits under those buttons.
 */
export function OwnContentNote({
  className,
  moderationOnly,
}: {
  className?: string;
  moderationOnly?: boolean;
}) {
  return (
    <p className={`text-[12.5px] text-muted ${className ?? ''}`} data-testid="own-content">
      {moderationOnly
        ? 'This is your own. Another moderator must hide or remove it.'
        : 'This is your own. Another moderator must act on it.'}
    </p>
  );
}

// ---------------------------------------------------------------- list states

export function ListState({
  error,
  loading,
  empty,
  onRetry,
  children,
}: {
  error: unknown;
  loading: boolean;
  empty: string | false;
  onRetry: () => void;
  children: ReactNode;
}) {
  if (error != null)
    return (
      <ErrorState
        error={error}
        title={communityErrorText(error)}
        action={
          <Button size="sm" onClick={onRetry}>
            Try again
          </Button>
        }
      />
    );
  if (loading)
    return (
      <div aria-busy="true" aria-label="Loading" role="status">
        {[0, 1, 2].map(i => (
          <div key={i} className="skeleton mb-2 h-12 w-full" data-testid="skeleton-row" />
        ))}
      </div>
    );
  if (empty) return <EmptyState title={empty} />;
  return <>{children}</>;
}

/** Page pager for spec 8.0 `Page<T>` lists. */
export function Pager({
  page,
  limit,
  total,
  onPage,
}: {
  page: number;
  limit: number;
  total: number;
  onPage: (p: number) => void;
}) {
  const pages = Math.max(1, Math.ceil(total / Math.max(1, limit)));
  if (pages <= 1) return null;
  return (
    <nav
      aria-label="Pagination"
      className="flex items-center justify-between gap-3 pt-3 text-[13px] text-muted"
    >
      <span>
        Page {page} of {pages} ({total})
      </span>
      <span className="flex gap-2">
        <Button size="xs" variant="ghost" disabled={page <= 1} onClick={() => onPage(page - 1)}>
          Previous
        </Button>
        <Button size="xs" variant="ghost" disabled={page >= pages} onClick={() => onPage(page + 1)}>
          Next
        </Button>
      </span>
    </nav>
  );
}

/** A plain table (desktop) that scrolls sideways at tablet width. */
export function Table({ caption, head, children }: { caption: string; head: string[]; children: ReactNode }) {
  return (
    <div className="relative overflow-x-auto" data-testid="table-scroll">
      <table className="w-full min-w-[760px] border-collapse text-left text-[14px]">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr className="border-b border-[var(--line)] text-[12px] font-semibold uppercase tracking-wide text-muted">
            {head.map((h, i) => (
              <th key={i} scope="col" className="px-3 py-2.5">
                {h || <span className="sr-only">Actions</span>}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}
export const Td = ({ children, className = '' }: { children?: ReactNode; className?: string }) => (
  <td className={`border-b border-[var(--line)] px-3 py-2.5 align-middle ${className}`}>{children}</td>
);

/** Filter row above a table. */
export const Filters = ({ children }: { children: ReactNode }) => (
  <div className="mb-3 grid gap-x-3 sm:grid-cols-2 min-[1000px]:grid-cols-4">{children}</div>
);

// ---------------------------------------------------------------- `?open=<id>`

/** Reads a positive integer query param (`open`, `user`) and lets the screen clear it. */
export function useQueryId(name: string): [number | null, (id: number | null) => void] {
  const raw = useSearchParams()?.get(name) ?? null;
  const parsed = raw && /^[1-9]\d{0,15}$/.test(raw) ? Number(raw) : null;
  const [id, setId] = useState<number | null>(parsed);
  const [seen, setSeen] = useState(raw);
  if (raw !== seen) {
    // the bell can change the query on this same page; adjust state during render
    setSeen(raw);
    setId(parsed);
  }
  return [id, setId];
}

// ---------------------------------------------------------------- reason dialog

export interface ReasonAsk {
  title: string;
  description?: string;
  confirm: string;
  /** 0 = optional note. */
  minLength?: number;
  danger?: boolean;
  /** The note field label (default "Reason"). */
  label?: string;
  /** The API's note limit (default 300; the lost-found `returned` note is 200). */
  maxLength?: number;
  /** Resolves `false` when the request failed (`useRunner.run`): the runner has shown the error toast and the dialog stays open. */
  onConfirm: (note: string) => Promise<unknown>;
}

/**
 * A note of 5-300 characters (spec 8.11 remove / reject, 8.12 lift, 8.16 cancel); optional with `minLength 0`. The dialog
 * closes only when the action succeeded, so a refused note can be corrected.
 */
export function ReasonDialog({ ask, onClose }: { ask: ReasonAsk | null; onClose: () => void }) {
  if (!ask) return null;
  return (
    <ConfirmReason
      open
      title={ask.title}
      description={ask.description}
      confirmLabel={ask.confirm}
      variant={ask.danger === false ? 'primary' : 'danger'}
      minLength={ask.minLength ?? 5}
      maxLength={ask.maxLength ?? 300}
      label={ask.label}
      disableUntilValid
      onCancel={onClose}
      onConfirm={async note => {
        if ((await ask.onConfirm(note)) !== false) onClose();
      }}
    />
  );
}

// ---------------------------------------------------------------- user history (8.12)

/** `GET /community/moderation/users/:userId`: removals in 90 days, warnings in 180, active ban, last sanctions. */
export function UserHistoryDrawer({
  userId,
  onClose,
  onSanction,
}: {
  userId: number | null;
  onClose: () => void;
  onSanction?: (u: { userId: number; name: string }) => void;
}) {
  const { can } = useCommunityAccess();
  const load = useLoad(() => (userId ? moderationService.user(userId) : Promise.resolve(null)), userId);
  const h = load.data;
  const canSanction = can(COMMUNITY_PERMS.postsEdit) || can(COMMUNITY_PERMS.postsApprove);
  return (
    <Drawer open={userId !== null} onClose={onClose} title={h ? who(h.displayName, h.unitLabel) : 'Resident'}>
      <ListState error={load.error} loading={load.loading} empty={false} onRetry={load.reload}>
        {h && (
          <div data-testid="user-history">
            <dl className="grid grid-cols-2 gap-3 text-[14px]">
              <Stat label="Removed in 90 days" value={h.removed90d} />
              <Stat label="Warnings in 180 days" value={h.warnings180d} />
              <Stat label="Open reports against" value={h.openReportsAgainst} />
              <div className="rounded-[14px] bg-white/50 p-3">
                <dt className="text-[12.5px] text-muted">Posting ban</dt>
                <dd className="font-semibold">
                  {h.activeBan
                    ? h.activeBan.endsAt
                      ? `Until ${formatDateTime(h.activeBan.endsAt)}`
                      : 'Until lifted'
                    : 'None'}
                </dd>
              </div>
            </dl>
            <h3 className="mb-2 mt-5 text-[15px] font-bold">Recent warnings and bans</h3>
            {h.recentSanctions.length === 0 ? (
              <p className="text-[14px] text-muted">No warnings or bans.</p>
            ) : (
              <ul className="grid gap-2">
                {h.recentSanctions.map(s => (
                  <li key={s.id} className="rounded-[14px] bg-white/50 p-3 text-[13.5px]">
                    <span className="flex flex-wrap items-center gap-1.5">
                      <Chip tone={s.sanctionType === 'POSTING_BAN' ? 'bad' : 'warn'}>
                        {SANCTION_LABEL[s.sanctionType]}
                      </Chip>
                      <StatusChip status={s.status} />
                      <span>{REASON_LABEL[s.reasonCode as SanctionReason] ?? s.reasonCode}</span>
                    </span>
                    {s.note && <span className="mt-1 block text-muted">{s.note}</span>}
                    <span className="mt-1 block text-[12.5px] text-muted">
                      {formatDateTime(s.createdAt)}
                      {s.issuedBy ? ` by ${s.issuedBy}` : ''}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            {onSanction && canSanction && (
              <Button
                className="mt-4"
                variant="danger-soft"
                onClick={() => onSanction({ userId: h.userId, name: who(h.displayName, h.unitLabel) })}
              >
                Warn or ban
              </Button>
            )}
          </div>
        )}
      </ListState>
    </Drawer>
  );
}

const Stat = ({ label, value }: { label: string; value: number }) => (
  <div className="rounded-[14px] bg-white/50 p-3">
    <dt className="text-[12.5px] text-muted">{label}</dt>
    <dd className="text-[18px] font-bold">{value}</dd>
  </div>
);

// ---------------------------------------------------------------- warn or ban (8.12)

/** `YYYY-MM-DDTHH:mm` typed in society time → ISO UTC (null when invalid). */
export const istToIso = (local: string): string | null => fromLocalInput(local) || null;
/** ISO → `YYYY-MM-DDTHH:mm` in society time (for `datetime-local` inputs). */
export const isoToIst = toLocalInput;

export interface SanctionTarget {
  userId: number;
  name: string;
  sourceReportId?: number;
}

/** A term with a digit ("A-101", "1204") may be a flat label: the search also looks up flats. */
const looksLikeFlat = (term: string) => /\d/.test(term);

/**
 * Members for the warn-or-ban search. `GET /members` matches names (and the last 4 digits of a mobile) only, and its
 * `locationLabel` is empty for residents, so a flat term also asks `GET /residents?q=` (it matches flat labels; needs
 * `residents.people.view`) and maps each resident with a login to its member row by name.
 */
export async function findMembers(
  term: string,
  canSeeResidents: boolean,
): Promise<{ userId: number; name: string }[]> {
  const byName = accessControlService.members({ search: term, status: 'ACTIVE', limit: 20 });
  const byFlat =
    canSeeResidents && looksLikeFlat(term)
      ? residentsService
          .residents({ q: term, status: 'ACTIVE', hasLogin: true, limit: 10 })
          .then(r => r.items)
          .catch(() => [])
      : Promise.resolve([]);
  const [members, residents] = await Promise.all([byName, byFlat]);
  const out = new Map<number, { userId: number; name: string }>();
  for (const m of members.data)
    out.set(m.userId, { userId: m.userId, name: who(m.name, m.locationLabel) || `User ${m.userId}` });
  const t = term.toLowerCase();
  await Promise.all(
    residents.map(async r => {
      const flats = r.links
        .filter(l => !l.toDate && l.unitLabel.toLowerCase().startsWith(t))
        .map(l => l.unitLabel);
      const label = (flats.length ? flats : r.links.filter(l => !l.toDate).map(l => l.unitLabel)).join(', ');
      const same = await accessControlService
        .members({ search: r.name, status: 'ACTIVE', limit: 5 })
        .then(x => x.data.filter(m => m.name.trim().toLowerCase() === r.name.trim().toLowerCase()))
        .catch(() => []);
      // a name shared by two members cannot be tied to the flat: list both without the flat
      for (const m of same)
        out.set(m.userId, {
          userId: m.userId,
          name: same.length === 1 ? who(m.name, label || m.locationLabel) : who(m.name, m.locationLabel),
        });
    }),
  );
  return [...out.values()];
}

/**
 * "Warn or ban a resident" (11.12, 8.12). Warning needs `community.posts.edit`, ban `community.posts.approve`; the
 * type select only offers what the caller may issue. Without a target it starts with a user search (name or flat,
 * module 03 `/members`); a ban ends at a date and time or "until lifted".
 */
export function SanctionDialog({
  open,
  target,
  onClose,
  onDone,
}: {
  open: boolean;
  target: SanctionTarget | null;
  onClose: () => void;
  onDone: () => void;
}) {
  const { can } = useCommunityAccess();
  const toast = useToast();
  const types: SanctionType[] = [
    ...(can(COMMUNITY_PERMS.postsEdit) ? (['WARNING'] as const) : []),
    ...(can(COMMUNITY_PERMS.postsApprove) ? (['POSTING_BAN'] as const) : []),
  ];
  const [picked, setPicked] = useState<SanctionTarget | null>(null);
  const [q, setQ] = useState('');
  const [found, setFound] = useState<{ userId: number; name: string }[] | null>(null);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [type, setType] = useState<SanctionType>(types[0] ?? 'WARNING');
  const [reason, setReason] = useState<SanctionReason>('ABUSE');
  const [note, setNote] = useState('');
  const [endMode, setEndMode] = useState<'DATE' | 'LIFTED'>('DATE');
  const [ends, setEnds] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const user = target ?? picked;

  const search = async () => {
    setSearchError(null);
    if (q.trim().length < 2) {
      setSearchError('Type at least 2 characters of a name or flat.');
      return;
    }
    try {
      setFound(await findMembers(q.trim(), can('residents.people.view')));
    } catch (e) {
      setFound([]);
      setSearchError(
        e instanceof ApiError && e.status === 403
          ? 'You cannot search members. Open the resident from a report in Moderation instead.'
          : communityErrorText(e),
      );
    }
  };

  const submit = async () => {
    setError(null);
    if (!user) return setError('Choose a resident.');
    const n = note.trim();
    if (n.length < 5 || n.length > 300) return setError('Write a note of 5 to 300 characters.');
    let endsAt: string | null | undefined;
    if (type === 'POSTING_BAN') {
      if (endMode === 'LIFTED') endsAt = null;
      else {
        endsAt = istToIso(ends);
        const min = Date.now() + 3_600_000;
        const max = Date.now() + 365 * 86_400_000;
        if (!endsAt || Date.parse(endsAt) < min || Date.parse(endsAt) > max)
          return setError('Choose an end between 1 hour and 365 days from now, or "Until lifted".');
      }
    }
    setBusy(true);
    try {
      await moderationService.sanction({
        userId: user.userId,
        sanctionType: type,
        reasonCode: reason,
        note: n,
        ...(type === 'POSTING_BAN' ? { endsAt } : {}),
        ...(user.sourceReportId ? { sourceReportId: user.sourceReportId } : {}),
      });
      toast.show(type === 'WARNING' ? 'Warning sent' : 'Posting ban issued');
      setNote('');
      setPicked(null);
      onDone();
    } catch (e) {
      setError(communityErrorText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Warn or ban a resident"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="danger" loading={busy} disabled={!user || types.length === 0} onClick={submit}>
            {type === 'WARNING' ? 'Send warning' : 'Ban from posting'}
          </Button>
        </>
      }
    >
      {types.length === 0 && <Alert tone="warn">You cannot warn or ban residents.</Alert>}
      {user ? (
        <p className="mb-3 flex flex-wrap items-center gap-2 text-[14px]">
          <span className="font-semibold" data-testid="sanction-user">
            {user.name}
          </span>
          {!target && (
            <Button size="xs" variant="ghost" onClick={() => setPicked(null)}>
              Change
            </Button>
          )}
        </p>
      ) : (
        <div className="mb-3">
          <div className="flex items-end gap-2">
            <div className="flex-1">
              <Input
                label="Find a resident (name or flat)"
                value={q}
                onChange={e => setQ(e.target.value)}
                onKeyDown={e => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    void search();
                  }
                }}
              />
            </div>
            <Button className="mb-4" variant="glass" onClick={() => void search()}>
              Search
            </Button>
          </div>
          {searchError && <p className="text-[13px] text-bad">{searchError}</p>}
          {found && found.length === 0 && !searchError && (
            <p className="text-[13px] text-muted">No resident matches.</p>
          )}
          {found && found.length > 0 && (
            <ul className="grid gap-1" aria-label="Matching residents">
              {found.map(f => (
                <li key={f.userId}>
                  <button
                    type="button"
                    className="w-full rounded-[12px] bg-white/60 px-3 py-2 text-left text-[14px] hover:bg-white"
                    onClick={() => setPicked(f)}
                  >
                    {f.name}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      <Select
        label="Type"
        value={type}
        onChange={e => setType(e.target.value as SanctionType)}
        options={types.map(k => ({ value: k, label: SANCTION_LABEL[k] }))}
      />
      <Select
        label="Reason"
        value={reason}
        onChange={e => setReason(e.target.value as SanctionReason)}
        options={options([...REPORT_REASONS, 'REPEAT_VIOLATION'] as SanctionReason[], k => REASON_LABEL[k])}
      />
      {type === 'WARNING' ? (
        <p className="mb-3 text-[13px] text-muted">A warning stays on record for 180 days.</p>
      ) : (
        <>
          <Select
            label="Ends"
            value={endMode}
            onChange={e => setEndMode(e.target.value as 'DATE' | 'LIFTED')}
            options={[
              { value: 'DATE', label: 'At a date and time' },
              { value: 'LIFTED', label: 'Until lifted' },
            ]}
          />
          {endMode === 'DATE' && (
            <Input
              label="Ban ends (society time)"
              type="datetime-local"
              value={ends}
              onChange={e => setEnds(e.target.value)}
            />
          )}
        </>
      )}
      <Textarea
        label="Note to the resident"
        value={note}
        maxLength={300}
        hint={`5 to 300 characters (${note.trim().length}/300).`}
        onChange={e => setNote(e.target.value)}
      />
      {error && (
        <p role="alert" className="text-[13px] font-medium text-bad">
          {error}
        </p>
      )}
    </Modal>
  );
}
