'use client';
/**
 * Part a: Settings › Blocked neighbours (spec 11.2, 8.9) at `/community/blocked`: the people I blocked (max 200, with
 * the date) and Unblock. Unblocking is allowed during a posting ban (BR-26-27); the row leaves the list at once.
 */
import Link from 'next/link';
import { useState } from 'react';
import { Empty, PageError, Skeleton } from '@/components/resident/states/States';
import { Button } from '@/components/ui/Button';
import { useToast } from '@/components/ui/Toast';
import { useLoad } from '@/hooks/useLoad';
import { useT } from '@/lib/i18n';
import { residentHref } from '@/lib/resident/routes';
import { communityErrorText } from '@/services/community/errors';
import { safetyService } from '@/services/community/feed.service';
import { formatDate } from '../../format';
import { ResidentCommunityFrame } from '../ResidentCommunityFrame';

export function BlockedScreen() {
  const { t } = useT();
  const toast = useToast();
  const { data, loading, error, reload } = useLoad(() => safetyService.blocks(), 'blocks');
  const [gone, setGone] = useState<Set<number>>(new Set());
  const [busy, setBusy] = useState<number | null>(null);
  const rows = data?.filter(b => !gone.has(b.userId)) ?? [];

  async function unblock(userId: number, name: string) {
    setBusy(userId);
    try {
      await safetyService.unblock(userId);
      setGone(s => new Set(s).add(userId));
      toast.show(t('community.blocked.done', { name }), 'success');
    } catch (e) {
      toast.show(communityErrorText(e), 'error');
    } finally {
      setBusy(null);
    }
  }

  return (
    <ResidentCommunityFrame
      area="feed"
      title={t('community.blocked.title')}
      lead={t('community.blocked.lead')}
      segments={false}
      actions={
        <Link href={residentHref('/community/feed')} className="text-[14px] font-semibold underline">
          {t('community.feed.backToFeed')}
        </Link>
      }
    >
      <div className="mx-auto w-full max-w-[720px]">
        {error ? (
          <PageError error={error} onRetry={reload} />
        ) : loading && !data ? (
          <Skeleton lines={3} card />
        ) : rows.length === 0 ? (
          <Empty title={t('community.blocked.empty')} text={t('community.blocked.emptyText')} />
        ) : (
          <ul className="flex flex-col gap-2" data-testid="blocked-list">
            {rows.map(b => (
              <li key={b.userId} className="glass flex flex-wrap items-center justify-between gap-3 p-4">
                <span className="min-w-0">
                  <span className="block text-[14.5px] font-semibold">
                    {b.displayName}
                    {b.unitLabel ? `, ${b.unitLabel}` : ''}
                  </span>
                  {b.blockedAt && (
                    <span className="text-[12.5px] text-muted">
                      {t('community.blocked.since', { date: formatDate(b.blockedAt) })}
                    </span>
                  )}
                </span>
                <Button
                  size="sm"
                  variant="glass"
                  loading={busy === b.userId}
                  aria-label={t('community.blocked.unblockName', { name: b.displayName })}
                  onClick={() => void unblock(b.userId, b.displayName)}
                >
                  {t('community.blocked.unblock')}
                </Button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </ResidentCommunityFrame>
  );
}
