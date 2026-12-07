'use client';
import { useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Card, Page, PageHead } from '@/components/common/PageHead';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Modal } from '@/components/ui/Modal';
import { ApiError } from '@/lib/apiClient';
import { meElectionsService } from '@/services/governance.me';
import type { Candidate, ElectionStatus, MyElectionDetail } from '@/types/governance';
import {
  CANDIDATE_STATUS_CHIP,
  CONSENT_CHIP,
  ELECTION_STAGE_LABEL,
  ELECTION_STATUS_CHIP,
  INELIGIBLE_REASON_LABEL,
  TIMELINE_KEYS,
  governanceError,
  isReauth,
  nextDeadline,
  turnoutLabel,
} from '../format';
import { useGovernanceCaps, useMyElection } from '../hooks';
import { LoadError, Loading, ProxyCard, REAUTH_TEXT, whenText } from './meShared';
import { NominationForm } from './NominationForm';

export const BALLOT_RECORDED = 'Your vote is recorded';
const WITHDRAWABLE: ElectionStatus[] = ['NOMINATIONS_OPEN', 'SCRUTINY', 'WITHDRAWAL'];
const PROXY_OPEN: ElectionStatus[] = ['ANNOUNCED', 'NOMINATIONS_OPEN', 'SCRUTINY', 'WITHDRAWAL', 'POLLING'];

/** Candidates of a category in name order (BR-22-64). */
export const byName = (list: Candidate[], key: string) =>
  list
    .filter(c => c.seatCategoryKey === key)
    .sort((a, b) => a.candidateName.localeCompare(b.candidateName, 'en', { sensitivity: 'base' }));

/** The ballot body: every contested category, empty when nobody is picked (a blank vote, BR-22-64). */
export const ballotOf = (contested: string[], picks: Record<string, number[]>) => ({
  choices: contested.map(k => ({ seatCategoryKey: k, candidateIds: picks[k] ?? [] })),
});

/**
 * Resident app › Election (spec 11.2, 8.7): timeline, candidates and manifestos in name order, my nomination (file
 * or withdraw), consent requests (`?open=<candidateId>` highlights one), the ballot per contested category (0 to
 * `seats` picks, blank allowed) with a confirmation step, proxy and the declared results. After casting only "Your
 * vote is recorded" shows; the picks are cleared and never stored, toasted or logged (BR-22-74).
 */
