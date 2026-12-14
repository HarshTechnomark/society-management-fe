'use client';
/**
 * Group detail "Posts" tab (spec 11.5): the feed of one group (posts with `scope GROUP`) through part a's `PostFeed`.
 * `group` makes the composer post into the group.
 */
import type { Group } from '@/types/community';
import { PostFeed } from '../feed/FeedScreens';

export interface GroupFeedSlotProps {
  groupId: number;
  group: Group;
}

export function GroupFeedSlot({ groupId, group }: GroupFeedSlotProps) {
  return (
    <div data-testid="group-feed-slot" data-group-id={groupId}>
      <PostFeed groupId={groupId} group={group} />
    </div>
  );
}
