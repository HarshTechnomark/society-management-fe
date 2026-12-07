'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import { saveBlob } from '@/components/billing/format';
import { ConfirmReason } from '@/components/common/ConfirmReason';
import { ErrorState } from '@/components/common/ErrorState';
import { Card, Page, PageHead } from '@/components/common/PageHead';
import { KV, Segments } from '@/components/residents/common';
import { PlanLocked } from '@/components/subscription/FeatureGate';
import { Alert } from '@/components/ui/Alert';
import { Button, buttonClasses } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Input } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { useToast } from '@/components/ui/Toast';
import { LoadState, Pager, Table, cardTd as td, cardTr as tr } from '@/components/visitors/common';
import { useLoad } from '@/hooks/useLoad';
import { ApiError } from '@/lib/apiClient';
import { inr } from '@/lib/money';
import { pollsService } from '@/services/governance.polls';
import type {
  IntegrityStatus,
  PollDetail,
  PollResults,
  PollRollRow,
  RollPreview,
  RollState,
  Turnout,
} from '@/types/governance';
import {
  AUDIENCE_LABEL,
  INELIGIBLE_REASON_LABEL,
  PASS_RULE_LABEL,
  POLL_OUTCOME_CHIP,
  POLL_STATUS_CHIP,
  PROXY_STATUS_CHIP,
  ROLL_STATE_CHIP,
  VISIBILITY_LABEL,
  bpLabel,
  governanceError,
  isPlanError,
  isStale,
  participationMet,
  plainGovernanceError,
  turnoutLabel,
} from '../format';
import { useEvery, useGovernanceCaps, usePollDetail } from '../hooks';
import { POLLS_HREF, hasTurnout, pollHref } from './PollsScreen';
import { istDateTime } from './pollForm';

/** Turnout refresh while the poll is OPEN (no realtime client yet, spec 9.4 `poll:<id>`). Tests shorten it. */
export const turnoutPoll = { ms: 5000 };

const INTEGRITY_CHIP: Record<IntegrityStatus, [string, 'ok' | 'bad' | 'neutral']> = {
  OK: ['Integrity verified', 'ok'],
  MISMATCH: ['Integrity mismatch', 'bad'],
  UNCHECKED: ['Not checked yet', 'neutral'],
};

/**
 * Spec 11.1 poll detail (`/admin/governance/polls/:id`): settings, roll preview (counts only) and Publish for a
 * DRAFT, live turnout while OPEN (refreshed every few seconds), the frozen roll with proxy verification, results by
 * visibility (BR-22-47; `403 POLL_RESULTS_HIDDEN` → "not available yet"), publish ADMIN_ONLY results, the named
 * ballot CSV (step-up), Close early (FORMAL: step-up and reason, BR-22-51), Cancel, and the seal: roll hash, result
 * hash and the nightly integrity status (BR-22-83).
 */
export function PollDetailScreen({ pollId }: { pollId: number }) {
  const load = usePollDetail(pollId);
  if (load.error) {
    if (isPlanError(load.error)) return <PlanLocked title="Polls" />;
    const notFound = load.error instanceof ApiError && load.error.status === 404;
    return (
      <Page>
        {notFound ? (
          <Card title="Poll not found">
            <p className="mb-3 text-[14px] text-muted">
              It may have been deleted, or it belongs to another society.
            </p>
            <Link href={POLLS_HREF} className="font-semibold text-navy">
              Back to polls
            </Link>
          </Card>
        ) : (
          <ErrorState
            error={plainGovernanceError(load.error)}
            action={
              <Button size="sm" onClick={load.reload}>
                Try again
              </Button>
            }
          />
        )}
      </Page>
    );
  }
  if (load.loading || !load.data)
    return (
      <Page>
        <div aria-busy="true" aria-label="Loading" className="skeleton h-64 w-full" />
      </Page>
    );
  return <Detail poll={load.data} reload={load.reload} />;
}

type Dialog = 'publish' | 'close' | 'cancel' | 'delete' | null;

