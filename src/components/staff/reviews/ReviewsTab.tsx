'use client';
import { useState } from 'react';
import { ConfirmReason } from '@/components/common/ConfirmReason';
import { Segments } from '@/components/residents/common';
import { LoadState, Pager } from '@/components/visitors/common';
import { shortDateTime } from '@/components/visitors/format';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { useToast } from '@/components/ui/Toast';
import { useLoad } from '@/hooks/useLoad';
import { domesticHelpService as svc } from '@/services/staff.helps';
import type { Review, ReviewStatus } from '@/types/staff';
import { REVIEW_STATUS_CHIP, isStale, plainStaffError, staffError } from '../format';
import { useStaffCaps } from '../hooks';

const SEGMENTS: { key: ReviewStatus; label: string }[] = [
  { key: 'PENDING', label: 'Pending' },
  { key: 'PUBLISHED', label: 'Published' },
  { key: 'HIDDEN', label: 'Hidden' },
];

/** 6.8: publish from PENDING or HIDDEN, hide from PENDING or PUBLISHED. */
export const reviewActions = (s: ReviewStatus) => ({
  publish: s === 'PENDING' || s === 'HIDDEN',
  hide: s === 'PENDING' || s === 'PUBLISHED',
});

function Stars({ n }: { n: number }) {
  return (
    <span role="img" aria-label={`${n} of 5 stars`} className="text-[16px] text-gold">
      {'★'.repeat(n)}
      <span className="text-muted">{'★'.repeat(Math.max(0, 5 - n))}</span>
    </span>
  );
}

/**
 * Admin › Staff › Reviews (spec 11.1, 8.14, Premium `staff.rate_and_review_help`): the Pending queue first, then
 * Published and Hidden; each card shows stars, text, help and flat. Publish, or Hide with a note (5–200) that the
 * reviewer is told about. The shell shows this tab only with the view permission and the feature (read mode).
 */
export function ReviewsTab() {
  const caps = useStaffCaps();
  const toast = useToast();
  const [status, setStatus] = useState<ReviewStatus>('PENDING');
  const [page, setPage] = useState(1);
  const [tick, setTick] = useState(0);
  const [hiding, setHiding] = useState<Review | null>(null);
  const [busy, setBusy] = useState<number | null>(null);
  const query = { reviewStatus: status, page, limit: 20, sortBy: 'reviewedAt' as const };
  const load = useLoad(
    () =>
      svc.reviews(query).catch(e => {
        throw plainStaffError(e);
      }),
    `${JSON.stringify(query)}-${tick}`,
  );
  const changed = () => setTick(t => t + 1);

  const act = async (r: Review, fn: () => Promise<unknown>, done: string) => {
    setBusy(r.linkId);
    try {
      await fn();
      toast.show(done);
      setHiding(null);
      changed();
    } catch (e) {
      if (isStale(e)) {
        setHiding(null);
        changed();
      }
      toast.show(staffError(e), 'error');
    } finally {
      setBusy(null);
    }
  };

  return (
    <div>
      <Segments
        label="Review status"
        options={SEGMENTS}
        value={status}
        onChange={s => {
          setStatus(s);
          setPage(1);
        }}
      />
      <LoadState
        load={load}
        feature="Ratings and reviews"
        isEmpty={d => d.items.length === 0}
        empty={
          status === 'PENDING'
            ? { title: 'Nothing to moderate', text: 'New reviews with text wait here for you.' }
            : { title: 'No reviews here' }
        }
      >
        {data => (
          <>
            <ul className="flex flex-col gap-2" aria-label="Reviews">
              {data.items.map(r => {
                const [label, tone] = REVIEW_STATUS_CHIP[r.reviewStatus];
                const can = reviewActions(r.reviewStatus);
                return (
                  <li
                    key={r.linkId}
                    aria-label={`Review of ${r.helpName}`}
                    className="rounded-2xl border border-[var(--line)] bg-white/50 p-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Stars n={r.ratingStars} />
                      <Chip tone={tone}>{label}</Chip>
                    </div>
                    {r.reviewText ? (
                      <p className="my-1.5 text-[14.5px]">{r.reviewText}</p>
                    ) : (
                      <p className="my-1.5 text-[13.5px] italic text-muted">Stars only</p>
                    )}
                    <p className="text-[13px] text-muted">
                      {r.helpName}
                      {r.unitLabel ? ` · ${r.unitLabel}` : ''}
                      {r.reviewedAt ? ` · ${shortDateTime(r.reviewedAt)}` : ''}
                    </p>
                    {r.reviewModerationNote && (
                      <p className="mt-1 text-[13px]">Note: {r.reviewModerationNote}</p>
                    )}
                    {caps.reviews.moderate && (can.publish || can.hide) && (
                      <div className="mt-2 flex justify-end gap-2">
                        {can.hide && (
                          <Button
                            size="xs"
                            variant="danger-soft"
                            aria-label={`Hide review of ${r.helpName}`}
                            onClick={() => setHiding(r)}
                          >
                            Hide
                          </Button>
                        )}
                        {can.publish && (
                          <Button
                            size="xs"
                            loading={busy === r.linkId}
                            aria-label={`Publish review of ${r.helpName}`}
                            onClick={() =>
                              void act(
                                r,
                                () => svc.publishReview(r.linkId, { version: r.version }),
                                'Review published.',
                              )
                            }
                          >
                            Publish
                          </Button>
                        )}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
            <Pager
              page={page}
              totalPages={data.pagination?.totalPages ?? 1}
              onPage={setPage}
              label="Pages of reviews"
            />
          </>
        )}
      </LoadState>
      {hiding && (
        <ConfirmReason
          open
          title={`Hide review of ${hiding.helpName}`}
          description="The reviewer is told it was hidden. Write a short note (5 to 200 characters)."
          confirmLabel="Hide"
          maxLength={200}
          onCancel={() => setHiding(null)}
          onConfirm={note =>
            act(
              hiding,
              () => svc.hideReview(hiding.linkId, { note, version: hiding.version }),
              'Review hidden.',
            )
          }
        />
      )}
    </div>
  );
}
