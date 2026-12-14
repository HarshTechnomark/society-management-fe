'use client';
/**
 * Spec 11.9 Admin › Community › Posts: table of all posts (cursor pages, pinned first) with filters status, category,
 * group and text search; columns author, flat, category, status, reports, comments, posted; row actions Pin, Unpin,
 * Lock / Unlock comments, Hide, Restore, Remove by permission (BR-26-23). The detail drawer (`?open=<id>`) shows the
 * post, photos, moderation note and the comments with Hide / Restore / Remove.
 */
import { useCallback, useState } from 'react';
import { Card } from '@/components/common/PageHead';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Drawer } from '@/components/ui/Drawer';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { useLoad } from '@/hooks/useLoad';
import { commentsService, moderationService, postsService } from '@/services/community/feed.service';
import { groupsService } from '@/services/community/groups.service';
import {
  POST_CATEGORIES,
  type Comment,
  type ModerationAction,
  type Post,
  type PostCategory,
  type PostListQuery,
} from '@/types/community';
import { formatDateTime } from '../format';
import { useCommunityAccess } from '../hooks';
import { COMMUNITY_PERMS } from '../keys';
import { StatusChip } from '../shared/Chips';
import { PhotoGrid } from '../shared/Photos';
import { AdminCommunityFrame } from './AdminCommunityFrame';
import {
  Filters,
  ListState,
  OwnContentNote,
  ReasonDialog,
  Table,
  Td,
  useQueryId,
  useRunner,
  type ReasonAsk,
} from './shared';

export const CATEGORY_LABEL: Record<PostCategory, string> = {
  GENERAL: 'General',
  RECOMMENDATION: 'Recommendation',
  SAFETY_ALERT: 'Safety alert',
  CELEBRATION: 'Celebration',
};
const STATUSES = ['PUBLISHED', 'PENDING_REVIEW', 'HIDDEN', 'REMOVED'] as const;
const STATUS_LABEL: Record<(typeof STATUSES)[number], string> = {
  PUBLISHED: 'Published',
  PENDING_REVIEW: 'Waiting for approval',
  HIDDEN: 'Hidden',
  REMOVED: 'Removed',
};

/** Moderator actions on one post or comment, shared by the table row and the drawer. */
export function usePostActions(onDone: () => void) {
  const { can } = useCommunityAccess();
  const { busy, run } = useRunner(onDone);
  const [ask, setAsk] = useState<ReasonAsk | null>(null);
  const canEdit = can(COMMUNITY_PERMS.postsEdit);
  const canDelete = can(COMMUNITY_PERMS.postsDelete);

  const act = (
    type: 'posts' | 'comments',
    id: number,
    action: ModerationAction,
    done: string,
    note?: string,
  ) =>
    run(`${type}-${id}-${action}`, () => moderationService.act(type, id, action, note ? { note } : {}), done);

  const buttons = (
    type: 'posts' | 'comments',
    item: { id: number; status: string; author?: { isMe: boolean } | null },
    post?: Post,
  ) => {
    if (item.author?.isMe) return <OwnContentNote />;
    const k = (a: string) => busy === `${type}-${item.id}-${a}`;
    const what = type === 'posts' ? 'post' : 'comment';
    const live = item.status === 'PUBLISHED';
    return (
      <span className="flex flex-wrap gap-1.5">
        {post && canEdit && live && (
          <>
            <Button
              size="xs"
              variant="ghost"
              loading={k('pin') || k('unpin')}
              onClick={() =>
                void (post.isPinned
                  ? act('posts', post.id, 'unpin', 'Unpinned')
                  : act('posts', post.id, 'pin', 'Pinned'))
              }
            >
              {post.isPinned ? 'Unpin' : 'Pin'}
            </Button>
            <Button
              size="xs"
              variant="ghost"
              loading={k('lock-comments') || k('unlock-comments')}
              onClick={() =>
                void (post.commentsLocked
                  ? act('posts', post.id, 'unlock-comments', 'Comments unlocked')
                  : act('posts', post.id, 'lock-comments', 'Comments locked'))
              }
            >
              {post.commentsLocked ? 'Unlock comments' : 'Lock comments'}
            </Button>
          </>
        )}
        {canEdit && live && (
          <Button
            size="xs"
            variant="glass"
            onClick={() =>
              setAsk({
                title: `Hide this ${what}`,
                description: 'Residents stop seeing it. A note is optional.',
                confirm: 'Hide',
                minLength: 0,
                onConfirm: note => act(type, item.id, 'hide', 'Hidden', note || undefined),
              })
            }
          >
            Hide
          </Button>
        )}
        {canEdit && item.status === 'HIDDEN' && (
          <Button
            size="xs"
            variant="glass"
            loading={k('restore')}
            onClick={() => void act(type, item.id, 'restore', 'Restored')}
          >
            Restore
          </Button>
        )}
        {canDelete && item.status !== 'REMOVED' && item.status !== 'DELETED' && (
          <Button
            size="xs"
            variant="danger-soft"
            onClick={() =>
              setAsk({
                title: `Remove this ${what}`,
                description: 'Removed content cannot be restored. The author sees your note.',
                confirm: 'Remove',
                onConfirm: note => act(type, item.id, 'remove', 'Removed', note),
              })
            }
          >
            Remove
          </Button>
        )}
      </span>
    );
  };
  return { buttons, dialog: <ReasonDialog ask={ask} onClose={() => setAsk(null)} /> };
}

