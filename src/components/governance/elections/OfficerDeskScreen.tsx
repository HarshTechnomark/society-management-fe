'use client';
import Link from 'next/link';
import { useState } from 'react';
import { ConfirmReason } from '@/components/common/ConfirmReason';
import { ErrorState } from '@/components/common/ErrorState';
import { Card, Page, PageHead } from '@/components/common/PageHead';
import { FlatPicker, Tabs } from '@/components/residents/common';
import { PlanLocked } from '@/components/subscription/FeatureGate';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { useToast } from '@/components/ui/Toast';
import { ApiError } from '@/lib/apiClient';
import { electionsService, officerService } from '@/services/governance.elections';
import type {
  Candidate,
  CountCategory,
  ElectionCount,
  ElectionDetail,
  ElectionRollRow,
  ElectionStatus,
  TieBreak,
} from '@/types/governance';
import { governanceError, isPlanError, plainGovernanceError, proxyPending } from '../format';
import { useElectionDetail, useElectionResults, useGovernanceCaps } from '../hooks';
import { CandidatesPanel } from './CandidatesPanel';
import { electionHref, istDateTime } from './electionForm';
import { ElectionRollPanel } from './ElectionRollPanel';
import { CommitteeHandoff, ElectionFlow, StatusChip, TallyView } from './parts';
import { ResultsPanel, TieBreakList } from './ResultsPanel';

type Tab = 'roll' | 'nominations' | 'count';
/** The roll can change until polling opens (BR-22-70; `409 ELECTION_ROLL_LOCKED` after). */
const ROLL_OPEN: ElectionStatus[] = ['ANNOUNCED', 'NOMINATIONS_OPEN', 'SCRUTINY', 'WITHDRAWAL'];

type Pending =
  | { k: 'remove' | 'restore'; row: ElectionRollRow }
  | { k: 'proxyReject'; row: ElectionRollRow }
  | { k: 'reject'; cand: Candidate }
  | { k: 'add' }
  | { k: 'declare' }
  | null;

/**
 * Returning officer desk (spec 11.1, 8.7 officer routes, BR-22-69): roll refresh and single edits with a reason,
 * nomination scrutiny, election proxy checks, the count, the draw of lots with a witness and the declaration
 * (step-up) that hands the winners to module 10. Anyone but the assigned officer sees a note instead.
 */
export function OfficerDeskScreen({ electionId }: { electionId: number }) {
  const load = useElectionDetail(electionId);
  if (load.error) {
    if (isPlanError(load.error)) return <PlanLocked title="Elections" />;
    const denied = load.error instanceof ApiError && [403, 404].includes(load.error.status);
    if (denied) return <OfficerOnly electionId={electionId} />;
    return (
      <Page>
        <ErrorState
          error={plainGovernanceError(load.error)}
          action={
            <Button size="sm" onClick={load.reload}>
              Try again
            </Button>
          }
        />
      </Page>
    );
  }
  if (load.loading || !load.data)
    return (
      <Page>
        <div aria-busy="true" aria-label="Loading" className="skeleton h-64 w-full" />
      </Page>
    );
  if (!load.data.isOfficer) return <OfficerOnly electionId={electionId} title={load.data.title} />;
  return <Desk e={load.data} reload={load.reload} />;
}

function OfficerOnly({ electionId, title }: { electionId: number; title?: string }) {
  return (
    <Page>
      <PageHead title="Officer desk" sub={title} />
      <Card title="Returning officer only">
        <p className="mb-3 text-[14px] text-muted">
          Only the returning officer assigned to this election can scrutinise nominations, keep the voter
          list, count and declare the result.
        </p>
        <Link href={electionHref(electionId)} className="font-semibold text-navy">
          Back to the election
        </Link>
      </Card>
    </Page>
  );
}

