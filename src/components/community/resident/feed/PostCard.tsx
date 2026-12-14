'use client';
/**
 * Post card of the feed and the post detail (spec 11.1): author line, time, pin icon, category chip (Safety alert in red
 * with the SOS note), the author's own status (waiting for approval, hidden, removed: BR-26-14, 22, 24), body (6 lines
 * then "more", only `https://` links), photo strip, reaction bar and comment count, and the overflow menu (Report,
 * Block user, Edit within 24 h, Delete, comment alerts).
 */
import Link from 'next/link';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/Button';
import { cx } from '@/components/ui/cx';
import { Modal } from '@/components/ui/Modal';
import { useToast } from '@/components/ui/Toast';
import { useT, type MessageKey } from '@/lib/i18n';
import { residentHref } from '@/lib/resident/routes';
import { communityErrorText } from '@/services/community/errors';
import { postsService } from '@/services/community/feed.service';
import type { Post } from '@/types/community';
import { AuthorChip, CategoryChip, RelativeTime, StatusChip } from '../../shared/Chips';
import { PhotoGrid } from '../../shared/Photos';
import { ReactionBar } from '../../shared/Reactions';
import { blockableUserId, bodyParts, canEditPost, isLongBody } from './feedUtils';

/** Plain text with `https://` links; collapsed to 6 lines with "more" unless `full`. */
export function PostBody({ text, full = false }: { text: string; full?: boolean }) {
  const { t } = useT();
  const [open, setOpen] = useState(full);
  if (!text) return null;
  const long = !full && isLongBody(text);
  return (
    <div>
      <p
        className={cx('text-[15px] break-words whitespace-pre-line', long && !open && 'line-clamp-6')}
        data-testid="post-body"
      >
        {bodyParts(text).map((p, i) =>
          p.href ? (
            <a key={i} href={p.href} target="_blank" rel="noopener noreferrer nofollow" className="underline">
              {p.text}
            </a>
          ) : (
            <span key={i}>{p.text}</span>
          ),
        )}
      </p>
      {long && (
        <button
          type="button"
          className="mt-1 text-[13px] font-semibold underline"
          onClick={() => setOpen(o => !o)}
        >
          {open ? t('community.feed.less') : t('community.feed.more')}
        </button>
      )}
    </div>
  );
}

/** What the author sees about their own held, hidden or removed post. */
export function OwnStatusNote({ post }: { post: Post }) {
  const { t } = useT();
  if (!post.author.isMe || post.status === 'PUBLISHED') return null;
  const key =
    post.status === 'PENDING_REVIEW'
      ? post.statusReason === 'AUTHOR_EDIT'
        ? 'community.feed.own.editHeld'
        : 'community.feed.own.held'
      : post.status === 'HIDDEN'
        ? 'community.feed.own.hidden'
        : post.status === 'REMOVED'
          ? 'community.feed.own.removed'
          : null;
  if (!key) return null;
  return (
    <p
      role="status"
      data-testid="own-status"
      className="rounded-xl bg-[#f6e6c9] px-3 py-2 text-[13px] text-[#6f4200]"
    >
      {t(key as MessageKey)}
    </p>
  );
}

export interface MenuItem {
  key: string;
  label: string;
  danger?: boolean;
  onSelect: () => void;
}