function Detail({ poll, reload }: { poll: PollDetail; reload: () => void }) {
  const caps = useGovernanceCaps();
  const router = useRouter();
  const toast = useToast();
  const [dialog, setDialog] = useState<Dialog>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [stale, setStale] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Quiet turnout refresh while OPEN; a status change (the close job) reloads the whole poll.
  const [live, setLive] = useState<(Turnout & { version: number }) | null>(null);
  const s = poll.status;
  useEvery(
    () => {
      pollsService.detail(poll.id).then(
        d => {
          if (d.status !== poll.status) reload();
          else setLive({ eligible: d.eligibleCount, voted: d.ballotsCast, version: poll.version });
        },
        () => undefined,
      );
    },
    turnoutPoll.ms,
    s === 'OPEN',
  );
  const turnout: Turnout =
    live && live.version === poll.version ? live : { eligible: poll.eligibleCount, voted: poll.ballotsCast };

  const [label, tone] = POLL_STATUS_CHIP[s];
  const formal = poll.pollKind === 'FORMAL';
  const closed = s === 'CLOSED' || s === 'CLOSED_INVALID';
  const allVoted = turnout.eligible > 0 && turnout.voted >= turnout.eligible;

  const fail = (e: unknown) => {
    if (isStale(e)) {
      setDialog(null);
      setStale(true);
    } else setError(governanceError(e));
  };
  const run = async (key: string, fn: () => Promise<unknown>, done: string) => {
    setBusy(key);
    setError(null);
    try {
      await fn();
      toast.show(done);
      setDialog(null);
      reload();
    } catch (e) {
      fail(e);
      setDialog(null);
    } finally {
      setBusy(null);
    }
  };
  const reasonAction = (fn: (reason: string) => Promise<unknown>, done: string) => async (reason: string) => {
    setError(null);
    try {
      await fn(reason);
      toast.show(done);
      setDialog(null);
      reload();
    } catch (e) {
      fail(e);
      setDialog(null);
    }
  };
  const exportCsv = async () => {
    setBusy('export');
    setError(null);
    try {
      saveBlob(await pollsService.exportCsv(poll.id), `poll-${poll.id}-named-ballots.csv`);
      toast.show('Named ballots exported. The export is recorded in the audit trail.');
    } catch (e) {
      fail(e);
    } finally {
      setBusy(null);
    }
  };

  const actions = (
    <>
      {s === 'DRAFT' && caps.polls.edit && (
        <Link href={`${pollHref(poll.id)}/edit`} className={buttonClasses('glass', 'sm')}>
          Edit
        </Link>
      )}
      {s === 'DRAFT' && caps.polls.publish && (
        <Button size="sm" onClick={() => setDialog('publish')}>
          Publish
        </Button>
      )}
      {s === 'DRAFT' && caps.polls.delete && (
        <Button size="sm" variant="danger-soft" onClick={() => setDialog('delete')}>
          Delete draft
        </Button>
      )}
      {s === 'OPEN' && caps.polls.close && (
        <Button
          size="sm"
          variant="glass"
          disabled={formal && !allVoted}
          title={
            formal && !allVoted ? 'A formal poll closes early only when every voter has voted.' : undefined
          }
          onClick={() => setDialog('close')}
        >
          Close now
        </Button>
      )}
      {(s === 'SCHEDULED' || s === 'OPEN') && caps.polls.cancel && (
        <Button size="sm" variant="danger-soft" onClick={() => setDialog('cancel')}>
          Cancel poll
        </Button>
      )}
    </>
  );

  return (
    <Page>
      <PageHead
        title={poll.title}
        sub={`${formal ? 'Formal sealed poll' : 'Informal poll'} · ${AUDIENCE_LABEL[poll.audience]} · ${
          poll.voteBasis === 'UNIT' ? 'one vote per flat' : 'one vote per member'
        } · ${poll.isAnonymous ? 'anonymous' : 'named'} ballot`}
        actions={actions}
      />
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Chip tone={tone}>{label}</Chip>
        {formal && <Chip tone="gold">Formal</Chip>}
        <Chip tone="neutral">{poll.isAnonymous ? 'Anonymous' : 'Named'}</Chip>
        {poll.outcome && poll.outcome !== 'NO_RULE' && (
          <Chip tone={POLL_OUTCOME_CHIP[poll.outcome][1]}>{POLL_OUTCOME_CHIP[poll.outcome][0]}</Chip>
        )}
        {poll.integrityStatus === 'MISMATCH' && <Chip tone="bad">Integrity mismatch</Chip>}
        <Link href={POLLS_HREF} className="ml-auto text-[13px] font-semibold text-navy">
          All polls
        </Link>
      </div>
      {s === 'OPEN' && formal && caps.polls.close && !allVoted && (
        <p className="mb-3 text-[12.5px] text-muted">
          A formal poll can close early only when every eligible voter has voted; otherwise cancel it.
        </p>
      )}
      {stale && (
        <div className="mb-3">
          <Alert tone="warn">
            Someone else changed this poll just now.{' '}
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
        <div className="mb-3" data-testid="poll-action-error">
          <Alert tone="bad">{error}</Alert>
        </div>
      )}
      {s === 'CANCELLED' && (
        <div className="mb-3">
          <Alert tone="warn">
            Cancelled{poll.cancelledAt ? ` on ${istDateTime(poll.cancelledAt)}` : ''}.
            {poll.cancelReason ? ` Reason: ${poll.cancelReason}` : ''} Results of a cancelled poll are never
            shown.
          </Alert>
        </div>
      )}
      {poll.integrityStatus === 'MISMATCH' && (
        <div className="mb-3">
          <Alert tone="bad">
            The nightly integrity check found that the counts no longer match the sealed result. The chairman
            and secretary were alerted.
          </Alert>
        </div>
      )}

      {hasTurnout(s) && <TurnoutCard poll={poll} turnout={turnout} />}

      <div className="mb-4 grid gap-4 lg:grid-cols-2">
        <Card title="Settings">
          <dl>
            <KV label="Opens">{istDateTime(poll.opensAt)}</KV>
            <KV label="Closes">{istDateTime(poll.closesAt)}</KV>
            <KV label="Choice">
              {poll.choiceType === 'SINGLE' ? 'Pick one' : `Pick ${poll.minChoices} to ${poll.maxChoices}`}
            </KV>
            <KV label="Results visible">{VISIBILITY_LABEL[poll.resultVisibility]}</KV>
            <KV label="Pass rule">{PASS_RULE_LABEL[poll.passRule]}</KV>
            <KV label="Minimum turnout">
              {poll.minParticipationBp ? bpLabel(poll.minParticipationBp) : 'None'}
            </KV>
            <KV label="Eligibility">
              {poll.eligibilityRules?.duesCleared
                ? `Dues cleared (up to ${inr(poll.eligibilityRules.maxDuesPaise)})`
                : 'Everyone in the audience'}
            </KV>
            <KV label="Buildings">
              {poll.buildingIds.length ? `${poll.buildingIds.length} selected` : 'All'}
            </KV>
            <KV label="Vote change">{poll.allowVoteChange ? 'Allowed until close' : 'Not allowed'}</KV>
            {poll.proxyAllowed && <KV label="Proxies">Allowed</KV>}
            {poll.meetingId && (
              <KV label="Meeting">
                <Link href={`/admin/governance/meetings/${poll.meetingId}`} className="text-navy underline">
                  Open the meeting
                </Link>
              </KV>
            )}
          </dl>
          {poll.description && <p className="mt-3 whitespace-pre-line text-[14px]">{poll.description}</p>}
        </Card>
        <Card title="Options">
          <ol className="list-decimal pl-5 text-[14px]">
            {poll.options.map(o => (
              <li key={o.id} className="py-1">
                {o.label}
                {o.isPassOption && (
                  <span className="ml-2">
                    <Chip tone="info">Pass option</Chip>
                  </span>
                )}
                {o.isAbstain && (
                  <span className="ml-2">
                    <Chip tone="neutral">Abstain</Chip>
                  </span>
                )}
              </li>
            ))}
          </ol>
        </Card>
      </div>

      {(s === 'DRAFT' || s === 'SCHEDULED') && <RollPreviewCard pollId={poll.id} />}
      {hasTurnout(s) && (
        <RollCard poll={poll} canVerify={poll.proxyAllowed && caps.polls.proxyVerify} onChanged={reload} />
      )}
      {s !== 'DRAFT' && (
        <ResultsCard
          poll={poll}
          ballots={turnout.voted}
          canPublish={caps.polls.publishResults}
          onPublished={reload}
          exportButton={
            closed && !poll.isAnonymous && !formal && caps.polls.exportNamed ? (
              <Button size="sm" variant="glass" loading={busy === 'export'} onClick={exportCsv}>
                Export named ballots (CSV)
              </Button>
            ) : null
          }
        />
      )}
      {(poll.rollHash || poll.resultHash) && <SealCard poll={poll} />}

      <Modal
        open={dialog === 'publish'}
        onClose={() => setDialog(null)}
        title="Publish this poll?"
        description={`It opens on ${istDateTime(poll.opensAt)}. If that time has passed, voting opens at once. The voter roll is frozen when it opens.`}
        footer={
          <>
            <Button variant="ghost" onClick={() => setDialog(null)}>
              Not now
            </Button>
            <Button
              loading={busy === 'publish'}
              onClick={() =>
                run(
                  'publish',
                  async () => {
                    const d = await pollsService.publish(poll.id, { version: poll.version });
                    return d;
                  },
                  'Poll published.',
                )
              }
            >
              Publish
            </Button>
          </>
        }
      >
        <p className="text-[14px] text-muted">
          {formal
            ? 'A formal poll cannot be edited after it is published.'
            : 'After publishing, only cancel and early close are possible.'}
        </p>
      </Modal>
      <Modal
        open={dialog === 'delete'}
        onClose={() => setDialog(null)}
        title="Delete this draft?"
        footer={
          <>
            <Button variant="ghost" onClick={() => setDialog(null)}>
              Keep it
            </Button>
            <Button
              variant="danger"
              loading={busy === 'delete'}
              onClick={async () => {
                setBusy('delete');
                try {
                  await pollsService.remove(poll.id, { version: poll.version });
                  toast.show('Draft deleted.');
                  router.push(POLLS_HREF);
                } catch (e) {
                  fail(e);
                  setDialog(null);
                } finally {
                  setBusy(null);
                }
              }}
            >
              Delete
            </Button>
          </>
        }
      >
        <p className="text-[14px] text-muted">The draft and its options are removed.</p>
      </Modal>
      {formal ? (
        <ConfirmReason
          open={dialog === 'close'}
          title="Close this formal poll now?"
          description="Every eligible voter has voted. Closing seals the tally and the result hash. You will be asked to confirm it is you."
          confirmLabel="Close poll"
          variant="primary"
          minLength={10}
          maxLength={300}
          onCancel={() => setDialog(null)}
          onConfirm={reasonAction(
            reason => pollsService.close(poll.id, { version: poll.version, reason }),
            'Poll closed and sealed.',
          )}
        />
      ) : (
        <Modal
          open={dialog === 'close'}
          onClose={() => setDialog(null)}
          title="Close this poll now?"
          description="Voting stops at once and the result is sealed."
          footer={
            <>
              <Button variant="ghost" onClick={() => setDialog(null)}>
                Keep it open
              </Button>
              <Button
                loading={busy === 'close'}
                onClick={() =>
                  run('close', () => pollsService.close(poll.id, { version: poll.version }), 'Poll closed.')
                }
              >
                Close poll
              </Button>
            </>
          }
        >
          <p className="text-[14px] text-muted">
            {turnoutLabel(turnout.voted, turnout.eligible)} have voted.
          </p>
        </Modal>
      )}
      <ConfirmReason
        open={dialog === 'cancel'}
        title="Cancel this poll?"
        description="The roll and counts stay for the record, but results are never shown."
        confirmLabel="Cancel poll"
        minLength={10}
        maxLength={300}
        onCancel={() => setDialog(null)}
        onConfirm={reasonAction(reason => pollsService.cancel(poll.id, { reason }), 'Poll cancelled.')}
      />
    </Page>
  );
}