export function PostsAdminScreen() {
  const [status, setStatus] = useState('');
  const [category, setCategory] = useState('');
  const [groupId, setGroupId] = useState('');
  const [q, setQ] = useState('');
  const [tick, setTick] = useState(0);
  const [more, setMore] = useState<{ items: Post[]; cursor: string | null } | null>(null);
  const [open, setOpen] = useState<number | null>(null);
  const [deep, setDeep] = useQueryId('open');
  const openId = open ?? deep;
  const refresh = useCallback(() => {
    setMore(null);
    setTick(t => t + 1);
  }, []);
  const search = q.trim().length >= 2 ? q.trim().slice(0, 60) : undefined;
  const query: PostListQuery = {
    ...(groupId ? { scope: 'GROUP', groupId: Number(groupId) } : { scope: 'FEED' }),
    status: (status || undefined) as PostListQuery['status'],
    category: (category || undefined) as PostCategory | undefined,
    q: search,
    limit: 20,
  };
  const load = useLoad(() => postsService.list(query), JSON.stringify(query) + tick);
  const groups = useLoad(() => groupsService.list({ status: 'ACTIVE', limit: 100 }).catch(() => null), null);
  const rows = [...(load.data?.items ?? []), ...(more?.items ?? [])];
  const next = more ? more.cursor : (load.data?.nextCursor ?? null);
  const [loadingMore, setLoadingMore] = useState(false);
  const { buttons, dialog } = usePostActions(refresh);

  const loadMore = async () => {
    if (!next) return;
    setLoadingMore(true);
    try {
      const r = await postsService.list({ ...query, cursor: next });
      setMore(m => ({ items: [...(m?.items ?? []), ...r.items], cursor: r.nextCursor }));
    } finally {
      setLoadingMore(false);
    }
  };

  const filter = (set: (v: string) => void) => (v: string) => {
    set(v);
    setMore(null);
  };

  return (
    <AdminCommunityFrame section="posts">
      <Card>
        <Filters>
          <Input label="Search" type="search" value={q} onChange={e => filter(setQ)(e.target.value)} />
          <Select
            label="Status"
            value={status}
            onChange={e => filter(setStatus)(e.target.value)}
            options={[
              { value: '', label: 'Any status' },
              ...STATUSES.map(s => ({ value: s, label: STATUS_LABEL[s] })),
            ]}
          />
          <Select
            label="Category"
            value={category}
            onChange={e => filter(setCategory)(e.target.value)}
            options={[
              { value: '', label: 'All categories' },
              ...POST_CATEGORIES.map(c => ({ value: c, label: CATEGORY_LABEL[c] })),
            ]}
          />
          <Select
            label="Group"
            value={groupId}
            onChange={e => filter(setGroupId)(e.target.value)}
            options={[
              { value: '', label: 'Society feed' },
              ...(groups.data?.items ?? []).map(g => ({ value: String(g.id), label: g.name })),
            ]}
          />
        </Filters>
        <ListState
          error={load.error}
          loading={load.loading}
          empty={rows.length === 0 && 'No posts match.'}
          onRetry={load.reload}
        >
          <Table
            caption="Posts"
            head={['Post', 'Author', 'Flat', 'Category', 'Status', 'Reports', 'Comments', 'Posted', '']}
          >
            {rows.map(p => (
              <tr key={p.id} data-testid={`post-row-${p.id}`}>
                <Td className="max-w-[260px]">
                  <button
                    type="button"
                    className="block max-w-full truncate text-left font-semibold underline-offset-2 hover:underline"
                    onClick={() => setOpen(p.id)}
                  >
                    {p.isPinned && <span className="mr-1 text-muted">Pinned ·</span>}
                    {p.body || (p.kind === 'EVENT_PHOTO' ? 'Event photo' : '(photo post)')}
                  </button>
                </Td>
                <Td>{p.author.displayName}</Td>
                <Td>{p.author.unitLabel ?? '-'}</Td>
                <Td>{CATEGORY_LABEL[p.category]}</Td>
                <Td>
                  <StatusChip status={p.status} />
                </Td>
                <Td>{p.openReportCount ?? 0}</Td>
                <Td>{p.commentCount}</Td>
                <Td className="whitespace-nowrap">{formatDateTime(p.publishedAt)}</Td>
                <Td>{buttons('posts', p, p)}</Td>
              </tr>
            ))}
          </Table>
          {next && (
            <div className="pt-3 text-center">
              <Button size="sm" variant="ghost" loading={loadingMore} onClick={() => void loadMore()}>
                Load more
              </Button>
            </div>
          )}
        </ListState>
      </Card>
      {dialog}
      <PostDrawer
        id={openId}
        onClose={() => {
          setOpen(null);
          setDeep(null);
        }}
        onChanged={refresh}
      />
    </AdminCommunityFrame>
  );
}

