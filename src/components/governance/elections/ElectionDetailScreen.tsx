'use client';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { ConfirmReason } from '@/components/common/ConfirmReason';
import { ErrorState } from '@/components/common/ErrorState';
import { Card, Page, PageHead } from '@/components/common/PageHead';
import { KV, Tabs } from '@/components/residents/common';
import { PlanLocked } from '@/components/subscription/FeatureGate';
import { Alert } from '@/components/ui/Alert';
import { Button, buttonClasses } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { useToast } from '@/components/ui/Toast';
import { ApiError } from '@/lib/apiClient';
import { inr, shortDate } from '@/lib/money';
import { electionsService } from '@/services/governance.elections';
import type { ElectionDetail } from '@/types/governance';
import {
  governanceError,
  isPlanError,
  isStale,
  nextDeadline,
  plainGovernanceError,
  turnoutLabel,
} from '../format';
import { useElectionDetail, useGovernanceCaps } from '../hooks';
import { CandidatesPanel } from './CandidatesPanel';
import { EDITABLE, electionHref, isFinished, istDateTime } from './electionForm';
import { ElectionRollPanel } from './ElectionRollPanel';
import { PaperNominationDialog } from './PaperNominationDialog';
import { ElectionFlow, StatusChip, TimelineList } from './parts';
import { ResultsPanel } from './ResultsPanel';

type Tab = 'overview' | 'roll' | 'candidates' | 'results';
type Dialog = 'announce' | 'cancel' | 'delete' | 'paper' | null;
const TABS: Tab[] = ['overview', 'roll', 'candidates', 'results'];

/**
 * Election detail (spec 11.1, 8.7): status strip, Announce (step-up, freezes the roll), roll and turnout,
 * candidates with paper nominations, Cancel (step-up), results with the committee hand-off, and the "Officer desk"
 * button for the assigned returning officer (BR-22-69).
 */