function TurnoutCard({ poll, turnout }: { poll: PollDetail; turnout: Turnout }) {
  const pct = turnout.eligible > 0 ? Math.min(100, (turnout.voted * 100) / turnout.eligible) : 0;
  const bp = poll.minParticipationBp;
  const met = participationMet(bp, turnout.voted, turnout.eligible);
  return (
    <Card
      title="Turnout"
      sub={poll.status === 'OPEN' ? 'Updates every few seconds while the poll is open.' : undefined}
      className="mb-4"
    >
      <p className="text-[22px] font-bold" data-testid="poll-turnout">
        {turnoutLabel(turnout.voted, turnout.eligible)}
      </p>
      <div
        role="progressbar"
        aria-label="Turnout"
        aria-valuemin={0}
        aria-valuemax={turnout.eligible}
        aria-valuenow={turnout.voted}
        className="relative mt-2 h-3 w-full overflow-hidden rounded-full bg-white/60"
      >
        <div className="h-full bg-navy" style={{ width: `${pct}%` }} />
        {bp != null && (
          <div
            className="absolute top-0 h-full w-0.5 bg-[#c9a961]"
            style={{ left: `${Math.min(100, bp / 100)}%` }}
            aria-hidden="true"
          />
        )}
      </div>
      {bp != null && (
        <p className={`mt-2 text-[13px] ${met ? 'text-[#14583a]' : 'text-muted'}`}>
          Minimum turnout {bpLabel(bp)}: {met ? 'reached' : 'not reached yet'}.
        </p>
      )}
    </Card>
  );
}