function PostDrawer({
  id,
  onClose,
  onChanged,
}: {
  id: number | null;
  onClose: () => void;
  onChanged: () => void;
}) {
  const [tick, setTick] = useState(0);
  const post = useLoad(() => (id ? postsService.get(id) : Promise.resolve(null)), `${id}-${tick}`);
  const comments = useLoad(
    () => (id ? commentsService.list(id, { limit: 50 }) : Promise.resolve(null)),
    `${id}-${tick}`,
  );
  const done = useCallback(() => {
    setTick(t => t + 1);
    onChanged();
  }, [onChanged]);
  const { buttons, dialog } = usePostActions(done);
  const p = post.data;
  const flat = (list: Comment[]): Comment[] => list.flatMap(c => [c, ...c.replies]);
  return (
    <Drawer open={id !== null} onClose={onClose} title="Post" size={640}>
      <ListState error={post.error} loading={post.loading} empty={false} onRetry={post.reload}>
        {p && (
          <div data-testid="post-drawer">
            <div className="mb-2 flex flex-wrap items-center gap-1.5">
              <StatusChip status={p.status} />
              <Chip>{CATEGORY_LABEL[p.category]}</Chip>
              {p.isPinned && <Chip tone="gold">Pinned</Chip>}
              {p.commentsLocked && <Chip>Comments locked</Chip>}
              {(p.openReportCount ?? 0) > 0 && <Chip tone="bad">{p.openReportCount} open reports</Chip>}
            </div>
            <p className="text-[13px] text-muted">
              {[p.author.displayName, p.author.unitLabel].filter(Boolean).join(', ')} ·{' '}
              {formatDateTime(p.publishedAt)}
            </p>
            <p className="mt-2 whitespace-pre-wrap text-[15px]">{p.body}</p>
            {p.photos.length > 0 && (
              <div className="mt-3">
                <PhotoGrid photos={p.photos} alt="Post photo" />
              </div>
            )}
            {p.moderationNote && (
              <p className="mt-3 rounded-[12px] bg-white/60 p-2 text-[13px]">
                Moderator note: {p.moderationNote}
              </p>
            )}
            <div className="mt-3">{buttons('posts', p, p)}</div>
            <h3 className="mb-2 mt-5 text-[15px] font-bold">Comments ({p.commentCount})</h3>
            <ListState
              error={comments.error}
              loading={comments.loading}
              empty={(comments.data?.items.length ?? 0) === 0 && 'No comments.'}
              onRetry={comments.reload}
            >
              <ul className="grid gap-2">
                {flat(comments.data?.items ?? []).map(c => (
                  <li
                    key={c.id}
                    className={`rounded-[12px] bg-white/50 p-2.5 text-[13.5px] ${c.parentCommentId ? 'ml-6' : ''}`}
                  >
                    {c.removed ? (
                      <span className="text-muted">Comment removed</span>
                    ) : (
                      <>
                        <span className="flex flex-wrap items-center gap-1.5">
                          <span className="font-semibold">{c.author?.displayName}</span>
                          <StatusChip status={c.status} />
                        </span>
                        <span className="mt-1 block whitespace-pre-wrap">{c.body}</span>
                        <span className="mt-1 block">{buttons('comments', c)}</span>
                      </>
                    )}
                  </li>
                ))}
              </ul>
            </ListState>
          </div>
        )}
      </ListState>
      {dialog}
    </Drawer>
  );
}
