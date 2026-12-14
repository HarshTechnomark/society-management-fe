/**
 * Module 26 notification deep links for both apps (BE README section 5: template `link` / `adminLink`). Pure: imported
 * by the resident deep link router (`src/lib/resident/deepLinks.ts`) and the admin bell (`components/notifications/format`).
 *
 * Resident paths: `/community/posts[/<id>]`, `/community/events/<id>`, `/community/listings/<id>`, `/community/groups/<id>`,
 * `/community/lost-found/<id>`, `/community/comments/<id>?postId=<postId>`, `/community/blocked`.
 * Admin paths: `/community/moderation[/reports|/pending|/sanctions|/users/<id>]`, `/community/posts/<id>`.
 */

const N = '(\\d{1,20})';

/** Resident screen of each content kind (inside the resident app, without `/resident`). */
const RESIDENT_AREA: Record<string, string> = {
  posts: '/community/feed',
  events: '/community/events',
  listings: '/community/marketplace',
  groups: '/community/groups',
  'lost-found': '/community/lost-found',
};
/** Admin section of each content kind (the item drawer reads `?open=<id>`). */
const ADMIN_AREA: Record<string, string> = {
  posts: '/admin/community/posts',
  events: '/admin/community/events',
  listings: '/admin/community/marketplace',
  groups: '/admin/community/groups',
  'lost-found': '/admin/community/lost-found',
};

const ITEM = new RegExp(`^/community/(posts|events|listings|groups|lost-found)(?:/${N})?/?$`);
const COMMENT = new RegExp(`^/community/comments/${N}/?$`);
const MODERATION = new RegExp(`^/community/moderation(?:/(reports|pending|sanctions|users/${N}))?/?$`);
const ID = /^[1-9]\d{0,19}$/;

/**
 * Resident target for a module 26 link, or `null` when the link is not one. `undefined` means a module 26 link the
 * resident app has no screen for (moderation pages): the caller treats it as unknown (the inbox item stays open).
 */
export function communityResidentPath(path: string, q: URLSearchParams): string | null | undefined {
  if (MODERATION.test(path)) return undefined;
  const c = COMMENT.exec(path);
  if (c) {
    const postId = q.get('postId');
    return ID.test(postId ?? '') ? `/community/feed/${postId}?comment=${c[1]}` : '/community/feed';
  }
  const m = ITEM.exec(path);
  if (!m) return null;
  const [, kind, id] = m;
  // `/community/posts` (warnings, bans: the feed banner explains); the other lists are routes of the map already
  if (!id) return kind === 'posts' ? RESIDENT_AREA.posts : null;
  return `${RESIDENT_AREA[kind]}/${id}`;
}

/** Admin target (`/admin/community/...`) for a module 26 link, or null when it is not one. */
export function communityAdminLink(deepLink: string): string | null {
  let u: URL;
  try {
    u = new URL(deepLink, 'http://x');
  } catch {
    return null;
  }
  const path = u.pathname.length > 1 ? u.pathname.replace(/\/+$/, '') : u.pathname;
  const mod = MODERATION.exec(path);
  if (mod) {
    const [, sub, userId] = mod;
    if (userId) return `/admin/community/restrictions?user=${userId}`;
    if (sub === 'sanctions') return '/admin/community/restrictions';
    if (sub === 'reports' || sub === 'pending') return `/admin/community/moderation?tab=${sub}`;
    return '/admin/community/moderation';
  }
  if (COMMENT.test(path)) return '/admin/community/moderation';
  const m = ITEM.exec(path);
  if (!m) return null;
  const [, kind, id] = m;
  return id ? `${ADMIN_AREA[kind]}?open=${id}` : ADMIN_AREA[kind];
}
