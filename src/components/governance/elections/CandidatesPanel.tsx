'use client';
import { useEffect, type ReactNode } from 'react';
import { Chip } from '@/components/ui/Chip';
import type { Candidate, SeatCategory } from '@/types/governance';
import { CANDIDATE_STATUS_CHIP, CONSENT_CHIP, candidateReasonText } from '../format';
import { useCandidates } from '../hooks';
import { GovLoad } from './parts';

/** Candidates in name order (BR-22-64), grouped by seat category. */
export function byCategory(list: Candidate[], cats: SeatCategory[]) {
  const sorted = [...list].sort((a, b) => a.candidateName.localeCompare(b.candidateName));
  const keys = [...cats.map(c => c.key), ...sorted.map(c => c.seatCategoryKey)].filter(
    (k, i, all) => all.indexOf(k) === i,
  );
  return keys.map(key => ({
    key,
    label: cats.find(c => c.key === key)?.label ?? key,
    seats: cats.find(c => c.key === key)?.seats ?? 0,
    items: sorted.filter(c => c.seatCategoryKey === key),
  }));
}

/** Eligibility check of a nomination (BR-22-59): the failing rules the server stored, without amounts. */
export function checkText(c: Candidate): string | null {
  const e = c.eligibilityCheck;
  if (!e) return null;
  // 22.4 stores `{ filing, scrutiny, sponsors }`, each check `{ at, passed, reasons[] }`: the latest one wins.
  const latest = [e.scrutiny, e.filing].find(x => x && typeof x === 'object') as
    { passed?: unknown; reasons?: unknown } | undefined;
  if (latest) {
    const reasons = Array.isArray(latest.reasons) ? latest.reasons : [];
    if (latest.passed === true || reasons.length === 0) return 'Eligibility check passed';
    return `Eligibility check failed: ${candidateReasonText(reasons)}`;
  }
  const failed = Array.isArray(e.failed)
    ? (e.failed as unknown[]).map(String)
    : Object.entries(e)
        .filter(([, v]) => v === false)
        .map(([k]) => k);
  if (e.ok === true || e.passed === true || (failed.length === 0 && Object.keys(e).length > 0))
    return 'Eligibility check passed';
  return failed.length
    ? `Eligibility check failed: ${failed.map(f => f.toLowerCase().replace(/_/g, ' ')).join(', ')}`
    : null;
}

/**
 * Nominations of an election (8.7 `GET /elections/:id/candidates`): status, proposer and seconder with consent,
 * paper filing, reject reason, eligibility check. The officer desk passes scrutiny `actions`.
 */
export function CandidatesPanel({
  electionId,
  categories,
  actions,
  toolbar,
  reloadSignal = 0,
}: {
  electionId: number;
  categories: SeatCategory[];
  actions?: (c: Candidate) => ReactNode;
  toolbar?: ReactNode;
  reloadSignal?: number;
}) {
  const load = useCandidates(electionId);
  const { reload } = load;
  useEffect(() => {
    if (reloadSignal) reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reload only when the signal changes
  }, [reloadSignal]);
  return (
    <div>
      {toolbar}
      <GovLoad
        load={load}
        isEmpty={d => d.length === 0}
        empty={{ title: 'No nominations yet', text: 'Nominations appear here once members file them.' }}
      >
        {list => (
          <div className="flex flex-col gap-4">
            {byCategory(list, categories).map(g => (
              <section key={g.key} aria-label={`Candidates ${g.label}`}>
                <h3 className="mb-1 text-[15px] font-bold">
                  {g.label}{' '}
                  <span className="text-[13px] font-normal text-muted">
                    {g.seats} {g.seats === 1 ? 'seat' : 'seats'} ·{' '}
                    {g.items.filter(c => c.status === 'ACCEPTED').length} accepted
                  </span>
                </h3>
                {g.items.length === 0 ? (
                  <p className="text-[13.5px] text-muted">No nominations in this category.</p>
                ) : (
                  <ul className="divide-y divide-[var(--line)]">
                    {g.items.map(c => {
                      const [sl, st] = CANDIDATE_STATUS_CHIP[c.status];
                      const check = checkText(c);
                      return (
                        <li key={c.id} className="flex flex-wrap items-start justify-between gap-3 py-2.5">
                          <div className="min-w-0 text-[14px]">
                            <p className="flex flex-wrap items-center gap-2">
                              <span className="font-semibold">{c.candidateName}</span>
                              {c.unitLabel && <span className="text-muted">{c.unitLabel}</span>}
                              <Chip tone={st}>{sl}</Chip>
                              {c.filedBy === 'ADMIN' && <Chip tone="neutral">Paper form</Chip>}
                            </p>
                            <p className="mt-1 flex flex-wrap items-center gap-1.5 text-[13px] text-muted">
                              Proposer {c.proposer?.name ?? '-'}
                              <Chip tone={CONSENT_CHIP[c.proposerConsent][1]}>
                                {CONSENT_CHIP[c.proposerConsent][0]}
                              </Chip>
                              · Seconder {c.seconder?.name ?? '-'}
                              <Chip tone={CONSENT_CHIP[c.seconderConsent][1]}>
                                {CONSENT_CHIP[c.seconderConsent][0]}
                              </Chip>
                            </p>
                            {c.manifesto && <p className="mt-1 text-[13px]">{c.manifesto}</p>}
                            {check && <p className="mt-1 text-[12.5px] text-muted">{check}</p>}
                            {c.rejectReason && (
                              <p className="mt-1 text-[12.5px] text-bad">Rejected: {c.rejectReason}</p>
                            )}
                          </div>
                          {actions && <div className="flex flex-wrap gap-1.5">{actions(c)}</div>}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>
            ))}
          </div>
        )}
      </GovLoad>
    </div>
  );
}
