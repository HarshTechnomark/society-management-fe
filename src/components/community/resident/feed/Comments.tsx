'use client';
/**
 * Comments of a post (spec 8.6, 11.1): parents oldest first with up to 3 replies inline, "View all replies"
 * (`?parentId=`), one reply level ("Reply" only on parents, BR / `COMMUNITY_REPLY_DEPTH`), reactions, Report and
 * Delete (own), removed parents as a placeholder, the author's own held comment, the comments-locked banner and a
 * deep-linked comment (`?comment=<id>`) highlighted.
 */
import { useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Empty, PageError, Skeleton } from '@/components/resident/states/States';
import { Button } from '@/components/ui/Button';
import { cx } from '@/components/ui/cx';
import { Textarea } from '@/components/ui/Textarea';
import { useToast } from '@/components/ui/Toast';
import { useT } from '@/lib/i18n';
import { commentsService } from '@/services/community/feed.service';
import { isWriteBlocked } from '@/services/community/errors';
import type { Comment, CursorPage, Post } from '@/types/community';
import { useCommunityConfig } from '../../hooks';
import { AuthorChip, RelativeTime, StatusChip } from '../../shared/Chips';
import { ReactionBar } from '../../shared/Reactions';
import { BlockSheet, ReportSheet } from '../../shared/SafetySheets';
import { blockableUserId, feedErrorText } from './feedUtils';
import { ConfirmDelete, OverflowMenu, PostBody, type MenuItem } from './PostCard';

