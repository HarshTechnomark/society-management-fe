'use client';
import { useState, type ReactNode } from 'react';
import { Card, Page, PageHead } from '@/components/common/PageHead';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Modal } from '@/components/ui/Modal';
import { ApiError } from '@/lib/apiClient';
import { mePollsService } from '@/services/governance.me';
import type { MyPollDetail, PollResults } from '@/types/governance';
import {
  INELIGIBLE_REASON_LABEL,
  POLL_OUTCOME_CHIP,
  POLL_STATUS_CHIP,
  VISIBILITY_LABEL,
  governanceError,
  isReauth,
  turnoutLabel,
} from '../format';
import { useGovernanceCaps, useMyPoll } from '../hooks';
import { LoadError, Loading, ProxyCard, REAUTH_TEXT, whenText } from './meShared';

export const VOTE_RECORDED = 'Your vote is recorded';
export const TURNOUT_NOT_REACHED = 'Minimum turnout not reached';
export const RESULTS_HIDDEN = 'Results are not available yet.';

/** Toggling an option: SINGLE keeps one; an abstain option never goes with another (8.6). */
export function togglePick(p: MyPollDetail, picked: number[], id: number): number[] {
  if (p.choiceType === 'SINGLE') return [id];
  if (picked.includes(id)) return picked.filter(x => x !== id);
  const abstain = new Set(p.options.filter(o => o.isAbstain).map(o => o.id));
  if (abstain.has(id)) return [id];
  const next = picked.filter(x => !abstain.has(x));
  return next.length >= p.maxChoices ? next : [...next, id];
}
/** Why the picked set cannot be cast yet, or null. */
export function pickProblem(p: MyPollDetail, picked: number[]): string | null {
  if (picked.length === 0) return 'Choose an option.';
  const abstainOnly = picked.length === 1 && p.options.find(o => o.id === picked[0])?.isAbstain;
  if (p.choiceType === 'MULTIPLE' && !abstainOnly && picked.length < p.minChoices)
    return `Choose at least ${p.minChoices} options.`;
  return null;
}

/**
 * Resident app › Poll (spec 11.2, 8.6): options with min / max, a confirmation step, re-authentication for a FORMAL
 * poll (the API client asks for the OTP on `401 REAUTH_REQUIRED` and retries), then only "Your vote is recorded"
 * (the own choice only on a NAMED poll, BR-22-80). The picked options are cleared as soon as the vote is cast and
 * never go into a toast, the URL or a log (BR-22-74). Ballots send no Idempotency-Key (BR-22-76).
 */
