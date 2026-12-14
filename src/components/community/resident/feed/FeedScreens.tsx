'use client';
/**
 * Part a: Feed (spec 11.1) and Post detail. `PostFeed` is the list (also the feed tab of a group: `groupId` + `group`):
 * category chips and "My posts", search (2-60 characters), pinned first, cursor "Load more", 30 s poll (no socket client
 * yet) with a "New posts" pill when scrolled down, composer (floating "Post" on phones, button on desktop), held and
 * filter messages after posting, report / block / edit / delete. `FeedScreen` adds the desktop "Society snapshot"
 * column (pinned, next event, active listings). `PostDetailScreen` shows one post with its comments.
 */
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Empty, PageError, Skeleton } from '@/components/resident/states/States';
import { Button } from '@/components/ui/Button';
import { cx } from '@/components/ui/cx';
import { Input } from '@/components/ui/Input';
import { useToast } from '@/components/ui/Toast';
import { useLoad } from '@/hooks/useLoad';
import { useT, type MessageKey } from '@/lib/i18n';
import { residentHref } from '@/lib/resident/routes';
import { eventsService } from '@/services/community/events.service';
import { postsService } from '@/services/community/feed.service';
import { listingsService } from '@/services/community/listings.service';
import {
  POST_CATEGORIES,
  type CursorPage,
  type Post,
  type PostCategory,
  type PostListQuery,
} from '@/types/community';
import { formatDateTime } from '../../format';
import { canSeeResidentArea, useCommunityAccess, useCommunityConfig, useCommunityPolling } from '../../hooks';
import { COMMUNITY_FEATURE } from '../../keys';
import { PostComposer, type ComposerGroup } from '../../shared/Composer';
import { BlockSheet, ReportSheet } from '../../shared/SafetySheets';
import { ItemLoader } from '../AreaList';
import { ResidentCommunityFrame } from '../ResidentCommunityFrame';
import { CommentsSection } from './Comments';
import { blockableUserId, searchTerm, SEARCH_MAX, SEARCH_MIN } from './feedUtils';
import { ConfirmDelete, PostCard, type PostAction } from './PostCard';

type Filter = 'ALL' | 'MINE' | PostCategory;

/** Scrolled far enough that new posts should wait behind the pill instead of jumping the list. */
const SCROLLED_PX = 400;

/** Merges a fresh first page into the list: fresh rows first (pinned order kept), older rows after. */
export function mergeFirstPage(current: Post[], fresh: Post[]): Post[] {
  const ids = new Set(fresh.map(p => p.id));
  return [...fresh, ...current.filter(p => !ids.has(p.id))];
}