export function ElectionDetailScreen({ electionId }: { electionId: number }) {
  const load = useElectionDetail(electionId);
  if (load.error) {
    if (isPlanError(load.error)) return <PlanLocked title="Elections" />;
    const notFound = load.error instanceof ApiError && load.error.status === 404;
    return (
      <Page>
        {notFound ? (
          <Card title="Election not found">
            <p className="mb-3 text-[14px] text-muted">
              It may have been deleted, or it belongs to another society.
            </p>
            <Link href="/admin/governance/elections" className="font-semibold text-navy">
              Back to elections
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
  return <Detail e={load.data} reload={load.reload} />;
}

function Detail({ e, reload }: { e: ElectionDetail; reload: () => void }) {
  const caps = useGovernanceCaps();
  const router = useRouter();
  const toast = useToast();
  const params = useSearchParams();
  const initial = params?.get('tab') as Tab | null;
  const [tab, setTab] = useState<Tab>(
    initial && TABS.includes(initial) ? initial : e.status === 'RESULTS_DECLARED' ? 'results' : 'overview',
  );
  const [dialog, setDialog] = useState<Dialog>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [stale, setStale] = useState(false);
  const [candidatesSignal, setCandidatesSignal] = useState(0);
  const s = e.status;
  const deadline = nextDeadline(s, e);

  const fail = (err: unknown) => {
    setDialog(null);
    if (isStale(err)) setStale(true);
    else setError(governanceError(err));
  };
  const announce = async () => {
    setBusy(true);
    setError(null);
    try {
      await electionsService.announce(e.id, { version: e.version });
      toast.show('Election announced. The voter list is frozen and the notice is on its way.');
      setDialog(null);
      reload();
    } catch (err) {
      fail(err);
    } finally {
      setBusy(false);
    }
  };
  const remove = async () => {
    setBusy(true);
    try {
      await electionsService.remove(e.id, { version: e.version });
      toast.show('Draft deleted.');
      router.push('/admin/governance/elections');
    } catch (err) {
      fail(err);
    } finally {
      setBusy(false);
    }
  };

  const tabs: { key: Tab; label: string }[] = [
    { key: 'overview', label: 'Overview' },
    { key: 'roll', label: 'Voter roll' },
    { key: 'candidates', label: 'Candidates' },
    ...(s === 'RESULTS_DECLARED' ? [{ key: 'results' as Tab, label: 'Results' }] : []),
  ];
  const shownTab = tabs.some(t => t.key === tab) ? tab : 'overview';

  return (
    <Page>
      <PageHead
        title={e.title}
        sub={`${e.totalSeats} seats · Returning officer ${e.returningOfficer?.name ?? 'not set'}`}
        actions={
          <>
            {e.isOfficer && (
              <Link href={`${electionHref(e.id)}/officer`} className={buttonClasses('gold', 'sm')}>
                Officer desk
              </Link>
            )}
            {EDITABLE.includes(s) && caps.elections.edit && (
              <Link href={`${electionHref(e.id)}/edit`} className={buttonClasses('glass', 'sm')}>
                Edit
              </Link>
            )}
            {s === 'DRAFT' && caps.elections.announce && (
              <Button size="sm" onClick={() => setDialog('announce')}>
                Announce
              </Button>
            )}
            {s === 'DRAFT' && caps.elections.delete && (
              <Button size="sm" variant="danger-soft" onClick={() => setDialog('delete')}>
                Delete draft
              </Button>
            )}
            {!isFinished(s) && s !== 'DRAFT' && caps.elections.cancel && (
              <Button size="sm" variant="danger-soft" onClick={() => setDialog('cancel')}>
                Cancel election
              </Button>
            )}
          </>
        }
      />
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <StatusChip status={s} />
        {deadline && <span className="text-[13px] text-muted">Next deadline {istDateTime(deadline)}</span>}
        <Link href="/admin/governance/elections" className="ml-auto text-[13px] font-semibold text-navy">
          All elections
        </Link>
      </div>
      {stale && (
        <div className="mb-3">
          <Alert tone="warn">
            Someone else changed this election just now.{' '}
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
        <div className="mb-3" data-testid="election-action-error">
          <Alert tone="bad">{error}</Alert>
        </div>
      )}
      {e.integrityStatus === 'MISMATCH' && (
        <div className="mb-3">
          <Alert tone="bad">
            The nightly integrity check found a mismatch in this election. The Chairman and Secretary were
            told.
          </Alert>
        </div>
      )}
      {s === 'CANCELLED' ? (
        <div className="mb-4">
          <Alert tone="info">
            Cancelled {shortDate(e.cancelledAt)}
            {e.cancelReason ? `: ${e.cancelReason}` : '.'} No committee is handed over.
          </Alert>
        </div>
      ) : (
        <ElectionFlow status={s} />
      )}
      {e.isUnopposed && s === 'COUNTING' && (
        <div className="mb-3">
          <Alert tone="info">
            No category is contested, so no ballot is held. The returning officer declares the result.
          </Alert>
        </div>
      )}

      <Tabs label="Election sections" tabs={tabs} value={shownTab} onChange={setTab} />
      <div role="tabpanel" id={`panel-${shownTab}`} aria-labelledby={`tab-${shownTab}`}>
        {shownTab === 'overview' && <Overview e={e} />}
        {shownTab === 'roll' && (
          <Card>
            <ElectionRollPanel electionId={e.id} status={s} />
          </Card>
        )}
        {shownTab === 'candidates' && (
          <Card>
            <CandidatesPanel
              electionId={e.id}
              categories={e.seatCategories}
              reloadSignal={candidatesSignal}
              toolbar={
                s === 'NOMINATIONS_OPEN' && caps.elections.paperNomination ? (
                  <div className="mb-3 flex justify-end">
                    <Button size="sm" variant="glass" onClick={() => setDialog('paper')}>
                      File a paper nomination
                    </Button>
                  </div>
                ) : undefined
              }
            />
          </Card>
        )}
        {shownTab === 'results' && <ResultsPanel election={e} />}
      </div>

      {dialog === 'paper' && (
        <PaperNominationDialog
          electionId={e.id}
          categories={e.seatCategories}
          officerId={e.returningOfficer?.id ?? null}
          onClose={() => setDialog(null)}
          onDone={() => (setDialog(null), setCandidatesSignal(n => n + 1))}
        />
      )}
      <Modal
        open={dialog === 'announce'}
        onClose={() => setDialog(null)}
        title="Announce this election?"
        description="The voter list is built and frozen, and the election notice goes to every member. You will be asked to confirm it is you."
        footer={
          <>
            <Button variant="ghost" onClick={() => setDialog(null)}>
              Not now
            </Button>
            <Button loading={busy} onClick={announce}>
              Announce
            </Button>
          </>
        }
      >
        <p className="text-[14px]">
          Nominations open {istDateTime(e.nominationsOpenAt)}; polling {istDateTime(e.pollingOpensAt)} to{' '}
          {istDateTime(e.pollingClosesAt)}.
        </p>
      </Modal>
      <Modal
        open={dialog === 'delete'}
        onClose={() => setDialog(null)}
        title="Delete this draft?"
        description="The draft election is removed."
        footer={
          <>
            <Button variant="ghost" onClick={() => setDialog(null)}>
              Keep it
            </Button>
            <Button variant="danger" loading={busy} onClick={remove}>
              Delete
            </Button>
          </>
        }
      >
        <p className="text-[14px]">{e.title}</p>
      </Modal>
      <ConfirmReason
        open={dialog === 'cancel'}
        title="Cancel this election"
        description="The roll and counts stay on record and no committee is handed over. You will be asked to confirm it is you."
        confirmLabel="Cancel election"
        minLength={10}
        maxLength={300}
        onCancel={() => setDialog(null)}
        onConfirm={async reason => {
          try {
            await electionsService.cancel(e.id, { reason });
            toast.show('Election cancelled.');
            setDialog(null);
            reload();
          } catch (err) {
            fail(err);
          }
        }}
      />
    </Page>
  );
}

function Overview({ e }: { e: ElectionDetail }) {
  const v = e.voterRules;
  const c = e.candidateRules;
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card title="Timeline">
        <TimelineList t={e} />
      </Card>
      <Card title="Seats">
        <dl>
          {e.seatCategories.map(cat => (
            <KV key={cat.key} label={cat.label}>
              {cat.seats}
            </KV>
          ))}
          <KV label="Total">{e.totalSeats}</KV>
        </dl>
        {e.description && <p className="mt-2 text-[13.5px]">{e.description}</p>}
      </Card>
      <Card title="Voters">
        <dl>
          <KV label="Who votes">{v.audience === 'OWNERS' ? 'Owners' : 'Owners and tenants'}</KV>
          <KV label="Basis">{e.voteBasis === 'UNIT' ? 'One vote per flat' : 'One vote per member'}</KV>
          <KV label="Dues">{v.duesCleared ? `Cleared (up to ${inr(v.maxDuesPaise)})` : 'No dues rule'}</KV>
          <KV label="Proxies">{e.proxyAllowed ? 'Allowed' : 'Not allowed'}</KV>
          {e.status !== 'DRAFT' && <KV label="Turnout">{turnoutLabel(e.ballotsCast, e.eligibleCount)}</KV>}
          {e.rollFrozenAt && <KV label="Roll frozen">{istDateTime(e.rollFrozenAt)}</KV>}
        </dl>
      </Card>
      <Card title="Candidates and term">
        <dl>
          <KV label="Owners only">{c.ownersOnly ? 'Yes' : 'No'}</KV>
          <KV label="Dues">{c.duesCleared ? `Cleared (up to ${inr(c.maxDuesPaise)})` : 'No dues rule'}</KV>
          <KV label="Minimum ownership">
            {c.minOwnershipMonths ? `${c.minOwnershipMonths} months` : 'None'}
          </KV>
          <KV label="One per flat">{c.onePerFlat ? 'Yes' : 'No'}</KV>
          <KV label="Must live here">{c.residingOnly ? 'Yes' : 'No'}</KV>
          <KV label="New term">
            {e.termStartDate ? `${shortDate(e.termStartDate)} to ${shortDate(e.termEndDate)}` : 'Not set'}
          </KV>
          {e.announcedAt && <KV label="Announced">{istDateTime(e.announcedAt)}</KV>}
        </dl>
      </Card>
    </div>
  );
}
