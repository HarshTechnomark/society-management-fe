'use client';
/**
 * Small display pieces every module 26 screen uses: the author line (BR-26-58, 59: "Priya S., B-1204", the flat
 * label alone, or "Former resident"), status and category chips, and a relative time that refreshes each minute.
 */
import { useEffect, useState } from 'react';
import { Chip } from '@/components/ui/Chip';
import { cx } from '@/components/ui/cx';
import { useT, type MessageKey } from '@/lib/i18n';
import type { Author, PostCategory } from '@/types/community';
import { CATEGORY_TONE, formatDateTime, relativeTime, statusTone } from '../format';

/** The API sends this English name for a directory opt-out (BE README D9); shown in the UI language. */
export const OPTED_OUT_NAME = 'A resident';

/**
 * "Priya S., B-1204". The API applies the privacy rules (BR-26-58, 59, D9); this only joins what it sent. A directory
 * opt-out is "A resident" (+ flat label), `former` is "Former resident" with no flat label, except for the caller's own
 * content (the caller always sees their own name). `isMe` adds "(you)".
 */
export function authorLine(
  a: Author | null,
  labels: { you: string; former: string; optedOut: string },
): string {
  if (!a) return '';
  const former = a.former && !a.isMe;
  const name = former ? labels.former : a.displayName === OPTED_OUT_NAME ? labels.optedOut : a.displayName;
  const text = [name, a.unitLabel && !former ? a.unitLabel : null].filter(Boolean).join(', ');
  return a.isMe ? `${text} ${labels.you}` : text;
}

export function AuthorChip({ author, className }: { author: Author | null; className?: string }) {
  const { t } = useT();
  if (!author) return null;
  const hidden = (author.former && !author.isMe) || author.displayName === OPTED_OUT_NAME;
  const initial = (hidden ? '?' : author.displayName || '?').trim().charAt(0);
  return (
    <span className={cx('inline-flex min-w-0 items-center gap-2', className)} data-testid="author-chip">
      <span
        aria-hidden="true"
        className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-navy text-[13px] font-bold text-[#FDF8EE]"
      >
        {initial.toUpperCase()}
      </span>
      <span className="truncate text-[14px] font-semibold">
        {authorLine(author, {
          you: t('community.author.you'),
          former: t('community.author.former'),
          optedOut: t('community.author.optedOut'),
        })}
      </span>
    </span>
  );
}

/** Status chip with the translated label (`community.status.<STATUS>`), falling back to the raw code. */
export function StatusChip({ status, className }: { status: string; className?: string }) {
  const { t } = useT();
  const key = `community.status.${status}` as MessageKey;
  const label = t(key);
  return (
    <Chip tone={statusTone(status)} className={className}>
      {label === key ? status : label}
    </Chip>
  );
}

export function CategoryChip({ category }: { category: PostCategory }) {
  const { t } = useT();
  return <Chip tone={CATEGORY_TONE[category]}>{t(`community.category.${category}` as MessageKey)}</Chip>;
}

/** "5 min ago" with the full date and time as the title; re-renders every minute. */
export function RelativeTime({ iso, className }: { iso: string | null | undefined; className?: string }) {
  useT();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(id);
  }, []);
  if (!iso) return null;
  return (
    <time dateTime={iso} title={formatDateTime(iso)} className={cx('text-[12.5px] text-muted', className)}>
      {relativeTime(iso, now)}
    </time>
  );
}
