'use client';
import { Card } from '@/components/common/PageHead';
import { Kpi } from '@/components/visitors/common';
import type { CountCategory, ElectedSeat, ElectionDetail, TieBreak } from '@/types/governance';
import { turnoutLabel } from '../format';
import { useCandidates, useElectionResults } from '../hooks';
import { istDateTime } from './electionForm';
import { CommitteeHandoff, GovLoad, TallyView, categoryLabel } from './parts';

/** Draws of lots with candidate names and category labels from the tally (ids only as a last resort). */
export function TieBreakList({
  draws,
  categories,
}: {
  draws: TieBreak[];
  categories?: CountCategory[] | null;
}) {
  if (draws.length === 0) return null;
  const nameOf = (id: number) =>
    categories?.flatMap(c => c.candidates).find(c => c.candidateId === id)?.name ?? `#${id}`;
  const labelOf = (key: string) => categories?.find(c => c.categoryKey === key)?.label ?? key;
  return (
    <Card title="Draw of lots">
      <ul className="text-[13.5px]">
        {draws.map(d => (
          <li key={d.categoryKey} className="border-b border-[var(--line)] py-2 last:border-0">
            <span className="font-semibold">{labelOf(d.categoryKey)}</span>: drawn {istDateTime(d.drawnAt)}{' '}
            with witness {d.witnessName}. Order: {d.order.map(nameOf).join(', ')}
          </li>
        ))}
      </ul>
    </Card>
  );
}

/** Declared results (8.7 `GET /elections/:id/results`): turnout, tally, elected per category, module 10 hand-off. */
export function ResultsPanel({ election }: { election: ElectionDetail }) {
  const load = useElectionResults(election.id);
  return (
    <GovLoad load={load}>
      {r => (
        <div className="flex flex-col gap-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <Kpi
              label="Turnout"
              value={turnoutLabel(r.ballotsCast, r.eligibleCount || election.eligibleCount)}
            />
            <Kpi label="Blank ballots" value={String(r.blankBallots)} />
            <Kpi label="Declared" value={istDateTime(r.resultsDeclaredAt ?? election.resultsDeclaredAt)} />
          </div>
          {election.isUnopposed && (
            <p className="text-[14px] text-muted">No category was contested, so no ballot was held.</p>
          )}
          <ElectedCard election={election} elected={r.elected} categories={r.categories} />
          <CommitteeHandoff termId={r.committeeTermId ?? election.committeeTermId} />
          {r.categories.length > 0 && (
            <Card title="Tally">
              <TallyView categories={r.categories} draws={election.tieBreaks} />
            </Card>
          )}
          <TieBreakList draws={election.tieBreaks} categories={r.categories} />
          {r.resultHash && <p className="break-all text-[12px] text-muted">Result seal: {r.resultHash}</p>}
        </div>
      )}
    </GovLoad>
  );
}

/**
 * The winners per category. `GET /results` (BE `ElectionTally`) may carry no `elected` list; then the declared
 * candidates (`status: 'ELECTED'`) are read from `GET /candidates` instead.
 */
function ElectedCard({
  election,
  elected,
  categories,
}: {
  election: ElectionDetail;
  elected: ElectedSeat[];
  categories: CountCategory[];
}) {
  /** No ballot for the category (fewer candidates than seats): "Elected unopposed", never "0 votes" (browser test bug 8). */
  const unopposed = (key: string) =>
    election.isUnopposed || categories.some(c => c.categoryKey === key && !c.contested);
  const fallback = useCandidates(elected.length === 0 ? election.id : null);
  const rows: ElectedSeat[] =
    elected.length > 0
      ? elected
      : (fallback.data ?? [])
          .filter(c => c.status === 'ELECTED')
          .map(c => ({
            seatCategoryKey: c.seatCategoryKey,
            candidateId: c.id,
            userId: c.userId,
            name: c.candidateName,
            voteCount: c.voteCount,
            rank: c.finalRank,
          }));
  return (
    <Card title="Elected">
      {rows.length === 0 ? (
        <p className="text-[14px] text-muted">
          {fallback.loading && elected.length === 0
            ? 'Loading the winners...'
            : 'Nobody is listed as elected.'}
        </p>
      ) : (
        <ul aria-label="Elected members" className="text-[14px]">
          {rows.map(w => (
            <li
              key={w.candidateId}
              className="flex flex-wrap justify-between gap-2 border-b border-[var(--line)] py-2 last:border-0"
            >
              <span className="font-semibold">{w.name}</span>
              <span className="text-muted">
                {categoryLabel(election.seatCategories, w.seatCategoryKey)}
                {unopposed(w.seatCategoryKey)
                  ? ' · Elected unopposed'
                  : w.voteCount != null
                    ? ` · ${w.voteCount} ${w.voteCount === 1 ? 'vote' : 'votes'}`
                    : ''}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