export function PostFeed({
  groupId,
  group,
  initialFilter = 'ALL',
}: {
  groupId?: number;
  group?: ComposerGroup;
  /** `MINE` opens "My posts" (link `/community/feed?mine=1`, e.g. from a "Not approved" notification). */
  initialFilter?: 'ALL' | 'MINE';
}) {
  const { t } = useT();
  const toast = useToast();
  const { config } = useCommunityConfig();
  const [filter, setFilter] = useState<Filter>(groupId ? 'ALL' : initialFilter);
  const [searchOpen, setSearchOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const [q, setQ] = useState<string | null>(null);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const [loadingMore, setLoadingMore] = useState(false);
  const [fresh, setFresh] = useState<Post[] | null>(null);
  const [composer, setComposer] = useState<{ edit?: Post } | null>(null);
  const [held, setHeld] = useState(false);
  const [report, setReport] = useState<Post | null>(null);
  const [block, setBlock] = useState<Post | null>(null);
  const [remove, setRemove] = useState<Post | null>(null);

  const query: PostListQuery = {
    scope: groupId ? 'GROUP' : filter === 'MINE' ? 'MINE' : 'FEED',
    ...(groupId ? { groupId } : {}),
    ...(filter !== 'ALL' && filter !== 'MINE' ? { category: filter } : {}),
    ...(q ? { q } : {}),
  };
  const queryKey = JSON.stringify(query);
  const loadKey = `${queryKey}#${tick}`;
  // the answer is kept with the query it belongs to: a new filter or search shows the skeleton, not old rows
  const [st, setSt] = useState<{ key: string; data: CursorPage<Post> | null; error: unknown }>({
    key: '',
    data: null,
    error: null,
  });
  const current = st.key === loadKey;
  const data = current ? st.data : null;
  const error = current ? st.error : null;
  const setData = (fn: (d: CursorPage<Post> | null) => CursorPage<Post> | null) =>
    setSt(s => ({ ...s, data: fn(s.data) }));
  const queryRef = useRef(query);
  const dataRef = useRef(data);
  useEffect(() => {
    queryRef.current = query;
    dataRef.current = data;
  });

  useEffect(() => {
    let live = true;
    postsService.list(JSON.parse(queryKey) as PostListQuery).then(
      d => live && setSt({ key: loadKey, data: d, error: null }),
      e => live && setSt({ key: loadKey, data: null, error: e }),
    );
    return () => {
      live = false;
    };
  }, [queryKey, loadKey]);

  const poll = useCallback(async () => {
    let page: CursorPage<Post>;
    try {
      page = await postsService.poll(queryRef.current);
    } catch {
      return; // a failed poll keeps the list; the next one retries
    }
    const shown = dataRef.current;
    if (!shown) return;
    const known = new Set(shown.items.map(p => p.id));
    const hasNew = page.items.some(p => !known.has(p.id));
    const byId = new Map(page.items.map(p => [p.id, p]));
    // counts and edits of rows already on screen refresh in place
    const updated = shown.items.map(p => byId.get(p.id) ?? p);
    const scrolled = typeof window !== 'undefined' && window.scrollY > SCROLLED_PX;
    if (hasNew && scrolled) {
      setData(d => d && { ...d, items: updated });
      setFresh(page.items);
    } else setData(d => d && { ...d, items: hasNew ? mergeFirstPage(updated, page.items) : updated });
  }, []);
  useCommunityPolling(() => void poll(), !!data);

  function showFresh() {
    const next = fresh;
    if (next) setData(d => d && { ...d, items: mergeFirstPage(d.items, next) });
    setFresh(null);
    window.scrollTo?.({ top: 0, behavior: 'smooth' });
  }

  async function loadMore() {
    if (!data?.nextCursor) return;
    setLoadingMore(true);
    try {
      const next = await postsService.list({ ...query, cursor: data.nextCursor });
      const ids = new Set(data.items.map(p => p.id));
      setData(d => ({
        items: [...(d?.items ?? []), ...next.items.filter(p => !ids.has(p.id))],
        nextCursor: next.nextCursor,
      }));
    } catch (e) {
      setSt(s => ({ ...s, data: null, error: e }));
    } finally {
      setLoadingMore(false);
    }
  }

  function search(e: FormEvent) {
    e.preventDefault();
    if (!draft.trim()) {
      setQ(null);
      setSearchError(null);
      return;
    }
    const term = searchTerm(draft);
    if (!term) {
      setSearchError(t('community.feed.searchLength', { min: SEARCH_MIN, max: SEARCH_MAX }));
      return;
    }
    setSearchError(null);
    setFresh(null);
    setQ(term);
  }

  const drop = (fn: (p: Post) => boolean) => setData(d => d && { ...d, items: d.items.filter(p => !fn(p)) });
  const replace = (p: Post) => setData(d => d && { ...d, items: d.items.map(x => (x.id === p.id ? p : x)) });

  function saved(p: Post, editing: boolean) {
    if (editing) {
      replace(p);
      if (p.status === 'PENDING_REVIEW') setHeld(true);
    } else if (p.held || p.status !== 'PUBLISHED') {
      setHeld(true);
      if (filter === 'MINE') setData(d => d && { ...d, items: [p, ...d.items] });
    } else {
      setData(d => d && { ...d, items: mergeFirstPage(d.items, [p]) });
      toast.show(t('community.feed.posted'), 'success');
    }
    if (p.filterFlags.includes('PHONE_MASKED')) toast.show(t('community.feed.phoneMasked'), 'warning');
    else if (p.filterFlags.includes('EMAIL_MASKED')) toast.show(t('community.feed.emailMasked'), 'warning');
  }

  function act(action: PostAction, p: Post) {
    if (action === 'report') setReport(p);
    else if (action === 'block') setBlock(p);
    else if (action === 'delete') setRemove(p);
    else setComposer({ edit: p });
  }

  const canPost = !!config && config.writeBlockedReason !== 'NO_PERMISSION';
  const canReact = !!config?.canWrite;
  const filters: Filter[] = groupId ? ['ALL', ...POST_CATEGORIES] : ['ALL', ...POST_CATEGORIES, 'MINE'];
  const filtered = filter !== 'ALL' || !!q;
  const postButton = (cls: string, testId: string) =>
    canPost ? (
      <Button className={cls} data-testid={testId} onClick={() => setComposer({})}>
        {t('community.feed.newPost')}
      </Button>
    ) : null;

  const blockId = block ? blockableUserId(block.author, block.authorUserId) : null;
  return (
    <div className="flex min-w-0 flex-col gap-4" data-testid="post-feed">
      <div className="flex flex-wrap items-center gap-2">
        <div
          className="-mx-1 flex min-w-0 flex-1 gap-1.5 overflow-x-auto px-1 py-0.5"
          role="group"
          aria-label={t('community.feed.filters')}
        >
          {filters.map(f => (
            <button
              key={f}
              type="button"
              aria-pressed={filter === f}
              onClick={() => {
                // pressing the selected chip again clears it (back to All)
                setFilter(filter === f ? 'ALL' : f);
                setFresh(null);
              }}
              className={cx(
                'inline-flex min-h-[34px] shrink-0 items-center rounded-full px-3 text-[13px] font-semibold',
                filter === f ? 'bg-navy text-[#FDF8EE]' : 'glass hover:bg-white/80',
              )}
            >
              {f === 'ALL'
                ? t('community.feed.all')
                : f === 'MINE'
                  ? t('community.feed.mine')
                  : t(`community.category.${f}` as MessageKey)}
            </button>
          ))}
        </div>
        <Button
          size="sm"
          variant="glass"
          aria-expanded={searchOpen}
          aria-label={t('community.feed.search')}
          onClick={() => setSearchOpen(o => !o)}
        >
          <span aria-hidden="true">&#128269;</span>
        </Button>
        {postButton('max-[1000px]:hidden', 'new-post-desktop')}
      </div>
      {searchOpen && (
        <form role="search" onSubmit={search} className="flex items-end gap-2" data-testid="feed-search">
          <div className="min-w-0 flex-1">
            <Input
              label={t('community.feed.searchLabel')}
              value={draft}
              maxLength={SEARCH_MAX}
              onChange={e => setDraft(e.target.value)}
              error={searchError ?? undefined}
            />
          </div>
          <Button type="submit" size="sm">
            {t('community.feed.searchGo')}
          </Button>
          {q && (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                setDraft('');
                setQ(null);
              }}
            >
              {t('community.feed.searchClear')}
            </Button>
          )}
        </form>
      )}
      {held && (
        <div
          role="status"
          data-testid="held-banner"
          className="flex items-start justify-between gap-3 rounded-xl bg-[#f6e6c9] px-4 py-3 text-[13.5px] text-[#6f4200]"
        >
          <span>{t('community.feed.heldBanner')}</span>
          <button type="button" className="font-semibold underline" onClick={() => setHeld(false)}>
            {t('community.feed.dismiss')}
          </button>
        </div>
      )}
      {fresh && (
        <div className="sticky top-3 z-30 flex justify-center">
          <Button size="sm" data-testid="new-posts-pill" onClick={showFresh}>
            {t('community.feed.newPosts')}
          </Button>
        </div>
      )}
      {error ? (
        <PageError error={error} onRetry={() => setTick(n => n + 1)} />
      ) : !data ? (
        <Skeleton lines={4} card />
      ) : data.items.length === 0 ? (
        <Empty
          title={
            filter === 'MINE'
              ? t('community.feed.mineEmpty')
              : filtered
                ? t('community.feed.noMatch')
                : t('community.feed.empty')
          }
          action={!filtered ? postButton('', 'new-post-empty') : undefined}
        />
      ) : (
        <ul className="flex flex-col gap-3" data-testid="community-list">
          {data.items.map(p => (
            <li key={p.id}>
              <PostCard post={p} canReact={canReact} onAction={act} onChange={replace} />
            </li>
          ))}
        </ul>
      )}
      {data?.nextCursor && (
        <Button variant="glass" className="self-center" loading={loadingMore} onClick={() => void loadMore()}>
          {t('community.feed.loadMore')}
        </Button>
      )}
      {canPost && (
        <button
          type="button"
          data-testid="new-post-fab"
          onClick={() => setComposer({})}
          className="fixed right-4 bottom-[calc(92px+env(safe-area-inset-bottom))] z-30 inline-flex min-h-[52px] items-center gap-1.5 rounded-full bg-navy px-5 text-[15px] font-bold text-[#FDF8EE] shadow-[0_8px_30px_rgba(20,35,44,0.3)] min-[1001px]:hidden"
        >
          <span aria-hidden="true">+</span>
          {t('community.feed.newPost')}
        </button>
      )}
      <PostComposer
        open={!!composer}
        post={composer?.edit}
        group={group}
        onClose={() => setComposer(null)}
        onSaved={p => saved(p, !!composer?.edit)}
      />
      {report && (
        <ReportSheet
          open
          onClose={() => setReport(null)}
          targetType="POST"
          targetId={report.id}
          onDone={() => drop(p => p.id === report.id)}
        />
      )}
      {block && blockId != null && (
        <BlockSheet
          open
          onClose={() => setBlock(null)}
          userId={blockId}
          name={block.author.displayName}
          onDone={() => drop(p => (p.author.userId ?? p.authorUserId) === blockId)}
        />
      )}
      <ConfirmDelete
        open={!!remove}
        onClose={() => setRemove(null)}
        title={t('community.feed.deleteTitle')}
        text={t('community.feed.deleteText')}
        onConfirm={async () => {
          if (!remove) return;
          await postsService.remove(remove.id);
          drop(p => p.id === remove.id);
          toast.show(t('community.feed.deleted'), 'success');
        }}
      />
    </div>
  );
}

