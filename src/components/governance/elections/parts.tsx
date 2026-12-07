'use client';
/**
 * Part C pieces shared by the election screens: the load state with section 12 texts, the status strip
 * (`ELECTION_FLOW`), the timeline list, a member picker (officer, candidate, proposer, seconder), the voter roll
 * table, the ranked tally and the module 10 hand-off card.
 */
import Link from 'next/link';
import { useState, type ReactNode } from 'react';
import { EmptyState } from '@/components/common/EmptyState';
import { ErrorState } from '@/components/common/ErrorState';
import { Card } from '@/components/common/PageHead';
import { PlanLocked } from '@/components/subscription/FeatureGate';
import { Alert } from '@/components/ui/Alert';
import { Button, buttonClasses } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Input } from '@/components/ui/Input';
import { Table, cardTd as td, cardTr as tr } from '@/components/visitors/common';
import { PERMISSIONS } from '@/constants/permissions';
import type { Loaded } from '@/hooks/useLoad';
import { usePermission } from '@/hooks/usePermission';
import { accessControlService } from '@/services/access-control.service';
import { electionsService } from '@/services/governance.elections';
import type {
  CountCategory,
  ElectionRollRow,
  ElectionStatus,
  ElectionTimeline,
  SeatCategory,
  TieBreak,
} from '@/types/governance';
import {
  ELECTION_FLOW,
  ELECTION_STATUS_CHIP,
  INELIGIBLE_REASON_LABEL,
  PROXY_STATUS_CHIP,
  ROLL_STATE_CHIP,
  ELECTION_STAGE_LABEL,
  TIMELINE_KEYS,
  isPlanError,
  plainGovernanceError,
} from '../format';
import { istDateTime, type PickedPerson } from './electionForm';