/** Counts only, no names (8.6 `roll-preview`). */
function RollPreviewCard({ pollId }: { pollId: number }) {
  const [state, setState] = useState<{ data?: RollPreview; error?: string; busy?: boolean }>({});
  const check = async () => {
    setState({ busy: true });
    try {
      setState({ data: await pollsService.rollPreview(pollId) });
    } catch (e) {
      setState({ error: governanceError(e) });
    }
  };
  const d = state.data;
  return (
    <Card
      title="Voters"
      sub="The roll is built and frozen when the poll opens. Check who would be on it today."
      className="mb-4"
    >
      {d && (
        <div className="mb-3" data-testid="roll-preview">
          <p className="text-[18px] font-bold">{d.eligible} eligible</p>
          <ul className="text-[13.5px] text-muted">
            {d.ineligible.DUES > 0 && <li>{d.ineligible.DUES} not eligible: outstanding dues</li>}
            {d.ineligible.NO_LOGIN > 0 && <li>{d.ineligible.NO_LOGIN} not eligible: no app login</li>}
            {d.ineligible.OWNERSHIP_ENDED > 0 && (
              <li>{d.ineligible.OWNERSHIP_ENDED} not eligible: ownership ended</li>
            )}
          </ul>
          {d.eligible === 0 && (
            <Alert tone="warn">Nobody is eligible yet, so publishing would be refused.</Alert>
          )}
        </div>
      )}
      {state.error && (
        <p role="alert" className="mb-2 text-[13px] font-medium text-bad">
          {state.error}
        </p>
      )}
      <Button size="sm" variant="glass" loading={state.busy} onClick={check}>
        {d ? 'Check again' : 'Check voters'}
      </Button>
    </Card>
  );
}