/** Desktop right column (spec 11.1): pinned posts, the next event and the number of active listings. */
export function SocietySnapshot() {
  const { t } = useT();
  const { me } = useCommunityAccess();
  const showEvents = canSeeResidentArea(me, COMMUNITY_FEATURE.events);
  const showMarket = canSeeResidentArea(me, COMMUNITY_FEATURE.marketplace);
  const pinned = useLoad(
    () => postsService.list({ scope: 'FEED', limit: 5 }).then(d => d.items.filter(p => p.isPinned)),
    'pinned',
  );
  const event = useLoad(
    () =>
      showEvents
        ? eventsService
            .list({ view: 'UPCOMING', limit: 1, sortBy: 'startAt', sortDir: 'asc' })
            .then(d => d.items[0] ?? null)
        : Promise.resolve(null),
    showEvents,
  );
  const listings = useLoad(
    () => (showMarket ? listingsService.list({ limit: 1 }).then(d => d.total) : Promise.resolve(null)),
    showMarket,
  );
  return (
    <aside
      className="glass flex flex-col gap-4 p-5 max-[1000px]:hidden"
      aria-labelledby="snapshot-h"
      data-testid="society-snapshot"
    >
      <h2 id="snapshot-h" className="text-[16px] font-bold">
        {t('community.snapshot.title')}
      </h2>
      {showEvents && (
        <div>
          <h3 className="text-[12.5px] font-semibold text-muted uppercase">
            {t('community.snapshot.nextEvent')}
          </h3>
          {event.data ? (
            <Link
              href={residentHref(`/community/events/${event.data.id}`)}
              className="mt-1 block text-[14px] font-semibold hover:underline"
            >
              {event.data.title}
              <span className="block text-[12.5px] font-normal text-muted">
                {formatDateTime(event.data.startAt)}
              </span>
            </Link>
          ) : (
            !event.loading && <p className="mt-1 text-[13px] text-muted">{t('community.snapshot.noEvent')}</p>
          )}
        </div>
      )}
      {showMarket && typeof listings.data === 'number' && (
        <div>
          <h3 className="text-[12.5px] font-semibold text-muted uppercase">
            {t('community.snapshot.market')}
          </h3>
          <Link
            href={residentHref('/community/marketplace')}
            className="mt-1 block text-[14px] font-semibold hover:underline"
          >
            {t('community.snapshot.listings', { count: listings.data })}
          </Link>
        </div>
      )}
      <div>
        <h3 className="text-[12.5px] font-semibold text-muted uppercase">{t('community.snapshot.pinned')}</h3>
        {pinned.data && pinned.data.length > 0 ? (
          <ul className="mt-1 flex flex-col gap-1.5">
            {pinned.data.map(p => (
              <li key={p.id}>
                <Link
                  href={residentHref(`/community/feed/${p.id}`)}
                  className="line-clamp-2 text-[13.5px] hover:underline"
                >
                  {p.body || t('community.feed.photoPost')}
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          !pinned.loading && <p className="mt-1 text-[13px] text-muted">{t('community.snapshot.noPinned')}</p>
        )}
      </div>
    </aside>
  );
}

export function FeedScreen() {
  const { t } = useT();
  const mine = useSearchParams()?.get('mine') === '1';
  return (
    <ResidentCommunityFrame area="feed" lead={t('community.feed.lead')}>
      <div className="grid gap-6 min-[1001px]:grid-cols-[minmax(0,1fr)_300px] min-[1001px]:items-start">
        <PostFeed initialFilter={mine ? 'MINE' : 'ALL'} />
        <SocietySnapshot />
      </div>
      <p className="mt-6 text-center text-[13px] max-[1000px]:mb-20">
        <Link href={residentHref('/community/blocked')} className="font-semibold underline">
          {t('community.blocked.title')}
        </Link>
      </p>
    </ResidentCommunityFrame>
  );
}

function PostDetail({ initial, reload }: { initial: Post; reload: () => void }) {
  const { t } = useT();
  const router = useRouter();
  const toast = useToast();
  const { config } = useCommunityConfig();
  const [post, setPost] = useState(initial);
  const [report, setReport] = useState(false);
  const [block, setBlock] = useState(false);
  const [edit, setEdit] = useState(false);
  const [remove, setRemove] = useState(false);
  // a reload (photo URLs expired) brings a new copy: derived from props, no effect
  const [base, setBase] = useState(initial);
  if (base !== initial) {
    setBase(initial);
    setPost(initial);
  }

  // signed photo URLs are short-lived (BR-26-60): reload the post when they expire
  useEffect(() => {
    const ends = post.photos
      .map(p => (p.expiresAt ? Date.parse(p.expiresAt) : NaN))
      .filter(n => Number.isFinite(n));
    if (!ends.length) return;
    const wait = Math.min(...ends) - Date.now();
    if (wait <= 0 || wait > 2 ** 31 - 1) return;
    const id = window.setTimeout(reload, wait);
    return () => window.clearTimeout(id);
  }, [post.photos, reload]);

  const back = () => router.push(residentHref('/community/feed'));
  const act = (a: PostAction) => {
    if (a === 'report') setReport(true);
    else if (a === 'block') setBlock(true);
    else if (a === 'edit') setEdit(true);
    else setRemove(true);
  };

  const blockId = blockableUserId(post.author, post.authorUserId);
  return (
    <div className="flex flex-col gap-4">
      <PostCard post={post} detail canReact={!!config?.canWrite} onAction={act} onChange={setPost} />
      <CommentsSection
        post={post}
        onCountChange={d => setPost(p => ({ ...p, commentCount: Math.max(0, p.commentCount + d) }))}
      />
      <ReportSheet
        open={report}
        onClose={() => setReport(false)}
        targetType="POST"
        targetId={post.id}
        onDone={back}
      />
      {blockId != null ? (
        <BlockSheet
          open={block}
          onClose={() => setBlock(false)}
          userId={blockId}
          name={post.author.displayName}
          onDone={back}
        />
      ) : null}
      <PostComposer
        open={edit}
        post={post}
        onClose={() => setEdit(false)}
        onSaved={p => {
          setPost(p);
          if (p.filterFlags.includes('PHONE_MASKED')) toast.show(t('community.feed.phoneMasked'), 'warning');
        }}
      />
      <ConfirmDelete
        open={remove}
        onClose={() => setRemove(false)}
        title={t('community.feed.deleteTitle')}
        text={t('community.feed.deleteText')}
        onConfirm={async () => {
          await postsService.remove(post.id);
          toast.show(t('community.feed.deleted'), 'success');
          back();
        }}
      />
    </div>
  );
}

export function PostDetailScreen({ postId }: { postId: number }) {
  const { t } = useT();
  return (
    <ResidentCommunityFrame
      area="feed"
      title={t('community.feed.post')}
      segments={false}
      actions={
        <Link href={residentHref('/community/feed')} className="text-[14px] font-semibold underline">
          {t('community.feed.backToFeed')}
        </Link>
      }
    >
      <div className="mx-auto w-full max-w-[720px]" data-testid="post-detail">
        <ItemLoader
          load={() => postsService.get(postId)}
          loadKey={postId}
          notFound={
            <Empty
              title={t('community.feed.goneTitle')}
              text={t('community.feed.goneText')}
              action={
                <Link
                  href={residentHref('/community/feed?mine=1')}
                  className="text-[14px] font-semibold underline"
                  data-testid="see-my-posts"
                >
                  {t('community.feed.seeMyPosts')}
                </Link>
              }
            />
          }
        >
          {(post, reload) => <PostDetail initial={post} reload={reload} />}
        </ItemLoader>
      </div>
    </ResidentCommunityFrame>
  );
}