/** Loading skeleton, upgrade card on 402, error with `requestId`, empty state, or the content (spec 11.3). */
export function GovLoad<T>({
  load,
  feature = 'Elections',
  empty,
  isEmpty,
  children,
}: {
  /** Readers by id load `null` for no id; that shows as loading. */
  load: Loaded<T | null>;
  feature?: string;
  empty?: { title: string; text?: string; action?: ReactNode };
  isEmpty?: (d: T) => boolean;
  children: (d: T) => ReactNode;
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
  // A reload keeps the rows on screen (polling, after a write); only a first load or a new query shows skeletons.
  if (load.data === null)
    return (
      <div aria-busy="true" aria-label="Loading">
        {[0, 1, 2].map(i => (
          <div key={i} className="skeleton mb-2 h-12 w-full" data-testid="skeleton-row" />
        ))}
      </div>
    );
  const data = load.data as T;
  if (empty && isEmpty?.(data)) return <EmptyState {...empty} />;
  return <>{children(data)}</>;
}

/** Status strip of 6.6; a cancelled election shows its chip instead. */
export function ElectionFlow({ status }: { status: ElectionStatus }) {
  if (status === 'CANCELLED') return null;
  const at = ELECTION_FLOW.indexOf(status);
  return (
    <ol aria-label="Election progress" className="mb-4 flex flex-wrap gap-2">
      {ELECTION_FLOW.map((s, i) => (
        <li
          key={s}
          aria-current={i === at ? 'step' : undefined}
          className={`rounded-full px-3 py-1 text-[12.5px] font-semibold ${i <= at ? 'bg-navy text-[#FDF8EE]' : 'bg-white/60 text-muted'}`}
        >
          {ELECTION_STATUS_CHIP[s][0]}
        </li>
      ))}
    </ol>
  );
}

export function StatusChip({ status }: { status: ElectionStatus }) {
  const [label, tone] = ELECTION_STATUS_CHIP[status];
  return <Chip tone={tone}>{label}</Chip>;
}

/** The six stage times in society time. */
export function TimelineList({ t }: { t: ElectionTimeline }) {
  return (
    <dl aria-label="Timeline">
      {TIMELINE_KEYS.map(k => (
        <div
          key={k}
          className="flex flex-wrap justify-between gap-x-4 border-b border-[var(--line)] py-2 text-[14px] last:border-0"
        >
          <dt className="text-muted">{ELECTION_STAGE_LABEL[k]}</dt>
          <dd className="font-semibold">{istDateTime(t[k])}</dd>
        </div>
      ))}
    </dl>
  );
}

export const categoryLabel = (cats: SeatCategory[], key: string) =>
  cats.find(c => c.key === key)?.label ?? key;

/**
 * Pick one person. With `electionId` (paper nomination candidate, proposer, seconder) it searches the people who may
 * cast for an ELIGIBLE roll row, never the officer (22.4 `GET /elections/:id/sponsors`).
 * Without it (returning officer) it searches the module 03 member list by name or mobile digits.
 */
export function MemberPicker({
  label,
  value,
  onPick,
  error,
  hint,
  disabled,
  electionId,
}: {
  label: string;
  value: PickedPerson | null;
  onPick: (p: PickedPerson | null) => void;
  error?: string;
  hint?: string;
  disabled?: boolean;
  electionId?: number;
}) {
  const [q, setQ] = useState('');
  const [found, setFound] = useState<
    { userId: number; name: string; flat: string | null; unitId?: number | null; active: boolean }[] | null
  >(null);
  const search = async (text: string) => {
    setQ(text);
    if (text.trim().length < 2) {
      setFound(null);
      return;
    }
    try {
      if (electionId) {
        const r = await electionsService.sponsors(electionId, { q: text.trim(), limit: 8 });
        setFound(
          r.map(m => ({ userId: m.userId, name: m.name, flat: m.unitLabel, unitId: m.unitId, active: true })),
        );
        return;
      }
      const r = await accessControlService.members({ search: text.trim(), limit: 8 });
      setFound(
        r.data.map(m => ({
          userId: m.userId,
          name: m.name,
          flat: m.locationLabel,
          active: m.status === 'ACTIVE',
        })),
      );
    } catch {
      setFound([]);
    }
  };
  return (
    <div className="mb-2">
      {value && (
        <p className="mb-1 flex flex-wrap items-center gap-2 text-[14px]">
          <span className="text-muted">{label}:</span>
          <span className="font-semibold">{value.name}</span>
          {!disabled && (
            <Button
              size="xs"
              variant="ghost"
              onClick={() => onPick(null)}
              aria-label={`Clear ${label.toLowerCase()}`}
            >
              Change
            </Button>
          )}
        </p>
      )}
      {!value && !disabled && (
        <>
          <Input
            label={label}
            type="search"
            value={q}
            onChange={e => void search(e.target.value)}
            error={error}
            hint={
              hint ??
              (electionId
                ? 'Type a name: only people on the roll.'
                : 'Type a name or the last 4 digits of the mobile.')
            }
          />
          {found && (
            <ul className="mb-3 divide-y divide-[var(--line)] rounded-[14px] border border-[var(--line)] bg-white/70">
              {found.length === 0 && <li className="px-3 py-2 text-[13.5px] text-muted">Nobody found.</li>}
              {found.map((m, i) => (
                <li
                  key={`${m.userId}-${m.unitId ?? i}`}
                  className="flex flex-wrap items-center justify-between gap-2 px-3 py-2"
                >
                  <span className="text-[13.5px]">
                    <span className="font-semibold">{m.name}</span>
                    {m.flat && <span className="block text-muted">{m.flat}</span>}
                  </span>
                  <Button
                    size="xs"
                    variant="glass"
                    disabled={!m.active}
                    aria-label={`Choose ${m.name}${m.unitId && m.flat ? ` (${m.flat})` : ''}`}
                    onClick={() => {
                      onPick(
                        m.unitId != null
                          ? { userId: m.userId, name: m.name, unitId: m.unitId, unitLabel: m.flat }
                          : { userId: m.userId, name: m.name },
                      );
                      setQ('');
                      setFound(null);
                    }}
                  >
                    {m.active ? 'Choose' : 'Not active'}
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      {value && error && (
        <p role="alert" className="text-[12.5px] font-medium text-bad">
          {error}
        </p>
      )}
    </div>
  );
}

/** Voter roll rows: flat, person, state and reason (never an amount), proxy, cast time. Never a choice (BR-22-74). */
export function RollTable({
  rows,
  actions,
}: {
  rows: ElectionRollRow[];
  actions?: (r: ElectionRollRow) => ReactNode;
}) {
  return (
    <Table
      cards
      caption="Voter roll"
      head={['Flat', 'Voter', 'State', 'Proxy', 'Voted', ...(actions ? [''] : [])]}
    >
      {rows.map(r => {
        const [label, tone] = ROLL_STATE_CHIP[r.state];
        const [pl, pt] = PROXY_STATUS_CHIP[r.proxy.status];
        return (
          <tr key={r.id} className={tr}>
            <td data-label="Flat" className={td}>
              {r.unitLabel ?? r.voterKey}
            </td>
            <td data-label="Voter" className={td}>
              {r.personName ?? '-'}
              {/* The BE roll row may leave `eligibleAs` out (the mapper then says OWNER): only a tenant is marked. */}
              {r.eligibleAs === 'TENANT' && <span className="block text-[12.5px] text-muted">Tenant</span>}
            </td>
            <td data-label="State" className={td}>
              <Chip tone={tone}>{label}</Chip>
              {r.ineligibleReason && (
                <span className="block text-[12.5px] text-muted">
                  {INELIGIBLE_REASON_LABEL[r.ineligibleReason]}
                </span>
              )}
              {r.rollNote && <span className="block text-[12.5px] text-muted">Note: {r.rollNote}</span>}
            </td>
            <td data-label="Proxy" className={td}>
              {r.proxy.status === 'NONE' ? (
                '-'
              ) : (
                <>
                  <Chip tone={pt}>{pl}</Chip>
                  {r.proxy.holderName && (
                    <span className="block text-[12.5px] text-muted">Holder: {r.proxy.holderName}</span>
                  )}
                </>
              )}
            </td>
            <td data-label="Voted" className={td}>
              {r.castAt ? `${istDateTime(r.castAt)}${r.castChannel === 'PROXY' ? ' (proxy)' : ''}` : '-'}
            </td>
            {actions && (
              <td data-label="" className={td}>
                {actions(r)}
              </td>
            )}
          </tr>
        );
      })}
    </Table>
  );
}

/** Ranked tally per category; tied rows straddling the last seat are flagged (BR-22-65 / 66). */
export function TallyView({
  categories,
  drawFor,
  draws = [],
}: {
  categories: CountCategory[];
  /** The tie-break form of a category with a pending tie (officer desk). */
  drawFor?: (c: CountCategory) => ReactNode;
  /** Draws of lots held: the tied candidates show "Won the draw" / "Lost the draw" instead of "Tied". */
  draws?: TieBreak[];
}) {
  /** Ids elected by the draw of a category: the first (seats − clear winners) of the draw order. */
  const drawWinners = (c: CountCategory): Set<number> | null => {
    const d = draws.find(x => x.categoryKey === c.categoryKey);
    if (!d || c.tiePending) return null;
    const clear = c.candidates.filter(x => !x.tieFlag && x.rank > 0 && x.rank <= c.seats).length;
    return new Set(d.order.slice(0, Math.max(0, c.seats - clear)));
  };
  return (
    <div className="flex flex-col gap-4">
      {categories.map(c => {
        const won = drawWinners(c);
        return (
          <section key={c.categoryKey} aria-label={`Tally ${c.label}`}>
            <h3 className="mb-1 flex flex-wrap items-center gap-2 text-[15px] font-bold">
              {c.label}
              <span className="text-[13px] font-normal text-muted">
                {c.seats} {c.seats === 1 ? 'seat' : 'seats'}
              </span>
              {!c.contested && <Chip tone="info">Unopposed</Chip>}
              {c.tiePending && <Chip tone="warn">Tie for the last seat</Chip>}
            </h3>
            {c.candidates.length === 0 ? (
              <p className="text-[13.5px] text-muted">No accepted candidates. The seats stay vacant.</p>
            ) : (
              <Table cards caption={`${c.label} tally`} head={['Rank', 'Candidate', 'Votes', '']}>
                {c.candidates.map(x => (
                  <tr key={x.candidateId} className={tr}>
                    <td data-label="Rank" className={td}>
                      {x.rank || '-'}
                    </td>
                    <td data-label="Candidate" className={td}>
                      {x.name}
                    </td>
                    <td data-label="Votes" className={td}>
                      {c.contested ? x.voteCount : '-'}
                    </td>
                    <td data-label="" className={td}>
                      {x.tieFlag &&
                        (won ? (
                          won.has(x.candidateId) ? (
                            <Chip tone="ok">Won the draw</Chip>
                          ) : (
                            <Chip tone="neutral">Lost the draw</Chip>
                          )
                        ) : (
                          <Chip tone="warn">Tied</Chip>
                        ))}
                      {x.rank > 0 && x.rank <= c.seats && !x.tieFlag && (
                        <Chip tone="ok">Within the seats</Chip>
                      )}
                    </td>
                  </tr>
                ))}
              </Table>
            )}
            {c.tiePending && drawFor?.(c)}
          </section>
        );
      })}
    </div>
  );
}

/**
 * BR-22-67 hand-off: the declaration made a DRAFT committee term in module 10 (source `ELECTION`). Members who
 * can manage the team open it from Team › Committee, where the draft banner leads to "Review the draft".
 */
export function CommitteeHandoff({ termId }: { termId: number | null }) {
  const canTeam = usePermission(PERMISSIONS.settings.members.view);
  if (!termId) return null;
  return (
    <Card title="New committee">
      <Alert tone="ok">
        The winners were handed to the committee module as a draft term. Designations are chosen at the first
        committee meeting.
      </Alert>
      {canTeam ? (
        <Link href="/admin/team?tab=committee" className={`${buttonClasses('primary', 'sm')} mt-3`}>
          Review the draft committee
        </Link>
      ) : (
        <p className="mt-2 text-[13.5px] text-muted">
          A member who manages the team can review and activate it.
        </p>
      )}
    </Card>
  );
}