export function MyElectionScreen({ electionId }: { electionId: number }) {
  const caps = useGovernanceCaps();
  const load = useMyElection(electionId);
  const e = load.data;
  const params = useSearchParams();
  const openId = Number(params?.get('open') ?? '') || null;
  const [notice, setNotice] = useState<{ tone: 'ok' | 'bad'; text: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    if (!openId || !e) return;
    document.getElementById(`consent-${openId}`)?.scrollIntoView?.({ block: 'center' });
  }, [openId, e]);

  if (load.loading && !e)
    return (
      <Page>
        <Loading />
      </Page>
    );
  if (load.error || !e)
    return (
      <Page>
        <PageHead title="Election" />
        <LoadError error={load.error} retry={load.reload} />
      </Page>
    );

  async function act(key: string, fn: () => Promise<unknown>, ok: string) {
    setBusy(key);
    setNotice(null);
    try {
      await fn();
      setNotice({ tone: 'ok', text: ok });
      load.reload();
    } catch (x) {
      setNotice({ tone: 'bad', text: governanceError(x) });
    } finally {
      setBusy(null);
    }
  }

  const current = nextDeadline(e.status, e);
  const mine = e.myNomination;
  const ineligible = e.myState === 'INELIGIBLE' || e.myState === 'REMOVED';

  return (
    <Page>
      <PageHead title={e.title} sub={e.description ?? undefined} />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Chip tone={ELECTION_STATUS_CHIP[e.status][1]}>{ELECTION_STATUS_CHIP[e.status][0]}</Chip>
        <span className="text-[13px] text-muted">
          {e.totalSeats} seats: {e.seatCategories.map(c => `${c.label} ${c.seats}`).join(', ')}
        </span>
      </div>
      {notice && <Alert tone={notice.tone}>{notice.text}</Alert>}

      <div className="grid gap-4 md:grid-cols-2">
        <Card title="Timeline">
          <ol className="flex flex-col gap-1.5 text-[14px]" aria-label="Timeline">
            {TIMELINE_KEYS.map(k => (
              <li
                key={k}
                className={`flex justify-between gap-2 ${e[k] === current ? 'font-semibold text-ink' : 'text-muted'}`}
              >
                <span>{ELECTION_STAGE_LABEL[k]}</span>
                <span>{whenText(e[k])}</span>
              </li>
            ))}
          </ol>
        </Card>

        {e.consentRequests.length > 0 && (
          <Card title="Consent requests" sub="You are named as proposer or seconder.">
            <ul className="flex flex-col gap-3">
              {e.consentRequests.map(r => (
                <li
                  key={r.candidateId}
                  id={`consent-${r.candidateId}`}
                  className={`rounded-[14px] p-3 ${openId === r.candidateId ? 'bg-gold/20 ring-2 ring-[#c9a961]' : 'bg-black/[0.03]'}`}
                >
                  <p className="font-semibold">{r.candidateName}</p>
                  <p className="text-[13px] text-muted">
                    {r.role === 'PROPOSER' ? 'Proposer' : 'Seconder'} ·{' '}
                    {e.seatCategories.find(c => c.key === r.seatCategoryKey)?.label ?? r.seatCategoryKey}
                  </p>
                  {r.consent === 'PENDING' && caps.me.nominate ? (
                    <div className="mt-2 flex gap-2">
                      <Button
                        size="sm"
                        loading={busy === `consent-${r.candidateId}`}
                        disabled={busy != null}
                        onClick={() =>
                          act(
                            `consent-${r.candidateId}`,
                            () =>
                              meElectionsService.consent(electionId, r.candidateId, { decision: 'CONSENT' }),
                            'Your consent is recorded.',
                          )
                        }
                      >
                        Consent
                      </Button>
                      <Button
                        size="sm"
                        variant="danger-soft"
                        loading={busy === `decline-${r.candidateId}`}
                        disabled={busy != null}
                        onClick={() =>
                          act(
                            `decline-${r.candidateId}`,
                            () =>
                              meElectionsService.consent(electionId, r.candidateId, { decision: 'DECLINE' }),
                            'You declined.',
                          )
                        }
                      >
                        Decline
                      </Button>
                    </div>
                  ) : (
                    <Chip tone={CONSENT_CHIP[r.consent][1]} className="mt-2">
                      {CONSENT_CHIP[r.consent][0]}
                    </Chip>
                  )}
                </li>
              ))}
            </ul>
          </Card>
        )}

        {(mine || (e.status === 'NOMINATIONS_OPEN' && caps.me.nominate)) && (
          <Card title="My nomination">
            {mine && mine.status !== 'REJECTED' ? (
              <div className="text-[14px]">
                <div className="flex flex-wrap items-center gap-2">
                  <Chip tone={CANDIDATE_STATUS_CHIP[mine.status][1]}>
                    {CANDIDATE_STATUS_CHIP[mine.status][0]}
                  </Chip>
                  <span>{e.seatCategories.find(c => c.key === mine.seatCategoryKey)?.label}</span>
                </div>
                <p className="mt-2">
                  Proposer {mine.proposer?.name ?? '-'}: {CONSENT_CHIP[mine.proposerConsent][0].toLowerCase()}
                </p>
                <p>
                  Seconder {mine.seconder?.name ?? '-'}: {CONSENT_CHIP[mine.seconderConsent][0].toLowerCase()}
                </p>
                {(mine.status === 'SUBMITTED' || mine.status === 'ACCEPTED') &&
                  WITHDRAWABLE.includes(e.status) &&
                  caps.me.nominate && (
                    <>
                      <p className="mt-2 text-[13px] text-muted">
                        You can withdraw until {whenText(e.withdrawalDeadlineAt)}.
                      </p>
                      <Button
                        size="sm"
                        variant="danger-soft"
                        className="mt-2"
                        loading={busy === 'withdraw'}
                        onClick={() =>
                          act(
                            'withdraw',
                            () => meElectionsService.withdraw(electionId, mine.id),
                            'Your nomination is withdrawn.',
                          )
                        }
                      >
                        Withdraw my nomination
                      </Button>
                    </>
                  )}
              </div>
            ) : (
              <>
                {mine?.status === 'REJECTED' && (
                  <Alert tone="warn">
                    Your nomination was rejected{mine.rejectReason ? `: ${mine.rejectReason}` : '.'} You may
                    file again while nominations are open.
                  </Alert>
                )}
                {e.status === 'NOMINATIONS_OPEN' && caps.me.nominate && (
                  <NominationForm
                    election={e}
                    onFiled={() => {
                      setNotice({
                        tone: 'ok',
                        text: 'Your nomination is filed. Your proposer and seconder must now consent.',
                      });
                      load.reload();
                    }}
                  />
                )}
              </>
            )}
          </Card>
        )}

        {caps.me.proxy && e.proxyAllowed && (
          <Card title="Proxy" sub="Name another member to vote for you.">
            <ProxyCard
              purpose="ELECTION_PROXY"
              refId={electionId}
              proxy={e.myProxy}
              deadlineAt={e.pollingOpensAt}
              canAct={PROXY_OPEN.includes(e.status) && !e.hasVoted}
              appoint={b => meElectionsService.appointProxy(electionId, b)}
              withdraw={() => meElectionsService.withdrawProxy(electionId)}
              onDone={load.reload}
            />
          </Card>
        )}
      </div>

      <Card title="Your vote" className="mt-4">
        {e.hasVoted ? (
          <div>
            <p className="text-[16px] font-bold text-[#14583a]" role="status">
              {BALLOT_RECORDED}
            </p>
            {e.myCastAt && <p className="text-[13px] text-muted">Cast {whenText(e.myCastAt)}</p>}
          </div>
        ) : ineligible ? (
          <Alert tone="warn" className="mb-0">
            {e.myIneligibleReason
              ? INELIGIBLE_REASON_LABEL[e.myIneligibleReason]
              : 'You are not on the voter list of this election.'}
          </Alert>
        ) : e.status === 'POLLING' && e.canVote && caps.me.voteElection ? (
          <Ballot e={e} onCast={load.reload} />
        ) : e.status === 'POLLING' ? (
          <p className="text-[14px] text-muted">You cannot vote in this election.</p>
        ) : ['COUNTING', 'RESULTS_DECLARED', 'CANCELLED'].includes(e.status) ? (
          <p className="text-[14px] text-muted">Polling has closed.</p>
        ) : (
          <p className="text-[14px]">Polling opens {whenText(e.pollingOpensAt)}.</p>
        )}
      </Card>

      <Candidates e={e} />
      <Results e={e} />
    </Page>
  );
}

