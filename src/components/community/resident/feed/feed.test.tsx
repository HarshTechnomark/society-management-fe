import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '@/components/ui/Toast';
import { ApiError, configureApiClient } from '@/lib/apiClient';
import { configureFileUploader } from '@/lib/fileUpload';
import { mapPost } from '@/services/community/mappers';
import { err, mockApi, ok, resetAll, router, search, type Reply } from '@/test/helpers';
import {
  COMMUNITY_STANDARD,
  RESIDENT_KEYS,
  configRaw,
  cursorOf,
  eventRaw,
  listingRaw,
  pageOf,
  postRaw,
  setPlan,
  signIn,
} from '@/test/communityFixtures';
import { FeedScreen, PostDetailScreen, PostFeed, mergeFirstPage } from './FeedScreens';
import { bodyParts, canEditPost, feedErrorText, searchTerm } from './feedUtils';

vi.mock('next/navigation', async () => (await import('@/test/helpers')).navigationMock());

const wrap = (ui: ReactNode) => render(<ToastProvider>{ui}</ToastProvider>);
const hourAgo = () => new Date(Date.now() - 3600_000).toISOString();

/** The query string of the n-th call to `path` (mockApi keys ignore it). */
function queries(api: ReturnType<typeof mockApi>, path: string): URLSearchParams[] {
  return api.fn.mock.calls
    .map(c => new URL(String(c[0])))
    .filter(u => u.pathname.replace(/^\/api\/v1/, '') === path)
    .map(u => u.searchParams);
}

function feedRoutes(over: Record<string, Reply | Reply[] | ((b: unknown) => Reply)> = {}) {
  return mockApi({
    'GET /community/config': ok(configRaw()),
    'GET /community/posts': ok(cursorOf([postRaw()])),
    'GET /community/events': ok(pageOf([eventRaw()])),
    'GET /community/listings': ok(pageOf([listingRaw()], { total: 38 })),
    ...over,
  });
}

beforeEach(() => {
  resetAll();
  signIn(RESIDENT_KEYS);
  setPlan(COMMUNITY_STANDARD);
});
afterEach(() => {
  vi.useRealTimers();
  configureFileUploader(null);
  Object.defineProperty(window, 'scrollY', { value: 0, configurable: true });
});

describe('feed helpers', () => {
  it('edit window, search length, https links and the rate-limit wait', () => {
    const own = mapPost(
      postRaw({ author: { displayName: 'Arjun M.', unitLabel: 'A-302', isMe: true, former: false } }),
    );
    const now = Date.parse('2026-12-14T10:00:00Z');
    expect(canEditPost({ ...own, publishedAt: '2026-12-14T09:00:00Z' }, now)).toBe(true);
    expect(canEditPost({ ...own, publishedAt: '2026-12-13T09:00:00Z' }, now)).toBe(false);
    expect(canEditPost({ ...own, status: 'PENDING_REVIEW', publishedAt: null }, now)).toBe(true);
    expect(canEditPost({ ...own, status: 'HIDDEN' }, now)).toBe(false);
    expect(canEditPost(mapPost(postRaw({ publishedAt: '2026-12-14T09:00:00Z' })), now)).toBe(false);
    expect(searchTerm(' a ')).toBeNull();
    expect(searchTerm(' plumber ')).toBe('plumber');
    expect(searchTerm('x'.repeat(61))).toBeNull();
    expect(bodyParts('See https://a.in/x. and http://b.in')).toEqual([
      { text: 'See ' },
      { text: 'https://a.in/x', href: 'https://a.in/x' },
      { text: '. and http://b.in' },
    ]);
    expect(
      feedErrorText(
        new ApiError(429, 'RATE_LIMITED', 'slow', [{ field: 'x', message: '', retryAfterSeconds: 130 }]),
      ),
    ).toBe('You are posting too often. Try again in 3 min.');
    expect(feedErrorText(new ApiError(422, 'COMMUNITY_CONTENT_BLOCKED', 'x'))).toMatch(/cannot be posted/);
    const a = mapPost(postRaw({ id: 1 }));
    const b = mapPost(postRaw({ id: 2 }));
    expect(mergeFirstPage([a, b], [{ ...b, reactionCount: 9 }]).map(p => [p.id, p.reactionCount])).toEqual([
      [2, 9],
      [1, 7],
    ]);
  });
});