/** "More" button with a small menu (keyboard: Esc closes). */
export function OverflowMenu({ items, label }: { items: MenuItem[]; label: string }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', esc);
    };
  }, [open]);
  if (items.length === 0) return null;
  return (
    <div ref={box} className="relative">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={label}
        onClick={() => setOpen(o => !o)}
        className="inline-flex h-9 w-9 items-center justify-center rounded-full text-[18px] font-bold hover:bg-[rgba(20,35,44,0.06)]"
      >
        <span aria-hidden="true">&#8943;</span>
      </button>
      {open && (
        <ul
          role="menu"
          className="glass absolute top-[calc(100%+4px)] right-0 z-20 min-w-[210px] p-1 shadow-[0_8px_30px_rgba(20,35,44,0.16)]"
        >
          {items.map(i => (
            <li key={i.key} role="none">
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpen(false);
                  i.onSelect();
                }}
                className={cx(
                  'flex min-h-[40px] w-full items-center rounded-lg px-3 text-left text-[14px] hover:bg-white/80',
                  i.danger && 'text-bad',
                )}
              >
                {i.label}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Confirm dialog for deleting own content. */
export function ConfirmDelete({
  open,
  onClose,
  title,
  text,
  onConfirm,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  text: string;
  onConfirm: () => Promise<void>;
}) {
  const { t } = useT();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('community.action.cancel')}
          </Button>
          <Button
            variant="danger"
            loading={busy}
            onClick={async () => {
              setBusy(true);
              setError(null);
              try {
                await onConfirm();
                onClose();
              } catch (e) {
                setError(communityErrorText(e));
              } finally {
                setBusy(false);
              }
            }}
          >
            {t('community.action.delete')}
          </Button>
        </>
      }
    >
      <p className="text-[14px]">{text}</p>
      {error && (
        <p role="alert" className="mt-2 text-[13px] font-medium text-bad">
          {error}
        </p>
      )}
    </Modal>
  );
}

export type PostAction = 'report' | 'block' | 'edit' | 'delete';

export function PostCard({
  post,
  detail = false,
  canReact = true,
  onAction,
  onChange,
  footer,
}: {
  post: Post;
  /** Detail view: full body, no link on the comment count. */
  detail?: boolean;
  /** False when the person cannot write (banned, no flat): reactions are read-only. */
  canReact?: boolean;
  onAction: (action: PostAction, post: Post) => void;
  /** A changed copy (reactions, comment alerts). */
  onChange?: (post: Post) => void;
  footer?: ReactNode;
}) {
  const { t } = useT();
  const toast = useToast();
  const href = residentHref(`/community/feed/${post.id}`);
  const mine = post.author.isMe;
  const published = post.status === 'PUBLISHED';

  async function toggleAlerts() {
    try {
      const next = await postsService.update(post.id, {
        version: post.version,
        notifyOnComments: !post.notifyOnComments,
      });
      onChange?.(next);
      toast.show(
        next.notifyOnComments ? t('community.feed.alertsOn') : t('community.feed.alertsOff'),
        'success',
      );
    } catch (e) {
      toast.show(communityErrorText(e), 'error');
    }
  }

  const items: MenuItem[] = [];
  if (mine) {
    if (canEditPost(post))
      items.push({ key: 'edit', label: t('community.feed.edit'), onSelect: () => onAction('edit', post) });
    if (post.notifyOnComments !== undefined && published)
      items.push({
        key: 'alerts',
        label: post.notifyOnComments ? t('community.feed.alertsTurnOff') : t('community.feed.alertsTurnOn'),
        onSelect: () => void toggleAlerts(),
      });
    items.push({
      key: 'delete',
      label: t('community.action.delete'),
      danger: true,
      onSelect: () => onAction('delete', post),
    });
  } else {
    items.push({
      key: 'report',
      label: t('community.feed.report'),
      onSelect: () => onAction('report', post),
    });
    // BE D18: `author.userId` for every viewer (null for "Former resident"); never on own posts
    if (blockableUserId(post.author, post.authorUserId) != null)
      items.push({
        key: 'block',
        label: t('community.feed.block'),
        danger: true,
        onSelect: () => onAction('block', post),
      });
  }

  return (
    <article
      className={cx(
        'glass flex flex-col gap-3 p-4 sm:p-5',
        post.category === 'SAFETY_ALERT' && 'ring-2 ring-[#f6dcda]',
      )}
      data-testid={`post-${post.id}`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 flex-col gap-0.5">
          <AuthorChip author={post.author} />
          <span className="flex flex-wrap items-center gap-x-2 pl-10 text-[12.5px] text-muted">
            <RelativeTime iso={post.publishedAt} />
            {post.editedAt && <span>{t('community.feed.edited')}</span>}
          </span>
        </div>
        <div className="flex items-center gap-1">
          {post.isPinned && (
            <span
              className="inline-flex items-center gap-1 text-[12px] font-semibold text-gold-ink"
              data-testid="pinned"
            >
              <span aria-hidden="true">&#128204;</span>
              {t('community.feed.pinned')}
            </span>
          )}
          <OverflowMenu items={items} label={t('community.feed.menu')} />
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <CategoryChip category={post.category} />
        {mine && !published && <StatusChip status={post.status} />}
      </div>
      <OwnStatusNote post={post} />
      {post.category === 'SAFETY_ALERT' && (
        <p className="text-[13px] font-semibold text-bad">{t('community.composer.sosNote')}</p>
      )}
      <PostBody text={post.body} full={detail} />
      <PhotoGrid
        photos={post.photos}
        alt={t('community.photos.alt')}
        strip={!detail && post.photos.length > 1}
      />
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[rgba(20,35,44,0.08)] pt-2">
        <ReactionBar
          count={post.reactionCount}
          mine={post.myReaction}
          disabled={!published || !canReact}
          react={r => postsService.react(post.id, r)}
          unreact={() => postsService.unreact(post.id)}
          onChange={r => onChange?.({ ...post, ...r })}
        />
        {detail ? (
          <span className="text-[13px] text-muted">
            {t('community.feed.comments', { count: post.commentCount })}
          </span>
        ) : (
          <Link
            href={href}
            className="inline-flex min-h-[36px] items-center text-[13px] font-semibold hover:underline"
          >
            {t('community.feed.comments', { count: post.commentCount })}
          </Link>
        )}
      </div>
      {footer}
    </article>
  );
}