function Desk({ e, reload }: { e: ElectionDetail; reload: () => void }) {
  const caps = useGovernanceCaps();
  const toast = useToast();
  const s = e.status;
  const [tab, setTab] = useState<Tab>(
    s === 'COUNTING' || s === 'RESULTS_DECLARED' ? 'count' : s === 'SCRUTINY' ? 'nominations' : 'roll',
  );
  const [pending, setPending] = useState<Pending>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [rollSignal, setRollSignal] = useState(0);
  const [candSignal, setCandSignal] = useState(0);
  const [addUnit, setAddUnit] = useState<number | null>(null);
  const [addReason, setAddReason] = useState('');
  const [addError, setAddError] = useState<string | null>(null);
  const rollOpen = ROLL_OPEN.includes(s);
  const proxyOn = e.proxyAllowed && caps.elections.proxy;

  /** Runs an officer call, shows the section 12 text on failure. */
  const run = async <T,>(
    key: string,
    fn: () => Promise<T>,
    done: string | ((r: T) => string),
    after: () => void,
  ) => {
    setBusy(key);
    setError(null);
    try {
      const r = await fn();
      toast.show(typeof done === 'string' ? done : done(r));
      setPending(null);
      after();
    } catch (err) {
      setPending(null);
      setError(governanceError(err));
    } finally {
      setBusy(null);
    }
  };
  const reasonRun =
    (fn: (reason: string) => Promise<unknown>, done: string, after: () => void) => async (r: string) =>
      run('reason', () => fn(r), done, after);
  const rollChanged = () => setRollSignal(n => n + 1);
  const candChanged = () => setCandSignal(n => n + 1);

  const rollActions = (r: ElectionRollRow) => (
    <span className="flex flex-wrap gap-1.5">
      {rollOpen && (r.state === 'ELIGIBLE' || r.state === 'INELIGIBLE') && (
        <Button size="xs" variant="ghost" onClick={() => setPending({ k: 'remove', row: r })}>
          Remove
        </Button>
      )}
      {rollOpen && r.state === 'REMOVED' && (
        <Button size="xs" variant="ghost" onClick={() => setPending({ k: 'restore', row: r })}>
          Restore
        </Button>
      )}
      {proxyOn && proxyPending(r.proxy.status) && (
        <>
          <Button
            size="xs"
            variant="glass"
            loading={busy === `proxy-${r.id}`}
            onClick={() =>
              run(
                `proxy-${r.id}`,
                () => officerService.verifyProxy(e.id, r.id, { decision: 'APPROVE' }),
                'Proxy verified.',
                rollChanged,
              )
            }
          >
            Verify proxy
          </Button>
          <Button size="xs" variant="ghost" onClick={() => setPending({ k: 'proxyReject', row: r })}>
            Reject proxy
          </Button>
        </>
      )}
    </span>
  );

  const scrutinyActions = (c: Candidate) => {
    if (c.status !== 'SUBMITTED' || s !== 'SCRUTINY') return null;
    const consentsDone = c.proposerConsent === 'CONSENTED' && c.seconderConsent === 'CONSENTED';
    return (
      <>
        <Button
          size="xs"
          disabled={!consentsDone}
          title={consentsDone ? undefined : 'The proposer and seconder must both consent first.'}
          aria-label={`Accept ${c.candidateName}`}
          loading={busy === `accept-${c.id}`}
          onClick={() =>
            run(
              `accept-${c.id}`,
              () => officerService.scrutinise(e.id, c.id, { decision: 'ACCEPT' }),
              `${c.candidateName} accepted.`,
              candChanged,
            )
          }
        >
          Accept
        </Button>
        <Button
          size="xs"
          variant="danger-soft"
          aria-label={`Reject ${c.candidateName}`}
          onClick={() => setPending({ k: 'reject', cand: c })}
        >
          Reject
        </Button>
      </>
    );
  };

  return (
    <Page>
      <PageHead
        title={`Officer desk: ${e.title}`}
        sub="Your actions as returning officer are recorded in the audit log."
        actions={
          <Link href={electionHref(e.id)} className="text-[13px] font-semibold text-navy">
            Election page
          </Link>
        }
      />
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <StatusChip status={s} />
        {e.rollFrozenAt && (
          <span className="text-[13px] text-muted">Roll frozen {istDateTime(e.rollFrozenAt)}</span>
        )}
      </div>
      <ElectionFlow status={s} />
      {error && (
        <div className="mb-3" data-testid="officer-error">
          <Alert tone="bad">{error}</Alert>
        </div>
      )}
      <Tabs
        label="Officer desk sections"
        value={tab}
        onChange={setTab}
        tabs={[
          { key: 'roll', label: 'Voter roll' },
          { key: 'nominations', label: 'Scrutiny' },
          { key: 'count', label: 'Count and declare' },
        ]}
      />
      <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`}>
        {tab === 'roll' && (
          <Card>
            {rollOpen ? (
              <div className="mb-3 flex flex-wrap gap-2">
                <Button
                  size="sm"
                  variant="glass"
                  loading={busy === 'refresh'}
                  onClick={() =>
                    run(
                      'refresh',
                      () => officerService.refreshRoll(e.id),
                      r =>
                        `Voter roll refreshed: ${r.added} added, ${r.removed} removed, ${r.eligible} eligible.`,
                      rollChanged,
                    )
                  }
                >
                  Refresh the roll
                </Button>
                <Button size="sm" variant="glass" onClick={() => setPending({ k: 'add' })}>
                  Add a flat
                </Button>
              </div>
            ) : (
              s !== 'DRAFT' && (
                <p className="mb-3 text-[13.5px] text-muted">
                  The voter list is locked because polling has opened.
                </p>
              )
            )}
            <ElectionRollPanel electionId={e.id} status={s} actions={rollActions} reloadSignal={rollSignal} />
          </Card>
        )}
        {tab === 'nominations' && (
          <Card>
            {s !== 'SCRUTINY' && (
              <p className="mb-3 text-[13.5px] text-muted">
                Scrutiny runs after nominations close ({istDateTime(e.nominationsCloseAt)}) until{' '}
                {istDateTime(e.scrutinyEndsAt)}.
              </p>
            )}
            <CandidatesPanel
              electionId={e.id}
              categories={e.seatCategories}
              actions={scrutinyActions}
              reloadSignal={candSignal}
            />
          </Card>
        )}
        {tab === 'count' &&
          (s === 'RESULTS_DECLARED' ? (
            <ResultsPanel election={e} />
          ) : s === 'COUNTING' ? (
            <CountPanel e={e} onDeclare={() => setPending({ k: 'declare' })} />
          ) : (
            <Card>
              <p className="text-[14px] text-muted">
                The count opens after polling closes ({istDateTime(e.pollingClosesAt)}). Nobody can see
                candidate counts before then.
              </p>
            </Card>
          ))}
      </div>

      <ConfirmReason
        open={pending?.k === 'remove' || pending?.k === 'restore'}
        title={pending?.k === 'restore' ? 'Restore this voter' : 'Remove this voter'}
        description={
          pending && 'row' in pending
            ? `${pending.row.unitLabel ?? ''} ${pending.row.personName ?? ''}`.trim()
            : undefined
        }
        confirmLabel={pending?.k === 'restore' ? 'Restore' : 'Remove'}
        variant={pending?.k === 'restore' ? 'primary' : 'danger'}
        minLength={10}
        maxLength={300}
        onCancel={() => setPending(null)}
        onConfirm={
          pending && 'row' in pending
            ? reasonRun(
                reason =>
                  officerService.editRoll(e.id, pending.row.id, {
                    action: pending.k === 'restore' ? 'RESTORE' : 'REMOVE',
                    reason,
                  }),
                pending.k === 'restore' ? 'Voter restored.' : 'Voter removed.',
                rollChanged,
              )
            : () => undefined
        }
      />
      <ConfirmReason
        open={pending?.k === 'proxyReject'}
        title="Reject this proxy"
        description="The member is told the reason and may vote in person."
        confirmLabel="Reject proxy"
        minLength={10}
        maxLength={300}
        onCancel={() => setPending(null)}
        onConfirm={
          pending?.k === 'proxyReject'
            ? reasonRun(
                reason => officerService.verifyProxy(e.id, pending.row.id, { decision: 'REJECT', reason }),
                'Proxy rejected.',
                rollChanged,
              )
            : () => undefined
        }
      />
      <ConfirmReason
        open={pending?.k === 'reject'}
        title={pending?.k === 'reject' ? `Reject the nomination of ${pending.cand.candidateName}` : 'Reject'}
        description="The candidate is told the reason. They may file again while nominations are open."
        confirmLabel="Reject nomination"
        minLength={10}
        maxLength={500}
        onCancel={() => setPending(null)}
        onConfirm={
          pending?.k === 'reject'
            ? reasonRun(
                reason => officerService.scrutinise(e.id, pending.cand.id, { decision: 'REJECT', reason }),
                'Nomination rejected.',
                candChanged,
              )
            : () => undefined
        }
      />
      <Modal
        open={pending?.k === 'add'}
        onClose={() => setPending(null)}
        title="Add a flat to the voter roll"
        description="Give the reason; it is kept with the roll entry."
        footer={
          <>
            <Button variant="ghost" onClick={() => setPending(null)}>
              Cancel
            </Button>
            <Button
              loading={busy === 'add'}
              onClick={() => {
                const reason = addReason.trim();
                if (!addUnit) return setAddError('Choose a flat.');
                if (reason.length < 10 || reason.length > 300)
                  return setAddError('Enter a reason of 10 to 300 characters.');
                setAddError(null);
                void run(
                  'add',
                  // ADD has no roll row yet: its own route without a vote id (BE README D23).
                  () => officerService.addToRoll(e.id, { unitId: addUnit, reason }),
                  'Flat added to the roll.',
                  () => (setAddUnit(null), setAddReason(''), rollChanged()),
                );
              }}
            >
              Add to roll
            </Button>
          </>
        }
      >
        <FlatPicker value={addUnit} onChange={id => setAddUnit(id)} />
        <Input
          label="Reason"
          value={addReason}
          maxLength={300}
          onChange={ev => setAddReason(ev.target.value)}
        />
        {addError && (
          <p role="alert" className="text-[12.5px] font-medium text-bad">
            {addError}
          </p>
        )}
      </Modal>
      <Modal
        open={pending?.k === 'declare'}
        onClose={() => setPending(null)}
        title="Declare the result?"
        description="Candidates become elected or not elected, the results notice goes out and the winners are handed to the committee module as a draft term. You will be asked to confirm it is you."
        footer={
          <>
            <Button variant="ghost" onClick={() => setPending(null)}>
              Not now
            </Button>
            <Button
              loading={busy === 'declare'}
              onClick={() =>
                run(
                  'declare',
                  () => officerService.declare(e.id),
                  'Result declared. The new committee is ready for review.',
                  reload,
                )
              }
            >
              Declare
            </Button>
          </>
        }
      >
        <p className="text-[14px]">This cannot be undone.</p>
      </Modal>
    </Page>
  );
}

/**
 * COUNTING: run the count (`409 ELECTION_COUNT_NOT_READY` until the roll matches the ballots), the draw of lots for
 * a tie on the last seat (witness 3-120 characters, once per category), then Declare (refused while a tie is pending).
 */
function CountPanel({ e, onDeclare }: { e: ElectionDetail; onDeclare: () => void }) {
  const toast = useToast();
  const counted = useElectionResults(e.countFinalisedAt ? e.id : null);
  const [tally, setTally] = useState<ElectionCount | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [witness, setWitness] = useState<Record<string, string>>({});
  const [witnessError, setWitnessError] = useState<Record<string, string>>({});
  // the draws of this page visit: refreshed from the election after a draw (browser test bug 7), without a page reload
  const [draws, setDraws] = useState<TieBreak[]>(e.tieBreaks);

  const shown: ElectionCount | null =
    tally ??
    (counted.data
      ? {
          ballotsCast: counted.data.ballotsCast,
          blankBallots: counted.data.blankBallots,
          eligibleCount: counted.data.eligibleCount,
          categories: counted.data.categories,
          hasTies: counted.data.categories.some(c => c.tiePending),
          countFinalisedAt: e.countFinalisedAt,
        }
      : null);

  const count = async () => {
    setBusy('count');
    setError(null);
    try {
      setTally(await officerService.count(e.id));
      toast.show('Count finished.');
    } catch (err) {
      setError(governanceError(err));
    } finally {
      setBusy(null);
    }
  };
  const draw = async (c: CountCategory) => {
    const name = (witness[c.categoryKey] ?? '').trim();
    if (name.length < 3 || name.length > 120) {
      setWitnessError({ ...witnessError, [c.categoryKey]: 'Enter the witness name, 3 to 120 characters.' });
      return;
    }
    setWitnessError({ ...witnessError, [c.categoryKey]: '' });
    setBusy(`draw-${c.categoryKey}`);
    setError(null);
    try {
      setTally(await officerService.tieBreak(e.id, { categoryKey: c.categoryKey, witnessName: name }));
      toast.show(`Draw of lots done for ${c.label}.`);
      setDraws(
        await electionsService.detail(e.id).then(
          d => d.tieBreaks,
          () => draws,
        ),
      );
    } catch (err) {
      setError(governanceError(err));
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      {error && (
        <div data-testid="count-error">
          <Alert tone="bad">{error}</Alert>
        </div>
      )}
      <Card title="Count">
        {e.isUnopposed && (
          <p className="mb-2 text-[13.5px] text-muted">
            No category was contested: candidates are elected unopposed and no ballot was held.
          </p>
        )}
        {!shown ? (
          counted.loading && e.countFinalisedAt ? (
            <div aria-busy="true" aria-label="Loading" className="skeleton h-24 w-full" />
          ) : (
            <Button loading={busy === 'count'} onClick={count}>
              Run the count
            </Button>
          )
        ) : (
          <>
            <p className="mb-3 text-[13.5px] text-muted">
              {shown.ballotsCast} ballots, {shown.blankBallots} blank, of{' '}
              {shown.eligibleCount || e.eligibleCount} on the roll.
            </p>
            <TallyView
              categories={shown.categories}
              draws={draws}
              drawFor={c => (
                <div className="mt-2 rounded-[14px] border border-[var(--line)] bg-white/60 p-3">
                  <p className="mb-2 text-[13.5px]">
                    Candidates tied on the last seat. Run a draw of lots in front of a witness; the result is
                    stored with the witness name.
                  </p>
                  <Input
                    label={`Witness for ${c.label}`}
                    value={witness[c.categoryKey] ?? ''}
                    maxLength={120}
                    onChange={ev => setWitness({ ...witness, [c.categoryKey]: ev.target.value })}
                    error={witnessError[c.categoryKey] || undefined}
                  />
                  <Button size="sm" loading={busy === `draw-${c.categoryKey}`} onClick={() => draw(c)}>
                    Run the draw
                  </Button>
                </div>
              )}
            />
          </>
        )}
      </Card>
      <TieBreakList draws={draws} categories={shown?.categories} />
      {shown && (
        <Card title="Declare">
          {shown.hasTies ? (
            <Alert tone="warn">
              A tie for the last seat needs a draw of lots before the result can be declared.
            </Alert>
          ) : (
            <p className="mb-2 text-[13.5px] text-muted">
              Declaring hands the winners to the committee module as a draft term.
            </p>
          )}
          <Button className="mt-2" disabled={shown.hasTies} onClick={onDeclare}>
            Declare the result
          </Button>
        </Card>
      )}
      <CommitteeHandoff termId={e.committeeTermId} />
    </div>
  );
}