type RollSegment = 'all' | RollState;
const ROLL_SEGMENTS: { key: RollSegment; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'ELIGIBLE', label: 'Not voted' },
  { key: 'VOTED', label: 'Voted' },
  { key: 'INELIGIBLE', label: 'Not eligible' },
];

/** The frozen roll: identity and state, never a choice (BR-22-74). */
function RollCard({
  poll,
  canVerify,
  onChanged,
}: {
  poll: PollDetail;
  canVerify: boolean;
  onChanged: () => void;
}) {
  const toast = useToast();
  const [segment, setSegment] = useState<RollSegment>('all');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [reject, setReject] = useState<PollRollRow | null>(null);
  const [busy, setBusy] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const query = { state: segment === 'all' ? undefined : segment, q: q.trim() || undefined, page, limit: 20 };
  const load = useLoad(
    () =>
      pollsService.roll(poll.id, query).catch(e => {
        throw plainGovernanceError(e);
      }),
    `${poll.id}-${JSON.stringify(query)}`,
  );
  const verify = async (row: PollRollRow, decision: 'APPROVE' | 'REJECT', reason?: string) => {
    setBusy(row.id);
    setError(null);
    try {
      await pollsService.verifyProxy(poll.id, row.id, reason ? { decision, reason } : { decision });
      toast.show(decision === 'APPROVE' ? 'Proxy verified.' : 'Proxy rejected.');
      setReject(null);
      load.reload();
      onChanged();
    } catch (e) {
      setError(governanceError(e));
      setReject(null);
    } finally {
      setBusy(null);
    }
  };
  return (
    <Card
      title="Voter roll"
      sub={`Frozen ${istDateTime(poll.rollFrozenAt)}. Shows who voted, never what they chose.`}
      className="mb-4"
    >
      <div className="max-w-[320px]">
        <Input
          label="Search the roll"
          type="search"
          value={q}
          placeholder="Flat or name"
          onChange={e => (setQ(e.target.value), setPage(1))}
        />
      </div>
      <Segments
        label="Roll state"
        options={ROLL_SEGMENTS}
        value={segment}
        onChange={k => (setSegment(k), setPage(1))}
      />
      {error && (
        <p role="alert" className="mb-2 text-[13px] font-medium text-bad">
          {error}
        </p>
      )}
      <LoadState
        load={load}
        feature="Polls"
        isEmpty={d => d.items.length === 0}
        empty={{ title: 'Nobody here', text: 'No roll entry matches.' }}
      >
        {data => (
          <>
            <Table cards caption="Voter roll" head={['Voter', 'As', 'State', 'Voted at', 'Proxy']}>
              {data.items.map(r => {
                const [stLabel, stTone] = ROLL_STATE_CHIP[r.state];
                const [pxLabel, pxTone] = PROXY_STATUS_CHIP[r.proxy.status];
                return (
                  <tr key={r.id} className={tr}>
                    <td data-label="Voter" className={td}>
                      <span className="block font-semibold">{r.unitLabel ?? r.personName ?? r.voterKey}</span>
                      {r.unitLabel && r.personName && (
                        <span className="block text-[12.5px] text-muted">{r.personName}</span>
                      )}
                    </td>
                    <td data-label="As" className={td}>
                      {r.eligibleAs === 'OWNER'
                        ? 'Owner'
                        : r.eligibleAs === 'TENANT'
                          ? 'Tenant'
                          : 'Committee'}
                    </td>
                    <td data-label="State" className={td}>
                      <Chip tone={stTone}>{stLabel}</Chip>
                      {r.ineligibleReason && (
                        <span className="mt-1 block text-[12.5px] text-muted">
                          {INELIGIBLE_REASON_LABEL[r.ineligibleReason]}
                        </span>
                      )}
                    </td>
                    <td data-label="Voted at" className={td}>
                      {r.castAt ? istDateTime(r.castAt) : '-'}
                      {r.castChannel === 'PROXY' && (
                        <span className="block text-[12.5px] text-muted">by proxy</span>
                      )}
                    </td>
                    <td data-label="Proxy" className={td}>
                      {r.proxy.status === 'NONE' ? (
                        '-'
                      ) : (
                        <>
                          <Chip tone={pxTone}>{pxLabel}</Chip>
                          {r.proxy.holderName && (
                            <span className="block text-[12.5px] text-muted">
                              Holder: {r.proxy.holderName}
                            </span>
                          )}
                          {canVerify && r.proxy.status === 'PENDING_VERIFICATION' && (
                            <span className="mt-1 flex gap-1">
                              <Button
                                size="xs"
                                loading={busy === r.id}
                                aria-label={`Approve proxy of ${r.unitLabel ?? r.personName ?? r.voterKey}`}
                                onClick={() => verify(r, 'APPROVE')}
                              >
                                Approve
                              </Button>
                              <Button
                                size="xs"
                                variant="danger-soft"
                                aria-label={`Reject proxy of ${r.unitLabel ?? r.personName ?? r.voterKey}`}
                                onClick={() => setReject(r)}
                              >
                                Reject
                              </Button>
                            </span>
                          )}
                        </>
                      )}
                    </td>
                  </tr>
                );
              })}
            </Table>
            <Pager
              page={page}
              totalPages={data.pagination?.totalPages ?? 1}
              onPage={setPage}
              label="Pages of the roll"
            />
          </>
        )}
      </LoadState>
      <ConfirmReason
        open={!!reject}
        title="Reject this proxy?"
        description="The member is told the reason."
        confirmLabel="Reject proxy"
        minLength={10}
        maxLength={300}
        onCancel={() => setReject(null)}
        onConfirm={reason => (reject ? verify(reject, 'REJECT', reason) : undefined)}
      />
    </Card>
  );
}