function Candidates({ e }: { e: MyElectionDetail }) {
  if (e.candidates.length === 0)
    return (
      <Card title="Candidates" className="mt-4">
        <p className="text-[14px] text-muted">Accepted candidates show here after scrutiny.</p>
      </Card>
    );
  return (
    <Card title="Candidates" className="mt-4">
      {e.seatCategories.map(c => {
        const list = byName(e.candidates, c.key);
        if (list.length === 0) return null;
        return (
          <section key={c.key} className="mb-4 last:mb-0" aria-label={`Candidates, ${c.label}`}>
            <h3 className="mb-1.5 text-[14px] font-bold">
              {c.label} · {c.seats} {c.seats === 1 ? 'seat' : 'seats'}
            </h3>
            <ul className="flex flex-col gap-2">
              {list.map(x => (
                <li key={x.id} className="rounded-[12px] bg-black/[0.03] px-3 py-2 text-[14px]">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold">{x.candidateName}</span>
                    {x.unitLabel && <span className="text-[13px] text-muted">{x.unitLabel}</span>}
                    {x.status !== 'ACCEPTED' && (
                      <Chip tone={CANDIDATE_STATUS_CHIP[x.status][1]}>
                        {CANDIDATE_STATUS_CHIP[x.status][0]}
                      </Chip>
                    )}
                  </div>
                  {x.manifesto && <p className="mt-1 whitespace-pre-line text-muted">{x.manifesto}</p>}
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </Card>
  );
}

/** The secret ballot (BR-22-64): 0 to `seats` per contested category, then a confirmation step. */
function Ballot({ e, onCast }: { e: MyElectionDetail; onCast: () => void }) {
  const [picks, setPicks] = useState<Record<string, number[]>>({});
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const contested = e.seatCategories.filter(c => e.contestedCategoryKeys.includes(c.key));
  const unopposed = e.seatCategories.filter(c => !e.contestedCategoryKeys.includes(c.key));
  const nameOf = (id: number) => e.candidates.find(c => c.id === id)?.candidateName ?? `Candidate ${id}`;

  function toggle(key: string, seats: number, id: number) {
    setPicks(p => {
      const now = p[key] ?? [];
      if (now.includes(id)) return { ...p, [key]: now.filter(x => x !== id) };
      return now.length >= seats ? p : { ...p, [key]: [...now, id] };
    });
  }
  async function cast() {
    setBusy(true);
    setProblem(null);
    try {
      await meElectionsService.vote(
        e.id,
        ballotOf(
          contested.map(c => c.key),
          picks,
        ),
      );
      setPicks({});
      setConfirming(false);
      onCast();
    } catch (x) {
      if (
        x instanceof ApiError &&
        (x.code === 'ELECTION_ALREADY_VOTED' || x.code === 'ELECTION_NOT_POLLING')
      ) {
        setPicks({});
        setConfirming(false);
        onCast();
      }
      setProblem(isReauth(x) ? REAUTH_TEXT : governanceError(x));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      {problem && !confirming && <Alert tone="bad">{problem}</Alert>}
      {contested.length === 0 ? (
        <p className="text-[14px]">No category is contested, so there is nothing to vote on.</p>
      ) : (
        contested.map(c => {
          const chosen = picks[c.key] ?? [];
          return (
            <fieldset key={c.key} className="mb-4">
              <legend className="mb-1 text-[15px] font-bold">{c.label}</legend>
              <p className="mb-2 text-[13px] text-muted">
                Choose up to {c.seats}. You may leave it blank. {chosen.length} of {c.seats} chosen.
              </p>
              <div className="flex flex-col gap-2">
                {byName(e.candidates, c.key)
                  .filter(x => x.status === 'ACCEPTED')
                  .map(x => {
                    const on = chosen.includes(x.id);
                    const full = !on && chosen.length >= c.seats;
                    return (
                      <label
                        key={x.id}
                        className={`flex items-center gap-3 rounded-[14px] border px-3 py-3 text-[15px] ${
                          on ? 'border-navy bg-navy/5' : 'border-black/10'
                        } ${full ? 'opacity-50' : 'cursor-pointer'}`}
                      >
                        <input
                          type="checkbox"
                          checked={on}
                          disabled={full}
                          onChange={() => toggle(c.key, c.seats, x.id)}
                          className="h-[18px] w-[18px] accent-[#143041]"
                        />
                        <span>{x.candidateName}</span>
                      </label>
                    );
                  })}
              </div>
            </fieldset>
          );
        })
      )}
      {unopposed.length > 0 && (
        <p className="mb-3 text-[13px] text-muted">
          Not on the ballot (no contest): {unopposed.map(c => c.label).join(', ')}.
        </p>
      )}
      {contested.length > 0 && <Button onClick={() => setConfirming(true)}>Review my ballot</Button>}

      <Modal
        open={confirming}
        onClose={() => !busy && setConfirming(false)}
        title="Confirm your ballot"
        footer={
          <>
            <Button variant="ghost" disabled={busy} onClick={() => setConfirming(false)}>
              Back
            </Button>
            <Button loading={busy} onClick={cast}>
              Cast my ballot
            </Button>
          </>
        }
      >
        <ul className="flex flex-col gap-2 text-[14px]">
          {contested.map(c => {
            const chosen = picks[c.key] ?? [];
            return (
              <li key={c.key}>
                <span className="font-semibold">{c.label}: </span>
                {chosen.length ? chosen.map(nameOf).join(', ') : 'Blank (no candidate)'}
              </li>
            );
          })}
        </ul>
        <p className="mt-2 text-[13px] text-muted">A ballot cannot be changed once it is cast.</p>
        {e.needsReauth && (
          <Alert tone="info" className="mt-3 mb-0">
            You will be asked to confirm it is you before the ballot is cast.
          </Alert>
        )}
        {problem && confirming && (
          <Alert tone="bad" className="mt-3 mb-0">
            {problem}
          </Alert>
        )}
      </Modal>
    </div>
  );
}

function Results({ e }: { e: MyElectionDetail }) {
  const r = e.results;
  if (!r) {
    return e.status === 'COUNTING' ? (
      <Card title="Results" className="mt-4">
        <p className="text-[14px]">
          Counting is under way. Results show once the returning officer declares them.
        </p>
      </Card>
    ) : null;
  }
  const elected = new Set(r.elected.map(x => x.candidateId));
  return (
    <Card title="Results" className="mt-4">
      <p className="mb-3 text-[13px] text-muted">
        Turnout {turnoutLabel(r.ballotsCast, r.eligibleCount)} · Blank ballots {r.blankBallots}
        {r.resultsDeclaredAt ? ` · Declared ${whenText(r.resultsDeclaredAt)}` : ''}
      </p>
      {r.categories.length > 0
        ? r.categories.map(c => (
            <section key={c.categoryKey} className="mb-4 last:mb-0" aria-label={`Results, ${c.label}`}>
              <h3 className="mb-1.5 text-[14px] font-bold">
                {c.label} · {c.seats} {c.seats === 1 ? 'seat' : 'seats'}
                {!c.contested && <span className="font-normal text-muted"> (unopposed)</span>}
              </h3>
              <ul className="flex flex-col gap-1 text-[14px]">
                {[...c.candidates]
                  .sort((a, b) => a.rank - b.rank)
                  .map(x => (
                    <li key={x.candidateId} className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-2">
                        {x.name}
                        {elected.has(x.candidateId) && <Chip tone="ok">Elected</Chip>}
                      </span>
                      {c.contested && <span className="font-semibold">{x.voteCount}</span>}
                    </li>
                  ))}
              </ul>
            </section>
          ))
        : r.elected.map(x => (
            <p key={x.candidateId} className="text-[14px]">
              {x.name} <Chip tone="ok">Elected</Chip>
            </p>
          ))}
    </Card>
  );
}