export function MyPollScreen({ pollId }: { pollId: number }) {
  const caps = useGovernanceCaps();
  const load = useMyPoll(pollId);
  const p = load.data;
  const [picked, setPicked] = useState<number[]>([]);
  const [confirming, setConfirming] = useState(false);
  const [changing, setChanging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [castNow, setCastNow] = useState(false);

  if (load.loading && !p)
    return (
      <Page>
        <Loading />
      </Page>
    );
  if (load.error || !p)
    return (
      <Page>
        <PageHead title="Poll" />
        <LoadError error={load.error} retry={load.reload} />
      </Page>
    );

  const open = p.status === 'OPEN';
  const canChange = open && p.hasVoted && p.allowVoteChange && !p.isAnonymous && p.pollKind === 'INFORMAL';
  const voting = caps.me.vote && ((p.canVote && !p.hasVoted) || (changing && canChange));
  const ineligible = p.myState === 'INELIGIBLE' || p.myState === 'REMOVED';
  const label = (id: number) => p.options.find(o => o.id === id)?.label ?? `Option ${id}`;
  const problemNow = pickProblem(p, picked);

  async function cast() {
    setBusy(true);
    setProblem(null);
    try {
      await mePollsService.vote(pollId, { optionIds: picked });
      setPicked([]);
      setConfirming(false);
      setChanging(false);
      setCastNow(true);
      load.reload();
    } catch (e) {
      if (e instanceof ApiError && (e.code === 'POLL_ALREADY_VOTED' || e.code === 'POLL_NOT_OPEN')) {
        setPicked([]);
        setConfirming(false);
        load.reload();
      }
      setProblem(isReauth(e) ? REAUTH_TEXT : governanceError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Page>
      <PageHead title={p.title} sub={p.description ?? undefined} />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Chip tone={POLL_STATUS_CHIP[p.status][1]}>{POLL_STATUS_CHIP[p.status][0]}</Chip>
        {p.pollKind === 'FORMAL' && <Chip tone="info">Formal vote</Chip>}
        <Chip>{p.isAnonymous ? 'Secret ballot' : 'Named vote'}</Chip>
        <span className="text-[13px] text-muted">
          {p.status === 'SCHEDULED'
            ? `Opens ${whenText(p.opensAt)}`
            : p.closedAt && (p.status === 'CLOSED' || p.status === 'CLOSED_INVALID')
              ? `Closed ${whenText(p.closedAt)}`
              : p.status === 'CANCELLED'
                ? 'Cancelled'
                : `Closes ${whenText(p.closesAt)}`}
        </span>
      </div>
      {problem && !confirming && <Alert tone="bad">{problem}</Alert>}

      <Card title="Your vote">
        {p.status === 'CANCELLED' ? (
          <p className="text-[14px]">This poll was cancelled. No result will be shown.</p>
        ) : ineligible && !p.hasVoted ? (
          <Alert tone="warn" className="mb-0">
            {p.myIneligibleLabel ??
              (p.myIneligibleReason
                ? INELIGIBLE_REASON_LABEL[p.myIneligibleReason]
                : 'You are not eligible to vote in this poll.')}
          </Alert>
        ) : voting ? (
          <VoteForm p={p} picked={picked} onPick={id => setPicked(x => togglePick(p, x, id))}>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button disabled={!!problemNow} onClick={() => setConfirming(true)}>
                Review my vote
              </Button>
              {changing && (
                <Button
                  variant="ghost"
                  onClick={() => {
                    setChanging(false);
                    setPicked([]);
                  }}
                >
                  Keep my vote
                </Button>
              )}
            </div>
          </VoteForm>
        ) : p.hasVoted || castNow ? (
          <div>
            <p className="text-[16px] font-bold text-[#14583a]" role="status">
              {VOTE_RECORDED}
            </p>
            {p.myCastAt && <p className="text-[13px] text-muted">Cast {whenText(p.myCastAt)}</p>}
            {!p.isAnonymous && p.myChoiceOptionIds && p.myChoiceOptionIds.length > 0 && (
              <p className="mt-1 text-[14px]">You chose: {p.myChoiceOptionIds.map(label).join(', ')}</p>
            )}
            {canChange && caps.me.vote && (
              <Button size="sm" variant="glass" className="mt-3" onClick={() => setChanging(true)}>
                Change my vote
              </Button>
            )}
          </div>
        ) : p.status === 'SCHEDULED' ? (
          <p className="text-[14px]">Voting opens {whenText(p.opensAt)}.</p>
        ) : open ? (
          <p className="text-[14px] text-muted">You cannot vote in this poll.</p>
        ) : (
          <p className="text-[14px] text-muted">Voting has closed.</p>
        )}
      </Card>

      {caps.me.proxy && p.proxyAllowed && (
        <Card title="Proxy" sub="Name another member to vote for you." className="mt-4">
          <ProxyCard
            purpose="POLL_PROXY"
            refId={pollId}
            proxy={p.myProxy}
            canAct={(p.status === 'SCHEDULED' || open) && !p.hasVoted}
            appoint={b => mePollsService.appointProxy(pollId, b)}
            withdraw={() => mePollsService.withdrawProxy(pollId)}
            onDone={load.reload}
          />
        </Card>
      )}

      <ResultsCard p={p} />

      <Modal
        open={confirming}
        onClose={() => !busy && setConfirming(false)}
        title="Confirm your vote"
        footer={
          <>
            <Button variant="ghost" disabled={busy} onClick={() => setConfirming(false)}>
              Back
            </Button>
            <Button loading={busy} onClick={cast}>
              Cast my vote
            </Button>
          </>
        }
      >
        <p className="text-[14px]">You are voting for:</p>
        <ul className="my-2 list-disc pl-5 text-[14px] font-semibold">
          {picked.map(id => (
            <li key={id}>{label(id)}</li>
          ))}
        </ul>
        <p className="text-[13px] text-muted">
          {p.allowVoteChange && !p.isAnonymous && p.pollKind === 'INFORMAL'
            ? 'You can change it until the poll closes.'
            : 'A vote cannot be changed once it is cast.'}
        </p>
        {p.needsReauth && (
          <Alert tone="info" className="mt-3 mb-0">
            This is a formal vote. You will be asked to confirm it is you before it is cast.
          </Alert>
        )}
        {problem && confirming && (
          <Alert tone="bad" className="mt-3 mb-0">
            {problem}
          </Alert>
        )}
      </Modal>
    </Page>
  );
}

function VoteForm({
  p,
  picked,
  onPick,
  children,
}: {
  p: MyPollDetail;
  picked: number[];
  onPick: (id: number) => void;
  children: ReactNode;
}) {
  const multiple = p.choiceType === 'MULTIPLE';
  const options = [...p.options].sort((a, b) => a.seq - b.seq);
  return (
    <fieldset>
      <legend className="mb-2 text-[14px] text-muted">
        {multiple
          ? p.minChoices === p.maxChoices
            ? `Choose ${p.maxChoices} options.`
            : `Choose ${p.minChoices} to ${p.maxChoices} options.`
          : 'Choose one option.'}
      </legend>
      <div className="flex flex-col gap-2">
        {options.map(o => (
          <label
            key={o.id}
            className={`flex cursor-pointer items-center gap-3 rounded-[14px] border px-3 py-3 text-[15px] ${
              picked.includes(o.id) ? 'border-navy bg-navy/5' : 'border-black/10'
            }`}
          >
            <input
              type={multiple ? 'checkbox' : 'radio'}
              name={`poll-${p.id}`}
              checked={picked.includes(o.id)}
              onChange={() => onPick(o.id)}
              className="h-[18px] w-[18px] accent-[#143041]"
            />
            <span>{o.label}</span>
          </label>
        ))}
      </div>
      {children}
    </fieldset>
  );
}

/** Results by visibility (BR-22-47); turnout below the minimum shows no tally to residents (BR-22-48). */
function ResultsCard({ p }: { p: MyPollDetail }) {
  if (p.status === 'CLOSED_INVALID')
    return (
      <Card title="Result" className="mt-4">
        <p className="text-[15px] font-semibold">{TURNOUT_NOT_REACHED}</p>
        <p className="text-[13.5px] text-muted">Too few members voted, so this poll has no result.</p>
      </Card>
    );
  if (p.results) return <Results r={p.results} live={p.status === 'OPEN'} />;
  if (p.status === 'CLOSED')
    return (
      <Card title="Result" className="mt-4">
        <p className="text-[14px]">{RESULTS_HIDDEN}</p>
        <p className="text-[13px] text-muted">
          Results are shown: {VISIBILITY_LABEL[p.resultVisibility].toLowerCase()}.
        </p>
      </Card>
    );
  return null;
}

function Results({ r, live }: { r: PollResults; live: boolean }) {
  return (
    <Card title={live ? 'Live result' : 'Result'} className="mt-4">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        {/* NO_RULE reads "Result", already the card title (browser test bug 18) */}
        {r.outcome && r.outcome !== 'NO_RULE' && (
          <Chip tone={POLL_OUTCOME_CHIP[r.outcome][1]}>{POLL_OUTCOME_CHIP[r.outcome][0]}</Chip>
        )}
        <span className="text-[13px] text-muted">Turnout {turnoutLabel(r.ballotsCast, r.eligibleCount)}</span>
      </div>
      {r.fewBallots && (
        <Alert tone="warn">Very few ballots were cast, so individual choices may be guessable.</Alert>
      )}
      <ul className="flex flex-col gap-2.5" aria-label="Results">
        {r.options.map(o => (
          <li key={o.id} className="text-[14px]">
            <div className="flex justify-between gap-2">
              <span>
                {o.label}
                {o.isPassOption && <span className="text-muted"> (pass option)</span>}
              </span>
              <span className="font-semibold">
                {o.voteCount} · {o.percent} %
              </span>
            </div>
            <div className="mt-1 h-2 rounded-full bg-black/[0.06]">
              <div className="h-2 rounded-full bg-navy" style={{ width: `${Math.min(100, o.percent)}%` }} />
            </div>
          </li>
        ))}
      </ul>
    </Card>
  );
}