describe('Feed (spec 11.1)', () => {
  it('lists posts pinned first with author, category, counts and the desktop snapshot', async () => {
    feedRoutes({
      'GET /community/posts': ok(
        cursorOf([
          postRaw({ id: 1, isPinned: true, category: 'SAFETY_ALERT', body: 'Water tank cleaning on Sunday' }),
          postRaw({ id: 2 }),
        ]),
      ),
    });
    wrap(<FeedScreen />);
    const pinned = await screen.findByTestId('post-1');
    expect(within(pinned).getByTestId('pinned')).toHaveTextContent('Pinned');
    expect(within(pinned).getByText('Safety alert')).toBeInTheDocument();
    expect(within(pinned).getByText('For emergencies use SOS or the guard desk.')).toBeInTheDocument();
    const second = screen.getByTestId('post-2');
    expect(within(second).getByTestId('author-chip')).toHaveTextContent('Priya S., B-1204');
    expect(within(second).getByTestId('reaction-count')).toHaveTextContent('7 reactions');
    expect(within(second).getByRole('link', { name: '3 comments' })).toHaveAttribute(
      'href',
      '/resident/community/feed/2',
    );
    const items = screen.getAllByRole('article');
    expect(items[0]).toBe(pinned);
    const snap = screen.getByTestId('society-snapshot');
    expect(await within(snap).findByText('Diwali Get-together')).toBeInTheDocument();
    expect(await within(snap).findByText('38 active listings')).toBeInTheDocument();
    expect(within(snap).getByText('Water tank cleaning on Sunday')).toBeInTheDocument();
    // phone floating button and desktop button both open the composer
    expect(screen.getByTestId('new-post-fab')).toBeInTheDocument();
    expect(screen.getByTestId('new-post-desktop')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Blocked neighbours' })).toHaveAttribute(
      'href',
      '/resident/community/blocked',
    );
  });

  it('filters by category and My posts, and searches 2-60 characters', async () => {
    const api = feedRoutes();
    wrap(<PostFeed />);
    await screen.findByTestId('post-5012');
    fireEvent.click(screen.getByRole('button', { name: 'Safety alert' }));
    await waitFor(() =>
      expect(queries(api, '/community/posts').at(-1)!.get('category')).toBe('SAFETY_ALERT'),
    );
    expect(screen.getByRole('button', { name: 'Safety alert' })).toHaveAttribute('aria-pressed', 'true');
    // pressing the selected chip again goes back to All
    fireEvent.click(screen.getByRole('button', { name: 'Safety alert' }));
    await waitFor(() => expect(queries(api, '/community/posts').at(-1)!.get('category')).toBeNull());
    expect(screen.getByRole('button', { name: 'All' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'My posts' }));
    await waitFor(() => expect(queries(api, '/community/posts').at(-1)!.get('scope')).toBe('MINE'));
    fireEvent.click(screen.getByRole('button', { name: 'All' }));
    fireEvent.click(screen.getByRole('button', { name: 'Search posts' }));
    const box = screen.getByLabelText('Words to find');
    const before = queries(api, '/community/posts').length;
    fireEvent.change(box, { target: { value: 'a' } });
    fireEvent.click(screen.getByRole('button', { name: 'Search' }));
    expect(await screen.findByText('Type 2 to 60 characters.')).toBeInTheDocument();
    expect(queries(api, '/community/posts').length).toBe(before); // too short: no call
    fireEvent.change(box, { target: { value: ' plumber ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Search' }));
    await waitFor(() => expect(queries(api, '/community/posts').at(-1)!.get('q')).toBe('plumber'));
    expect(queries(api, '/community/posts').at(-1)!.get('scope')).toBe('FEED');
  });

  it('empty, no match and error states', async () => {
    feedRoutes({
      'GET /community/posts': [ok(cursorOf([])), ok(cursorOf([])), err(402, 'FEATURE_NOT_IN_PLAN')],
    });
    wrap(<PostFeed />);
    expect(await screen.findByText('No posts yet. Start the conversation.')).toBeInTheDocument();
    expect(screen.getByTestId('new-post-empty')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Celebration' }));
    expect(await screen.findByText('No posts match.')).toBeInTheDocument();
    expect(screen.queryByTestId('new-post-empty')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'General' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/plan/i);
  });

  it('loads the next cursor page', async () => {
    const api = feedRoutes({
      'GET /community/posts': [ok(cursorOf([postRaw({ id: 1 })], 'c2')), ok(cursorOf([postRaw({ id: 2 })]))],
    });
    wrap(<PostFeed />);
    await screen.findByTestId('post-1');
    fireEvent.click(screen.getByRole('button', { name: 'Load more' }));
    expect(await screen.findByTestId('post-2')).toBeInTheDocument();
    expect(queries(api, '/community/posts').at(-1)!.get('cursor')).toBe('c2');
    expect(screen.queryByRole('button', { name: 'Load more' })).toBeNull();
  });

  it('shows own held, hidden and removed posts in My posts', async () => {
    const me = { displayName: 'Arjun M.', unitLabel: 'A-302', isMe: true, former: false };
    feedRoutes({
      'GET /community/posts': ok(
        cursorOf([
          postRaw({
            id: 1,
            author: me,
            status: 'PENDING_REVIEW',
            statusReason: 'APPROVAL_MODE',
            publishedAt: null,
          }),
          postRaw({ id: 2, author: me, status: 'HIDDEN', statusReason: 'REPORTS' }),
          postRaw({ id: 3, author: me, status: 'REMOVED' }),
        ]),
      ),
    });
    wrap(<PostFeed />);
    const held = await screen.findByTestId('post-1');
    expect(within(held).getByText('Waiting for approval')).toBeInTheDocument();
    expect(within(held).getByTestId('own-status')).toHaveTextContent('Only you can see it');
    expect(within(screen.getByTestId('post-2')).getByTestId('own-status')).toHaveTextContent(
      /committee reviews/,
    );
    expect(within(screen.getByTestId('post-3')).getByTestId('own-status')).toHaveTextContent(
      /removed this post/,
    );
    // reactions are off on anything not published
    expect(within(held).getByRole('button', { name: /Like/ })).toBeDisabled();
  });

  it('polls every 30 s: merges at the top, or shows "New posts" when scrolled down', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const api = feedRoutes({
      'GET /community/posts': [
        ok(cursorOf([postRaw({ id: 1 })])),
        ok(cursorOf([postRaw({ id: 1, reactionCount: 9 })])),
        ok(cursorOf([postRaw({ id: 2, body: 'Lost cat near gate' }), postRaw({ id: 1, reactionCount: 9 })])),
        ok(
          cursorOf([postRaw({ id: 3, body: 'Kids football at 5' }), postRaw({ id: 2 }), postRaw({ id: 1 })]),
        ),
      ],
    });
    wrap(<PostFeed />);
    await screen.findByTestId('post-1');
    await act(async () => vi.advanceTimersByTime(30_000));
    await waitFor(() =>
      expect(within(screen.getByTestId('post-1')).getByTestId('reaction-count')).toHaveTextContent(
        '9 reactions',
      ),
    );
    await act(async () => vi.advanceTimersByTime(30_000));
    expect(await screen.findByText('Lost cat near gate')).toBeInTheDocument();
    expect(screen.queryByTestId('new-posts-pill')).toBeNull();
    Object.defineProperty(window, 'scrollY', { value: 900, configurable: true });
    window.scrollTo = vi.fn();
    await act(async () => vi.advanceTimersByTime(30_000));
    const pill = await screen.findByTestId('new-posts-pill');
    expect(screen.queryByText('Kids football at 5')).toBeNull();
    fireEvent.click(pill);
    expect(screen.getByText('Kids football at 5')).toBeInTheDocument();
    expect(screen.getAllByRole('article')[0]).toHaveAttribute('data-testid', 'post-3');
    // the poll does not keep the session awake (quiet call)
    const heads = api.fn.mock.calls
      .filter(c => String(c[0]).includes('/community/posts'))
      .map(c => (c[1] as { headers: Record<string, string> }).headers['X-User-Activity']);
    expect(heads).toEqual([undefined, '0', '0', '0']);
  });
});

