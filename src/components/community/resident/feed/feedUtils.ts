/**
 * Feed helpers (part a): the 24 h edit window (BR-26-15), the search length rule (8.3), community write errors with the
 * rate-limit wait (BR-26-19) and plain-text body splitting where only `https://` URLs become links (BR-26-11).
 */
import { ApiError } from '@/lib/apiClient';
import { t } from '@/lib/i18n';
import { communityErrorText } from '@/services/community/errors';
import type { Author, Post } from '@/types/community';

export const EDIT_WINDOW_MS = 24 * 60 * 60 * 1000;
export const SEARCH_MIN = 2;
export const SEARCH_MAX = 60;

/** Author may edit body, category and photos while held or for 24 h after `publishedAt` (BR-26-15). */
export function canEditPost(p: Post, now = Date.now()): boolean {
  if (!p.author.isMe) return false;
  if (p.status === 'PENDING_REVIEW') return true;
  if (p.status !== 'PUBLISHED' || !p.publishedAt) return false;
  return now - Date.parse(p.publishedAt) < EDIT_WINDOW_MS;
}

/**
 * The user id a viewer may block (BE D18 `author.userId`, moderators also get `authorUserId`); null on own content and
 * for "Former resident", which hides "Block user".
 */
export function blockableUserId(author: Author | null | undefined, fallback?: number | null): number | null {
  if (!author || author.isMe || author.former) return null;
  return author.userId ?? fallback ?? null;
}

/** Search text the API accepts (2-60 characters after trimming), else null. */
export function searchTerm(raw: string): string | null {
  const q = raw.trim();
  return q.length >= SEARCH_MIN && q.length <= SEARCH_MAX ? q : null;
}

/** Error text for feed writes: `429` says how long to wait (`Retry-After` / `errors[0].retryAfterSeconds`). */
export function feedErrorText(e: unknown): string {
  if (e instanceof ApiError && e.code === 'RATE_LIMITED') {
    const raw = e.retryAfterSeconds ?? Number(e.errors?.[0]?.retryAfterSeconds);
    if (Number.isFinite(raw) && raw > 0)
      return t('community.feed.rateLimited', { minutes: Math.max(1, Math.ceil(raw / 60)) });
  }
  return communityErrorText(e);
}

export type BodyPart = { text: string; href?: string };

/** Splits plain text into text and `https://` link parts (no HTML is ever rendered). */
export function bodyParts(text: string): BodyPart[] {
  const out: BodyPart[] = [];
  const re = /https:\/\/[^\s<>"']+/g;
  let last = 0;
  for (const m of text.matchAll(re)) {
    const url = m[0].replace(/[.,;:!?)\]]+$/, '');
    const at = m.index ?? 0;
    if (at > last) out.push({ text: text.slice(last, at) });
    out.push({ text: url, href: url });
    last = at + url.length;
  }
  if (last < text.length) out.push({ text: text.slice(last) });
  return out;
}

/** Long bodies collapse to 6 lines with "more" (spec 11.1). */
export const isLongBody = (text: string) => text.length > 320 || text.split('\n').length > 6;