/** May `GET /results` answer now? Before close only a LIVE poll (BR-22-47); a cancelled poll never. */
export function resultsCallable(p: Pick<PollDetail, 'status' | 'resultVisibility'>): boolean {
  if (p.status === 'CLOSED' || p.status === 'CLOSED_INVALID') return true;
  return p.status === 'OPEN' && p.resultVisibility === 'LIVE';
}

function ResultsCard({
  poll,
  ballots,
  canPublish,
  onPublished,
  exportButton,
}: {
  poll: PollDetail;
  ballots: number;
  canPublish: boolean;
  onPublished: () => void;
  exportButton: ReactNode;
}) {
  const callable = resultsCallable(poll);
  const sub =
    poll.status === 'CANCELLED'
      ? undefined
      : poll.status === 'OPEN' && poll.resultVisibility === 'LIVE'
        ? 'Live results, shown to voters and admins while the poll is open.'
        : undefined;
  return (
    <Card title="Results" sub={sub} className="mb-4">
      {poll.status === 'CANCELLED' ? (
        <p className="text-[14px] text-muted">Results of a cancelled poll are never shown.</p>
      ) : !callable ? (
        <p className="text-[14px] text-muted">
          Results are not available yet. Nobody, admins included, sees the tally before the poll closes.
        </p>
      ) : (
        <ResultsBody
          poll={poll}
          refreshKey={poll.status === 'OPEN' ? ballots : -1}
          canPublish={canPublish}
          onPublished={onPublished}
        />
      )}
      {exportButton && <div className="mt-3">{exportButton}</div>}
    </Card>
  );
}