describe('Composer (spec 11.1, 8.4)', () => {
  it('publishes a post: category, counter, notes, then it shows at the top', async () => {
    const api = feedRoutes({
      'GET /community/posts': ok(cursorOf([postRaw({ id: 1 })])),
      'POST /community/posts': ok(
        postRaw({
          id: 77,
          body: 'Lift B is working again',
          category: 'GENERAL',
          filterFlags: [],
          held: false,
        }),
      ),
    });
    wrap(<PostFeed />);
    await screen.findByTestId('post-1');
    fireEvent.click(screen.getByTestId('new-post-fab'));
    const form = screen.getByTestId('post-composer');
    expect(
      within(form).getByText('Do not share phone numbers. They are hidden automatically.'),
    ).toBeInTheDocument();
    expect(within(form).queryByTestId('composer-sos')).toBeNull();
    fireEvent.change(within(form).getByLabelText('Category'), { target: { value: 'SAFETY_ALERT' } });
    expect(within(form).getByTestId('composer-sos')).toBeInTheDocument();
    fireEvent.change(within(form).getByLabelText('Category'), { target: { value: 'GENERAL' } });
    const submit = within(screen.getByRole('dialog')).getByRole('button', { name: 'Post' });
    expect(submit).toBeDisabled();
    fireEvent.change(within(form).getByLabelText('What would you like to share?'), {
      target: { value: '  Lift B is working again ' },
    });
    expect(within(form).getByText('26 / 2,000')).toBeInTheDocument();
    // one flat: no unit picker
    expect(within(form).queryByLabelText('Post as flat')).toBeNull();
    fireEvent.click(submit);
    expect(await screen.findByTestId('post-77')).toBeInTheDocument();
    expect(api.last('POST', '/community/posts')!.body).toEqual({
      body: 'Lift B is working again',
      category: 'GENERAL',
    });
    const sent = api.fn.mock.calls.find(c => (c[1] as RequestInit | undefined)?.method === 'POST')!;
    expect((sent[1] as { headers: Record<string, string> }).headers['Idempotency-Key']).toBeTruthy();
    expect(screen.getAllByRole('article')[0]).toHaveAttribute('data-testid', 'post-77');
    expect(screen.queryByTestId('post-composer')).toBeNull();
    expect(screen.getByText('Posted.')).toBeInTheDocument();
  });

  it('held for review: banner, not in the feed; phone masked: told', async () => {
    feedRoutes({
      'GET /community/config': ok(configRaw({ postApprovalMode: 'ALL' })),
      'POST /community/posts': ok(
        postRaw({
          id: 78,
          status: 'PENDING_REVIEW',
          publishedAt: null,
          held: true,
          filterFlags: ['PHONE_MASKED'],
        }),
      ),
    });
    wrap(<PostFeed />);
    await screen.findByTestId('post-5012');
    fireEvent.click(screen.getByTestId('new-post-desktop'));
    expect(
      screen.getByText('Posts are checked by the committee before neighbours see them.'),
    ).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('What would you like to share?'), {
      target: { value: 'Call 9820012345' },
    });
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Post' }));
    expect(await screen.findByTestId('held-banner')).toHaveTextContent('Your post is waiting for approval.');
    expect(screen.queryByTestId('post-78')).toBeNull();
    expect(screen.getByText('Phone numbers in your post were hidden.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(screen.queryByTestId('held-banner')).toBeNull();
  });

  it('word filter, duplicate and rate limit refusals stay in the form', async () => {
    feedRoutes({
      'POST /community/posts': [
        err(422, 'COMMUNITY_CONTENT_BLOCKED'),
        err(409, 'DUPLICATE'),
        err(429, 'RATE_LIMITED', [{ field: 'rate', message: 'slow', retryAfterSeconds: 600 }]),
        err(423, 'SOCIETY_SUSPENDED'),
      ],
    });
    wrap(<PostFeed />);
    await screen.findByTestId('post-5012');
    fireEvent.click(screen.getByTestId('new-post-fab'));
    fireEvent.change(screen.getByLabelText('What would you like to share?'), { target: { value: 'hello' } });
    const send = () =>
      fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Post' }));
    send();
    expect(await screen.findByText(/This text cannot be posted/)).toBeInTheDocument();
    send();
    expect(await screen.findByText('You just posted the same thing.')).toBeInTheDocument();
    send();
    expect(await screen.findByText('You are posting too often. Try again in 10 min.')).toBeInTheDocument();
    send();
    await waitFor(() =>
      expect(screen.getByTestId('post-composer').querySelector('[role=alert]')).not.toBeNull(),
    );
    expect(screen.getByTestId('post-composer')).toBeInTheDocument();
  });

  it('posting ban from the API: config reloads, the form is disabled with the end date', async () => {
    const api = feedRoutes({
      'GET /community/config': [
        ok(configRaw()),
        ok(
          configRaw({
            canWrite: false,
            writeBlockedReason: 'POSTING_RESTRICTED',
            banEndsAt: '2026-12-30T18:29:59.999Z',
          }),
        ),
      ],
      'POST /community/posts': err(403, 'COMMUNITY_POSTING_RESTRICTED', [
        { field: 'endsAt', message: 'until', endsAt: '2026-12-30T18:29:59.999Z' },
      ]),
    });
    wrap(<PostFeed />);
    await screen.findByTestId('post-5012');
    fireEvent.click(screen.getByTestId('new-post-fab'));
    fireEvent.change(screen.getByLabelText('What would you like to share?'), { target: { value: 'hello' } });
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Post' }));
    expect(await screen.findByText(/You cannot post until 30 Dec/)).toBeInTheDocument();
    await waitFor(() => expect(api.calls.filter(c => c.path === '/community/config')).toHaveLength(2));
    expect(await screen.findByText(/You can read but not post until 30 Dec/)).toBeInTheDocument();
    expect(screen.getByLabelText('What would you like to share?')).toBeDisabled();
    expect(within(screen.getByRole('dialog')).getByRole('button', { name: 'Post' })).toBeDisabled();
  });

  it('no flat and banned configs: frame banner, disabled reactions, NO_PERMISSION hides Post', async () => {
    feedRoutes({
      'GET /community/config': ok(
        configRaw({
          canWrite: false,
          writeBlockedReason: 'POSTING_RESTRICTED',
          banEndsAt: '2026-12-30T18:29:59.999Z',
        }),
      ),
    });
    const { unmount } = wrap(<FeedScreen />);
    expect(await screen.findByTestId('community-write-blocked')).toHaveTextContent(
      /You can read but not post until 30 Dec/,
    );
    const card = await screen.findByTestId('post-5012');
    expect(within(card).getByRole('button', { name: /Like/ })).toBeDisabled();
    unmount();
    resetAll();
    signIn(RESIDENT_KEYS);
    setPlan(COMMUNITY_STANDARD);
    feedRoutes({
      'GET /community/config': ok(configRaw({ canWrite: false, writeBlockedReason: 'NO_UNIT' })),
    });
    const second = wrap(<FeedScreen />);
    expect(await screen.findByTestId('community-write-blocked')).toHaveTextContent('posting needs a flat');
    fireEvent.click(screen.getByTestId('new-post-fab'));
    expect(screen.getByLabelText('What would you like to share?')).toBeDisabled();
    second.unmount();
    resetAll();
    signIn(['resident.home.view', 'resident.community.view']);
    setPlan(COMMUNITY_STANDARD);
    feedRoutes({
      'GET /community/config': ok(configRaw({ canWrite: false, writeBlockedReason: 'NO_PERMISSION' })),
    });
    wrap(<FeedScreen />);
    await screen.findByTestId('post-5012');
    expect(screen.queryByTestId('new-post-fab')).toBeNull();
  });

  it('two flats: unit picker sends unitId; photos upload and go as photoFileIds', async () => {
    configureFileUploader({ upload: vi.fn(async () => ({ fileId: 991 })) });
    const api = feedRoutes({
      'GET /community/config': ok(configRaw({ unitIds: [41, 42], defaultUnitId: 41 })),
      'POST /community/posts': ok(postRaw({ id: 80, filterFlags: [] })),
    });
    wrap(<PostFeed />);
    await screen.findByTestId('post-5012');
    fireEvent.click(screen.getByTestId('new-post-fab'));
    fireEvent.change(screen.getByLabelText('Post as flat'), { target: { value: '42' } });
    const input = screen.getByTestId('photo-uploader').querySelector('input[type=file]') as HTMLInputElement;
    const file = new File(['x'], 'tap.jpg', { type: 'image/jpeg' });
    await act(async () => {
      fireEvent.change(input, { target: { files: [file] } });
    });
    await waitFor(() => expect(screen.getByText('1 of 6 photos')).toBeInTheDocument());
    // photo only: the body may be empty
    const post = within(screen.getByRole('dialog')).getByRole('button', { name: 'Post' });
    await waitFor(() => expect(post).not.toBeDisabled());
    fireEvent.click(post);
    await screen.findByTestId('post-80');
    expect(api.last('POST', '/community/posts')!.body).toEqual({
      category: 'GENERAL',
      unitId: 42,
      photoFileIds: [991],
    });
  });

  it('group view: lists the group, posts into it, no My posts chip', async () => {
    const api = feedRoutes({
      'POST /community/posts': ok(postRaw({ id: 81, groupId: 18, filterFlags: [] })),
    });
    wrap(<PostFeed groupId={18} group={{ id: 18, name: 'Terrace Gardeners' }} />);
    await screen.findByTestId('post-5012');
    const q = queries(api, '/community/posts')[0];
    expect(q.get('scope')).toBe('GROUP');
    expect(q.get('groupId')).toBe('18');
    expect(screen.queryByRole('button', { name: 'My posts' })).toBeNull();
    fireEvent.click(screen.getByTestId('new-post-fab'));
    expect(screen.getByTestId('composer-group')).toHaveTextContent('Posting in Terrace Gardeners');
    fireEvent.change(screen.getByLabelText('What would you like to share?'), {
      target: { value: 'Seeds swap' },
    });
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Post' }));
    await screen.findByTestId('post-81');
    expect(api.last('POST', '/community/posts')!.body).toMatchObject({ groupId: 18 });
  });
});

describe('Reactions (spec 8.7)', () => {
  it('Like, pick another reaction, and remove the own reaction', async () => {
    const api = feedRoutes({
      'GET /community/posts': ok(cursorOf([postRaw({ myReaction: null, reactionCount: 7 })])),
      'PUT /community/posts/5012/reaction': [
        ok({ reactionCount: 8, myReaction: 'LIKE' }),
        ok({ reactionCount: 8, myReaction: 'LOVE' }),
      ],
      'DELETE /community/posts/5012/reaction': ok({ reactionCount: 7, myReaction: null }),
    });
    wrap(<PostFeed />);
    const card = await screen.findByTestId('post-5012');
    fireEvent.click(within(card).getByRole('button', { name: /Like/ }));
    await waitFor(() => expect(within(card).getByTestId('reaction-count')).toHaveTextContent('8 reactions'));
    expect(api.last('PUT', '/community/posts/5012/reaction')!.body).toEqual({ reaction: 'LIKE' });
    expect(within(card).getByRole('button', { name: /Like/ })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(within(card).getByRole('button', { name: 'More reactions' }));
    const picker = within(card).getByRole('group', { name: 'Pick a reaction' });
    expect(within(picker).getAllByRole('button')).toHaveLength(5);
    fireEvent.click(within(picker).getByRole('button', { name: 'Love' }));
    await waitFor(() => expect(within(card).getByRole('button', { name: /Love/ })).toBeInTheDocument());
    expect(api.last('PUT', '/community/posts/5012/reaction')!.body).toEqual({ reaction: 'LOVE' });
    fireEvent.click(within(card).getByRole('button', { name: /Love/ }));
    await waitFor(() => expect(within(card).getByTestId('reaction-count')).toHaveTextContent('7 reactions'));
    expect(api.last('DELETE', '/community/posts/5012/reaction')).toBeDefined();
  });

  it('a blocked author answers 403 and the count stays', async () => {
    feedRoutes({
      'GET /community/posts': ok(cursorOf([postRaw({ myReaction: null })])),
      'PUT /community/posts/5012/reaction': err(403, 'COMMUNITY_USER_BLOCKED'),
    });
    wrap(<PostFeed />);
    const card = await screen.findByTestId('post-5012');
    fireEvent.click(within(card).getByRole('button', { name: /Like/ }));
    expect(await screen.findByText(/limited who can reach them/)).toBeInTheDocument();
    expect(within(card).getByTestId('reaction-count')).toHaveTextContent('7 reactions');
  });
});

describe('Post menu: report, block, edit, delete, comment alerts', () => {
  it('report hides the post; block (author.userId, D18) hides their posts', async () => {
    const priya = { displayName: 'Priya S.', unitLabel: 'B-1204', isMe: false, former: false, userId: 412 };
    const former = {
      displayName: 'Former resident',
      unitLabel: null,
      isMe: false,
      former: true,
      userId: null,
    };
    const api = feedRoutes({
      'GET /community/posts': ok(
        cursorOf([
          postRaw({ id: 1, author: priya }),
          postRaw({ id: 2, author: priya }),
          postRaw({
            id: 3,
            authorUserId: 500,
            author: { displayName: 'Sai R.', unitLabel: 'A-101', isMe: false, former: false },
          }),
          postRaw({ id: 4 }),
          postRaw({ id: 5, author: former }),
        ]),
      ),
      'POST /community/reports': ok({
        id: 1,
        targetType: 'POST',
        targetId: 3,
        status: 'OPEN',
        targetHidden: false,
      }),
      'PUT /community/blocks/412': ok({ blocked: true }),
    });
    wrap(<PostFeed />);
    await screen.findByTestId('post-3');
    // no author id from the API: Report only
    fireEvent.click(within(screen.getByTestId('post-4')).getByRole('button', { name: 'Post options' }));
    expect(screen.getByRole('menuitem', { name: 'Report' })).toBeInTheDocument();
    expect(screen.queryByRole('menuitem', { name: 'Block user' })).toBeNull();
    fireEvent.keyDown(document, { key: 'Escape' });
    // "Former resident" (userId null): no Block
    fireEvent.click(within(screen.getByTestId('post-5')).getByRole('button', { name: 'Post options' }));
    expect(screen.queryByRole('menuitem', { name: 'Block user' })).toBeNull();
    fireEvent.keyDown(document, { key: 'Escape' });
    fireEvent.click(within(screen.getByTestId('post-3')).getByRole('button', { name: 'Post options' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Report' }));
    fireEvent.click(screen.getByLabelText('Spam'));
    fireEvent.click(screen.getByRole('button', { name: 'Send report' }));
    await waitFor(() => expect(screen.queryByTestId('post-3')).toBeNull());
    expect(api.last('POST', '/community/reports')!.body).toEqual({
      targetType: 'POST',
      targetId: 3,
      reasonCode: 'SPAM',
    });
    fireEvent.click(within(screen.getByTestId('post-1')).getByRole('button', { name: 'Post options' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Block user' }));
    expect(screen.getByText(/They are not told/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Block' }));
    await waitFor(() => expect(screen.queryByTestId('post-1')).toBeNull());
    expect(screen.queryByTestId('post-2')).toBeNull();
    expect(screen.getByTestId('post-4')).toBeInTheDocument();
  });

  it('own post: edit within 24 h, comment alerts, delete', async () => {
    const me = { displayName: 'Arjun M.', unitLabel: 'A-302', isMe: true, former: false, userId: 77 };
    const api = feedRoutes({
      'GET /community/posts': ok(
        cursorOf([
          postRaw({ id: 1, author: me, publishedAt: hourAgo(), notifyOnComments: true, version: 4 }),
          postRaw({ id: 2, author: me, publishedAt: '2026-01-01T00:00:00.000Z', notifyOnComments: true }),
        ]),
      ),
      'PATCH /community/posts/1': [
        ok(postRaw({ id: 1, author: me, publishedAt: hourAgo(), notifyOnComments: false, version: 5 })),
        ok(
          postRaw({
            id: 1,
            author: me,
            body: 'Plumber: Ramesh (fixed)',
            editedAt: hourAgo(),
            version: 6,
            filterFlags: [],
          }),
        ),
      ],
      'DELETE /community/posts/2': { status: 204 },
    });
    wrap(<PostFeed />);
    const old = await screen.findByTestId('post-2');
    fireEvent.click(within(old).getByRole('button', { name: 'Post options' }));
    expect(screen.queryByRole('menuitem', { name: 'Edit' })).toBeNull();
    expect(screen.queryByRole('menuitem', { name: 'Report' })).toBeNull();
    expect(screen.queryByRole('menuitem', { name: 'Block user' })).toBeNull();
    fireEvent.keyDown(document, { key: 'Escape' });
    const fresh = screen.getByTestId('post-1');
    fireEvent.click(within(fresh).getByRole('button', { name: 'Post options' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Turn off comment alerts' }));
    await screen.findByText('Comment alerts are off for this post.');
    expect(api.last('PATCH', '/community/posts/1')!.body).toEqual({ version: 4, notifyOnComments: false });
    fireEvent.click(within(screen.getByTestId('post-1')).getByRole('button', { name: 'Post options' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Edit' }));
    expect(screen.getByRole('heading', { name: 'Edit post' })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('What would you like to share?'), {
      target: { value: 'Plumber: Ramesh (fixed)' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(screen.queryByTestId('post-composer')).toBeNull());
    expect(await screen.findByText('Plumber: Ramesh (fixed)')).toBeInTheDocument();
    expect(api.last('PATCH', '/community/posts/1')!.body).toEqual({
      version: 5,
      body: 'Plumber: Ramesh (fixed)',
      category: 'RECOMMENDATION',
      photoFileIds: [881],
    });
    expect(within(screen.getByTestId('post-1')).getByText('Edited')).toBeInTheDocument();
    fireEvent.click(within(screen.getByTestId('post-2')).getByRole('button', { name: 'Post options' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Delete' }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(screen.queryByTestId('post-2')).toBeNull());
    expect(api.last('DELETE', '/community/posts/2')).toBeDefined();
  });

  it('a stale edit (409) and an edit past the window keep the form open with the message', async () => {
    const me = { displayName: 'Arjun M.', unitLabel: 'A-302', isMe: true, former: false };
    feedRoutes({
      'GET /community/posts': ok(cursorOf([postRaw({ id: 1, author: me, publishedAt: hourAgo() })])),
      'PATCH /community/posts/1': [err(409, 'STALE_VERSION'), err(409, 'INVALID_STATE')],
    });
    wrap(<PostFeed />);
    fireEvent.click(
      within(await screen.findByTestId('post-1')).getByRole('button', { name: 'Post options' }),
    );
    fireEvent.click(screen.getByRole('menuitem', { name: 'Edit' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(screen.getByTestId('post-composer').querySelector('[role=alert]')).not.toBeNull(),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText(/cannot be done in its current state/)).toBeInTheDocument();
  });
});

describe('Post detail with comments (spec 11.1, 8.6)', () => {
  type RawComment = Record<string, unknown> & { replies: Record<string, unknown>[] };
  const comments = (): { items: RawComment[]; nextCursor: string | null } =>
    cursorOf([
      {
        id: 9001,
        postId: 5012,
        parentCommentId: null,
        author: { displayName: 'Arjun M.', unitLabel: 'A-302', isMe: false, former: false },
        body: 'Thanks, saved his number.',
        status: 'PUBLISHED',
        filterFlags: [],
        replyCount: 4,
        reactionCount: 1,
        myReaction: null,
        createdAt: '2026-12-14T09:20:00.000Z',
        removed: false,
        replies: [
          {
            id: 9002,
            postId: 5012,
            parentCommentId: 9001,
            author: { displayName: 'Meera K.', unitLabel: 'C-701', isMe: true, former: false },
            body: 'Same here',
            status: 'PUBLISHED',
            filterFlags: [],
            replyCount: 0,
            reactionCount: 0,
            myReaction: null,
            createdAt: '2026-12-14T09:25:00.000Z',
            removed: false,
            replies: [],
          },
        ],
      },
      {
        id: 9003,
        postId: 5012,
        parentCommentId: null,
        author: null,
        body: '',
        status: 'REMOVED',
        filterFlags: [],
        replyCount: 1,
        reactionCount: 0,
        myReaction: null,
        createdAt: '2026-12-14T09:30:00.000Z',
        removed: true,
        replies: [],
      },
    ]) as { items: RawComment[]; nextCursor: string | null };

  it('shows the post, comments with one reply level, removed placeholder and the deep-linked comment', async () => {
    search.current = new URLSearchParams('comment=9002');
    Element.prototype.scrollIntoView = vi.fn();
    const api = feedRoutes({
      'GET /community/posts/5012': ok(postRaw({ body: 'Plumber https://example.in/ramesh ok' })),
      'GET /community/posts/5012/comments': [
        ok(comments()),
        ok(
          cursorOf(
            [1, 2, 3, 4].map(i => ({
              ...comments().items[0].replies[0],
              id: 9100 + i,
              body: `reply ${i}`,
              isMe: false,
              author: { displayName: 'Sai R.', unitLabel: 'A-101', isMe: false, former: false },
            })),
          ),
        ),
      ],
    });
    wrap(<PostDetailScreen postId={5012} />);
    const detail = await screen.findByTestId('post-detail');
    expect(await within(detail).findByRole('link', { name: 'https://example.in/ramesh' })).toHaveAttribute(
      'rel',
      'noopener noreferrer nofollow',
    );
    expect(await screen.findByText('Thanks, saved his number.')).toBeInTheDocument();
    expect(screen.getByText('This comment was removed.')).toBeInTheDocument();
    const reply = screen.getByTestId('comment-9002');
    expect(reply.className).toMatch(/ring-2/);
    expect(Element.prototype.scrollIntoView).toHaveBeenCalled();
    // Reply only on a parent (one level)
    expect(
      within(screen.getByTestId('comment-9001')).getByRole('button', { name: 'Reply' }),
    ).toBeInTheDocument();
    expect(within(reply).queryByRole('button', { name: 'Reply' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'View all 4 replies' }));
    expect(await screen.findByText('reply 4')).toBeInTheDocument();
    expect(queries(api, '/community/posts/5012/comments').at(-1)!.get('parentId')).toBe('9001');
  });

  it('adds a comment and a reply, counts go up; a held comment is flagged', async () => {
    const mine = { displayName: 'Arjun M.', unitLabel: 'A-302', isMe: true, former: false };
    const api = feedRoutes({
      'GET /community/posts/5012': ok(postRaw()),
      'GET /community/posts/5012/comments': ok(comments()),
      'POST /community/posts/5012/comments': [
        ok({
          ...comments().items[0],
          id: 9010,
          author: mine,
          body: 'Called him',
          replyCount: 0,
          replies: [],
        }),
        ok({
          ...comments().items[0].replies[0],
          id: 9011,
          author: mine,
          body: 'Shared',
          status: 'PENDING_REVIEW',
        }),
      ],
    });
    wrap(<PostDetailScreen postId={5012} />);
    await screen.findByText('Thanks, saved his number.');
    const form = screen.getByTestId('comment-form');
    fireEvent.change(within(form).getByLabelText('Add a comment'), { target: { value: ' Called him ' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Comment' }));
    expect(await screen.findByText('Called him')).toBeInTheDocument();
    expect(api.last('POST', '/community/posts/5012/comments')!.body).toEqual({ body: 'Called him' });
    expect(screen.getByText('4 comments')).toBeInTheDocument();
    fireEvent.click(within(screen.getByTestId('comment-9001')).getByRole('button', { name: 'Reply' }));
    const rf = screen.getByTestId('reply-form-9001');
    fireEvent.change(within(rf).getByLabelText('Your reply'), { target: { value: 'Shared' } });
    fireEvent.click(within(rf).getByRole('button', { name: 'Send reply' }));
    const held = await screen.findByTestId('comment-9011');
    expect(within(held).getByText('Waiting for approval')).toBeInTheDocument();
    expect(api.last('POST', '/community/posts/5012/comments')!.body).toEqual({
      body: 'Shared',
      parentCommentId: 9001,
    });
    expect(screen.getByText('Your comment is waiting for approval.')).toBeInTheDocument();
    expect(screen.getByText('4 comments')).toBeInTheDocument();
  });

  it('comment refusals: blocked by the author, reply depth, rate limit', async () => {
    feedRoutes({
      'GET /community/posts/5012': ok(postRaw()),
      'GET /community/posts/5012/comments': ok(cursorOf([])),
      'POST /community/posts/5012/comments': [
        err(403, 'COMMUNITY_USER_BLOCKED'),
        err(422, 'COMMUNITY_REPLY_DEPTH'),
        err(429, 'RATE_LIMITED', [{ field: 'rate', message: 'x', retryAfterSeconds: 30 }]),
      ],
    });
    wrap(<PostDetailScreen postId={5012} />);
    expect(await screen.findByText('No comments yet.')).toBeInTheDocument();
    const form = screen.getByTestId('comment-form');
    fireEvent.change(within(form).getByLabelText('Add a comment'), { target: { value: 'hi' } });
    const send = () => fireEvent.click(within(form).getByRole('button', { name: 'Comment' }));
    send();
    expect(await screen.findByText(/limited who can reach them/)).toBeInTheDocument();
    send();
    expect(await screen.findByText('You can reply to a comment, not to a reply.')).toBeInTheDocument();
    send();
    expect(await screen.findByText('You are posting too often. Try again in 1 min.')).toBeInTheDocument();
  });

  it('comments locked: banner and no form; own held post: note to the author', async () => {
    const me = { displayName: 'Arjun M.', unitLabel: 'A-302', isMe: true, former: false };
    feedRoutes({
      'GET /community/posts/5012': [ok(postRaw({ commentsLocked: true }))],
      'GET /community/posts/5013': ok(
        postRaw({
          id: 5013,
          author: me,
          status: 'PENDING_REVIEW',
          statusReason: 'AUTHOR_EDIT',
          publishedAt: null,
        }),
      ),
      'GET /community/posts/5012/comments': ok(comments()),
      'GET /community/posts/5013/comments': ok(cursorOf([])),
    });
    const { unmount } = wrap(<PostDetailScreen postId={5012} />);
    expect(await screen.findByTestId('comments-locked')).toHaveTextContent(
      'Comments are turned off for this post.',
    );
    await screen.findByText('Thanks, saved his number.');
    expect(screen.queryByTestId('comment-form')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Reply' })).toBeNull();
    unmount();
    wrap(<PostDetailScreen postId={5013} />);
    expect(await screen.findByTestId('own-status')).toHaveTextContent('Your edit is waiting for approval');
    await screen.findByText('No comments yet.');
    expect(screen.queryByTestId('comment-form')).toBeNull();
  });

  it('a post the author cannot open (not approved, removed) links to My posts', async () => {
    feedRoutes({ 'GET /community/posts/25': err(404, 'NOT_FOUND') });
    wrap(<PostDetailScreen postId={25} />);
    expect(await screen.findByText('This post is not available')).toBeInTheDocument();
    expect(screen.getByTestId('see-my-posts')).toHaveAttribute('href', '/resident/community/feed?mine=1');
  });

  it('?mine=1 opens the feed on My posts', async () => {
    search.current = new URLSearchParams('mine=1');
    const api = feedRoutes();
    wrap(<FeedScreen />);
    await waitFor(() => expect(queries(api, '/community/posts').at(0)!.get('scope')).toBe('MINE'));
    expect(screen.getByRole('button', { name: 'My posts' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('reports, blocks and deletes comments; deletes the post and returns to the feed', async () => {
    const me = { displayName: 'Arjun M.', unitLabel: 'A-302', isMe: true, former: false, userId: 77 };
    const withIds = () => {
      const c = comments();
      c.items[0].author = {
        displayName: 'Arjun M.',
        unitLabel: 'A-302',
        isMe: false,
        former: false,
        userId: 88,
      };
      c.items[0].replies[0].author = {
        displayName: 'Meera K.',
        unitLabel: 'C-701',
        isMe: true,
        former: false,
        userId: 77,
      };
      return c;
    };
    const api = feedRoutes({
      'GET /community/posts/5012': ok(postRaw({ author: me, publishedAt: hourAgo(), commentCount: 3 })),
      'GET /community/posts/5012/comments': ok(withIds()),
      'PUT /community/blocks/88': ok({ blocked: true }),
      'POST /community/reports': ok({
        id: 2,
        targetType: 'COMMENT',
        targetId: 9001,
        status: 'OPEN',
        targetHidden: false,
      }),
      'DELETE /community/comments/9002': { status: 204 },
      'DELETE /community/posts/5012': { status: 204 },
    });
    wrap(<PostDetailScreen postId={5012} />);
    await screen.findByText('Thanks, saved his number.');
    fireEvent.click(
      within(screen.getByTestId('comment-9001')).getByRole('button', { name: 'Comment options' }),
    );
    fireEvent.click(screen.getByRole('menuitem', { name: 'Report' }));
    fireEvent.click(screen.getByLabelText('Harassment'));
    fireEvent.click(screen.getByRole('button', { name: 'Send report' }));
    await waitFor(() =>
      expect(api.last('POST', '/community/reports')!.body).toEqual({
        targetType: 'COMMENT',
        targetId: 9001,
        reasonCode: 'HARASSMENT',
      }),
    );
    fireEvent.click(
      within(await screen.findByTestId('comment-9001')).getByRole('button', { name: 'Comment options' }),
    );
    fireEvent.click(screen.getByRole('menuitem', { name: 'Block user' }));
    fireEvent.click(screen.getByRole('button', { name: 'Block' }));
    await waitFor(() => expect(api.last('PUT', '/community/blocks/88')).toBeDefined());
    fireEvent.click(
      within(await screen.findByTestId('comment-9002')).getByRole('button', { name: 'Comment options' }),
    );
    // own comment: Delete, never Block
    expect(screen.queryByRole('menuitem', { name: 'Block user' })).toBeNull();
    fireEvent.click(screen.getByRole('menuitem', { name: 'Delete' }));
    expect(screen.getByText('Your comment will be removed for everyone.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(api.last('DELETE', '/community/comments/9002')).toBeDefined());
    await waitFor(() => expect(screen.getByText('2 comments')).toBeInTheDocument());
    const card = screen.getByTestId('post-5012');
    fireEvent.click(within(card).getByRole('button', { name: 'Post options' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Delete' }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/resident/community/feed'));
  });

  it('a post that is gone says so; 423 suspended on reaction is a toast', async () => {
    feedRoutes({ 'GET /community/posts/9': err(404, 'NOT_FOUND') });
    const { unmount } = wrap(<PostDetailScreen postId={9} />);
    expect(await screen.findByText('This post is not available')).toBeInTheDocument();
    unmount();
    const suspended = vi.fn();
    configureApiClient({ suspended });
    feedRoutes({
      'GET /community/posts/5012': ok(postRaw({ myReaction: null })),
      'GET /community/posts/5012/comments': ok(cursorOf([])),
      'PUT /community/posts/5012/reaction': err(423, 'SOCIETY_SUSPENDED'),
    });
    wrap(<PostDetailScreen postId={5012} />);
    const card = await screen.findByTestId('post-5012');
    fireEvent.click(within(card).getByRole('button', { name: /Like/ }));
    await waitFor(() => expect(within(card).getByRole('button', { name: /Like/ })).not.toBeDisabled());
    expect(within(card).getByTestId('reaction-count')).toHaveTextContent('7 reactions');
  });
});