function CommentForm({
  postId,
  parentId,
  autoFocus,
  onCancel,
  onSaved,
}: {
  postId: number;
  parentId?: number;
  autoFocus?: boolean;
  onCancel?: () => void;
  onSaved: (c: Comment) => void;
}) {
  const { t } = useT();
  const { config, reload } = useCommunityConfig();
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const max = config?.limits.commentBodyMax ?? 1000;
  const text = body.trim();

  async function send() {
    if (!text) return;
    setBusy(true);
    setError(null);
    try {
      const c = await commentsService.create(postId, {
        body: text,
        ...(parentId ? { parentCommentId: parentId } : {}),
      });
      setBody('');
      onSaved(c);
    } catch (e) {
      if (isWriteBlocked(e)) void reload();
      setError(feedErrorText(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      className="flex flex-col gap-2"
      data-testid={parentId ? `reply-form-${parentId}` : 'comment-form'}
      onSubmit={e => {
        e.preventDefault();
        void send();
      }}
    >
      <Textarea
        label={parentId ? t('community.comments.reply') : t('community.comments.add')}
        rows={parentId ? 2 : 3}
        value={body}
        maxLength={max}
        autoFocus={autoFocus}
        onChange={e => setBody(e.target.value)}
        hint={t('community.composer.counter', { n: body.length, max })}
      />
      {error && (
        <p role="alert" className="text-[13px] font-medium text-bad">
          {error}
        </p>
      )}
      <div className="flex justify-end gap-2">
        {onCancel && (
          <Button size="sm" variant="ghost" onClick={onCancel}>
            {t('community.action.cancel')}
          </Button>
        )}
        <Button size="sm" type="submit" loading={busy} disabled={!text}>
          {parentId ? t('community.comments.sendReply') : t('community.comments.send')}
        </Button>
      </div>
    </form>
  );
}

function CommentRow({
  c,
  canWrite,
  canReply,
  highlight,
  onReply,
  onReport,
  onBlock,
  onDelete,
}: {
  c: Comment;
  canWrite: boolean;
  canReply: boolean;
  highlight: boolean;
  onReply?: () => void;
  onReport: () => void;
  onBlock: () => void;
  onDelete: () => void;
}) {
  const { t } = useT();
  if (c.removed)
    return (
      <p className="py-2 text-[13.5px] text-muted italic" data-testid={`comment-${c.id}`}>
        {t('community.comments.removed')}
      </p>
    );
  const mine = !!c.author?.isMe;
  const items: MenuItem[] = mine
    ? [{ key: 'delete', label: t('community.action.delete'), danger: true, onSelect: onDelete }]
    : [{ key: 'report', label: t('community.feed.report'), onSelect: onReport }];
  if (blockableUserId(c.author) != null)
    items.push({ key: 'block', label: t('community.feed.block'), danger: true, onSelect: onBlock });
  return (
    <div
      id={`comment-${c.id}`}
      data-testid={`comment-${c.id}`}
      className={cx(
        'flex flex-col gap-1.5 rounded-xl p-2',
        highlight && 'bg-[rgba(201,169,97,0.18)] ring-2 ring-[rgba(201,169,97,0.5)]',
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <AuthorChip author={c.author} />
          <RelativeTime iso={c.createdAt} />
          {mine && c.status !== 'PUBLISHED' && <StatusChip status={c.status} />}
        </div>
        <OverflowMenu items={items} label={t('community.comments.menu')} />
      </div>
      <div className="pl-10">
        <PostBody text={c.body} />
        <div className="mt-1 flex flex-wrap items-center gap-2">
          <ReactionBar
            compact
            count={c.reactionCount}
            mine={c.myReaction}
            disabled={!canWrite || c.status !== 'PUBLISHED'}
            react={r => commentsService.react(c.id, r)}
            unreact={() => commentsService.unreact(c.id)}
          />
          {canReply && onReply && c.status === 'PUBLISHED' && (
            <button
              type="button"
              onClick={onReply}
              className="inline-flex min-h-[36px] items-center px-2 text-[13px] font-semibold hover:underline"
            >
              {t('community.comments.replyAction')}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export function CommentsSection({
  post,
  onCountChange,
}: {
  post: Post;
  onCountChange?: (delta: number) => void;
}) {
  const { t } = useT();
  const toast = useToast();
  const params = useSearchParams();
  const focusId = Number(params?.get('comment')) || null;
  const { config } = useCommunityConfig();
  const [data, setData] = useState<CursorPage<Comment> | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [tick, setTick] = useState(0);
  const [more, setMore] = useState(false);
  const [replyTo, setReplyTo] = useState<number | null>(null);
  const [report, setReport] = useState<Comment | null>(null);
  const [block, setBlock] = useState<{ userId: number; name: string } | null>(null);
  const [remove, setRemove] = useState<Comment | null>(null);

  useEffect(() => {
    let live = true;
    commentsService.list(post.id).then(
      d => live && setData(d),
      e => live && setError(e),
    );
    return () => {
      live = false;
    };
  }, [post.id, tick]);

  useEffect(() => {
    if (!data || !focusId) return;
    document.getElementById(`comment-${focusId}`)?.scrollIntoView?.({ block: 'center' });
  }, [data, focusId]);

  const published = post.status === 'PUBLISHED';
  const canWrite = !!config?.canWrite;
  const canComment = published && !post.commentsLocked && canWrite;

  async function loadMore() {
    if (!data?.nextCursor) return;
    setMore(true);
    try {
      const next = await commentsService.list(post.id, { cursor: data.nextCursor });
      setData({ items: [...data.items, ...next.items], nextCursor: next.nextCursor });
    } catch (e) {
      toast.show(feedErrorText(e), 'error');
    } finally {
      setMore(false);
    }
  }

  async function allReplies(parent: Comment) {
    try {
      const r = await commentsService.list(post.id, { parentId: parent.id, limit: 50 });
      setData(
        d => d && { ...d, items: d.items.map(c => (c.id === parent.id ? { ...c, replies: r.items } : c)) },
      );
    } catch (e) {
      toast.show(feedErrorText(e), 'error');
    }
  }

  function added(c: Comment) {
    setData(d => {
      if (!d) return d;
      if (!c.parentCommentId) return { ...d, items: [...d.items, { ...c, replies: [] }] };
      return {
        ...d,
        items: d.items.map(p =>
          p.id === c.parentCommentId ? { ...p, replyCount: p.replyCount + 1, replies: [...p.replies, c] } : p,
        ),
      };
    });
    setReplyTo(null);
    if (c.status === 'PUBLISHED') onCountChange?.(1);
    else toast.show(t('community.comments.held'), 'warning');
  }

  const row = (c: Comment, parent: boolean) => (
    <CommentRow
      c={c}
      canWrite={canWrite && published}
      canReply={parent && canComment}
      highlight={focusId === c.id}
      onReply={() => setReplyTo(c.id)}
      onReport={() => setReport(c)}
      onBlock={() => {
        const userId = blockableUserId(c.author);
        if (userId != null && c.author) setBlock({ userId, name: c.author.displayName });
      }}
      onDelete={() => setRemove(c)}
    />
  );

  return (
    <section
      className="glass flex flex-col gap-3 p-4 sm:p-5"
      aria-labelledby="comments-h"
      data-testid="comments"
    >
      <h2 id="comments-h" className="text-[17px] font-bold">
        {t('community.comments.title')}
      </h2>
      {post.commentsLocked && (
        <p
          role="status"
          data-testid="comments-locked"
          className="rounded-xl bg-[rgba(20,35,44,0.06)] px-3 py-2 text-[13.5px]"
        >
          {t('community.comments.locked')}
        </p>
      )}
      {error ? (
        <PageError
          error={error}
          onRetry={() => {
            setError(null);
            setTick(n => n + 1);
          }}
        />
      ) : !data ? (
        <Skeleton lines={3} />
      ) : data.items.length === 0 ? (
        <Empty title={t('community.comments.empty')} />
      ) : (
        <ul className="flex flex-col gap-2" data-testid="comment-list">
          {data.items.map(c => (
            <li key={c.id} className="flex flex-col gap-1">
              {row(c, true)}
              {(c.replies.length > 0 || replyTo === c.id) && (
                <ul className="ml-6 flex flex-col gap-1 border-l-2 border-[rgba(20,35,44,0.08)] pl-3">
                  {c.replies.map(r => (
                    <li key={r.id}>{row(r, false)}</li>
                  ))}
                  {replyTo === c.id && (
                    <li>
                      <CommentForm
                        postId={post.id}
                        parentId={c.id}
                        autoFocus
                        onCancel={() => setReplyTo(null)}
                        onSaved={added}
                      />
                    </li>
                  )}
                </ul>
              )}
              {c.replyCount > c.replies.length && (
                <button
                  type="button"
                  className="ml-9 self-start text-[13px] font-semibold underline"
                  onClick={() => void allReplies(c)}
                >
                  {t('community.comments.allReplies', { count: c.replyCount })}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {data?.nextCursor && (
        <Button
          size="sm"
          variant="glass"
          loading={more}
          onClick={() => void loadMore()}
          className="self-center"
        >
          {t('community.comments.more')}
        </Button>
      )}
      {canComment && <CommentForm postId={post.id} onSaved={added} />}
      {published && !post.commentsLocked && !canWrite && config && (
        <p className="text-[13px] text-muted">{t('community.comments.readOnly')}</p>
      )}
      {report && (
        <ReportSheet
          open
          onClose={() => setReport(null)}
          targetType="COMMENT"
          targetId={report.id}
          onDone={() => setTick(n => n + 1)}
        />
      )}
      {block && (
        <BlockSheet
          open
          onClose={() => setBlock(null)}
          userId={block.userId}
          name={block.name}
          onDone={() => setTick(n => n + 1)}
        />
      )}
      <ConfirmDelete
        open={!!remove}
        onClose={() => setRemove(null)}
        title={t('community.comments.deleteTitle')}
        text={t('community.comments.deleteText')}
        onConfirm={async () => {
          if (!remove) return;
          await commentsService.remove(remove.id);
          if (remove.status === 'PUBLISHED') onCountChange?.(-1);
          setTick(n => n + 1);
        }}
      />
    </section>
  );
}
