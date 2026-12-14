'use client';
/**
 * Spec 11.14 Admin › Today card "Community": waiting approvals and open reports from `GET /community/admin/summary`
 * (8.23), linking into Moderation. Hidden without `community.posts.view` or the moderation plan key, and on 402.
 */
import Link from 'next/link';
import { Card } from '@/components/common/PageHead';
import { useLoad } from '@/hooks/useLoad';
import { communityAdminService } from '@/services/community/admin.service';
import { pendingTotal } from '@/services/community/mappers';
import { useCommunityAccess } from '../hooks';
import { COMMUNITY_FEATURE, COMMUNITY_PERMS } from '../keys';

export function CommunityTodayCard() {
  const { can, inPlan } = useCommunityAccess();
  const on = can(COMMUNITY_PERMS.postsView) && inPlan(COMMUNITY_FEATURE.moderation);
  const load = useLoad(() => (on ? communityAdminService.summaryQuiet() : Promise.resolve(null)), on);
  const s = load.data;
  if (!on || !s) return null;
  const waiting = pendingTotal(s);
  return (
    <Card title="Community" className="mb-4">
      <ul className="grid gap-1.5 text-[14px]" data-testid="community-today">
        <li>
          <Link href="/admin/community/moderation?tab=pending" className="font-semibold underline">
            {waiting === 1 ? '1 item waits for approval' : `${waiting} items wait for approval`}
          </Link>
        </li>
        <li>
          <Link href="/admin/community/moderation?tab=reports" className="font-semibold underline">
            {s.openReportTargets === 1 ? '1 reported item' : `${s.openReportTargets} reported items`}
          </Link>
        </li>
        {s.activeBans > 0 && (
          <li>
            <Link href="/admin/community/restrictions" className="underline">
              {s.activeBans === 1 ? '1 active posting ban' : `${s.activeBans} active posting bans`}
            </Link>
          </li>
        )}
      </ul>
      <p className="mt-2 text-[12.5px] text-muted">
        {s.upcomingEvents} upcoming events · {s.activeListings} listings · {s.postsLast7Days} posts this week
      </p>
    </Card>
  );
}