function ResultsBody({
  poll,
  refreshKey,
  canPublish,
  onPublished,
}: {
  poll: PollDetail;
  refreshKey: number;
  canPublish: boolean;
  onPublished: () => void;
}) {
  const toast = useToast();
  const load = useLoad(() => pollsService.results(poll.id), `${poll.id}-${poll.version}-${refreshKey}`);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (load.error instanceof ApiError && load.error.code === 'POLL_RESULTS_HIDDEN')
    return <p className="text-[14px] text-muted">Results are not available yet.</p>;
  const publish = async () => {
    setBusy(true);
    setError(null);
    try {
      await pollsService.publishResults(poll.id);
      toast.show('Results published to residents.');
      onPublished();
    } catch (e) {
      setError(governanceError(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <LoadState load={load} feature="Polls" rows={3}>
      {r => (
        <>
          <ResultTable poll={poll} results={r} />
          {poll.status === 'CLOSED_INVALID' && (
            <Alert tone="warn" className="mt-3">
              Minimum turnout not reached, so the poll has no outcome. These counts are for admins only;
              residents see only that the minimum turnout was not reached.
            </Alert>
          )}
          {r.fewBallots && (
            <Alert tone="warn" className="mt-3">
              Very few ballots were cast, so individual choices may be guessable from these counts.
            </Alert>
          )}
          {poll.resultVisibility === 'ADMIN_ONLY' && poll.status === 'CLOSED' && !poll.resultsPublishedAt && (
            <div className="mt-3">
              <p className="mb-2 text-[13.5px] text-muted">
                Only admins can see these results until you publish them.
              </p>
              {canPublish && (
                <Button size="sm" loading={busy} onClick={publish}>
                  Publish results to residents
                </Button>
              )}
              {error && (
                <p role="alert" className="mt-1 text-[13px] font-medium text-bad">
                  {error}
                </p>
              )}
            </div>
          )}
          {poll.resultsPublishedAt && (
            <p className="mt-3 text-[13px] text-muted">
              Published to residents on {istDateTime(poll.resultsPublishedAt)}.
            </p>
          )}
        </>
      )}
    </LoadState>
  );
}

function ResultTable({ poll, results }: { poll: PollDetail; results: PollResults }) {
  const outcome = results.outcome ?? poll.outcome;
  const passFlag = new Set(poll.options.filter(o => o.isPassOption).map(o => o.id));
  const abstainFlag = new Set(poll.options.filter(o => o.isAbstain).map(o => o.id));
  return (
    <div>
      <p className="mb-2 text-[14px]">
        {results.ballotsCast} ballots of {results.eligibleCount} eligible
        {outcome && outcome !== 'NO_RULE' && (
          <span className="ml-2">
            <Chip tone={POLL_OUTCOME_CHIP[outcome][1]}>
              {POLL_OUTCOME_CHIP[outcome][0]} ({PASS_RULE_LABEL[poll.passRule].toLowerCase()})
            </Chip>
          </span>
        )}
      </p>
      <ul aria-label="Results by option">
        {results.options.map(o => (
          <li key={o.id} className="mb-2">
            <div className="flex justify-between gap-2 text-[14px]">
              <span>
                {o.label}
                {(o.isPassOption || passFlag.has(o.id)) && (
                  <span className="ml-1 text-muted">(pass option)</span>
                )}
                {(o.isAbstain || abstainFlag.has(o.id)) && <span className="ml-1 text-muted">(abstain)</span>}
              </span>
              <span className="font-semibold">
                {o.voteCount} · {o.percent} %
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-white/60" aria-hidden="true">
              <div className="h-full bg-navy" style={{ width: `${Math.min(100, o.percent)}%` }} />
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** BR-22-46 roll hash, BR-22-83 result hash and the nightly integrity check. */
function SealCard({ poll }: { poll: PollDetail }) {
  const status = poll.integrityStatus ?? (poll.resultHash ? 'UNCHECKED' : null);
  return (
    <Card
      title="Seal and integrity"
      sub="SHA-256 fingerprints of the frozen roll and the sealed result."
      className="mb-4"
    >
      <dl>
        {poll.rollFrozenAt && <KV label="Roll frozen">{istDateTime(poll.rollFrozenAt)}</KV>}
        {poll.rollHash && (
          <KV label="Roll hash">
            <code className="break-all text-[12px]">{poll.rollHash}</code>
          </KV>
        )}
        {poll.closedAt && <KV label="Closed">{istDateTime(poll.closedAt)}</KV>}
        {poll.resultHash && (
          <KV label="Result hash">
            <code className="break-all text-[12px]">{poll.resultHash}</code>
          </KV>
        )}
        {status && (
          <KV label="Integrity check">
            <Chip tone={INTEGRITY_CHIP[status][1]}>{INTEGRITY_CHIP[status][0]}</Chip>
          </KV>
        )}
      </dl>
    </Card>
  );
}
