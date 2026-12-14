import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '@/components/ui/Toast';
import { err, mockApi, ok, resetAll, search } from '@/test/helpers';
import {
  COMMUNITY_STANDARD,
  MODERATOR_KEYS,
  commentRaw,
  cursorOf,
  groupRaw,
  listingRaw,
  lostFoundRaw,
  memberRaw,
  pageOf,
  postRaw,
  setPlan,
  signIn,
  summaryRaw,
} from '@/test/communityFixtures';
import type { LostFoundItem } from '@/types/community';
import {
  canMarkReturned,
  GroupsAdminScreen,
  LostFoundAdminScreen,
  MarketplaceAdminScreen,
} from './ContentAdminScreens';
import { PostsAdminScreen } from './PostsAdminScreen';

vi.mock('next/navigation', async () => (await import('@/test/helpers')).navigationMock());

const wrap = (ui: ReactNode) => render(<ToastProvider>{ui}</ToastProvider>);
const VIEW_ONLY = ['community.posts.view'];

beforeEach(() => {
  resetAll();
  setPlan(COMMUNITY_STANDARD);
});

const summary = { 'GET /community/admin/summary': ok(summaryRaw()) };

describe('Posts (spec 11.9)', () => {
  const routes = (over: Record<string, ReturnType<typeof ok>> = {}) => ({
    ...summary,
    'GET /community/posts': ok(
      cursorOf(
        [postRaw({ openReportCount: 2 }), postRaw({ id: 5014, status: 'HIDDEN', isPinned: true })],
        'c2',
      ),
    ),
    'GET /community/groups': ok(pageOf([groupRaw()])),
    ...over,
  });

  it('shows the table columns and filters by status, category and group', async () => {
    signIn(MODERATOR_KEYS, 'ADMIN');
    const api = mockApi(routes());
    wrap(<PostsAdminScreen />);
    const row = await screen.findByTestId('post-row-5012');
    expect(row).toHaveTextContent('Priya S.');
    expect(row).toHaveTextContent('B-1204');
    expect(row).toHaveTextContent('Recommendation');
    expect(row).toHaveTextContent('Published');
    fireEvent.change(screen.getByLabelText('Status'), { target: { value: 'HIDDEN' } });
    fireEvent.change(screen.getByLabelText('Category'), { target: { value: 'SAFETY_ALERT' } });
    await screen.findByRole('option', { name: 'Terrace Gardeners' });
    fireEvent.change(screen.getByLabelText('Group'), { target: { value: '18' } });
    await waitFor(() =>
      expect(api.calls.filter(c => c.path === '/community/posts').length).toBeGreaterThanOrEqual(4),
    );
    const urls = vi
      .mocked(fetch)
      .mock.calls.map(c => String(c[0]))
      .filter(u => u.includes('/community/posts'));
    expect(urls.at(-1)).toContain('status=HIDDEN');
    expect(urls.at(-1)).toContain('category=SAFETY_ALERT');
    expect(urls.at(-1)).toContain('scope=GROUP');
    expect(urls.at(-1)).toContain('groupId=18');
  });

  it('row actions: Pin, Lock comments, Hide, Remove on a live post; Restore on a hidden one', async () => {
    signIn(MODERATOR_KEYS, 'ADMIN');
    const api = mockApi(
      routes({
        'POST /community/moderation/posts/5012/pin': ok({
          targetType: 'posts',
          id: 5012,
          status: 'PUBLISHED',
          version: 2,
        }),
      }),
    );
    wrap(<PostsAdminScreen />);
    const live = await screen.findByTestId('post-row-5012');
    for (const b of ['Pin', 'Lock comments', 'Hide', 'Remove'])
      expect(within(live).getByRole('button', { name: b })).toBeInTheDocument();
    const hidden = screen.getByTestId('post-row-5014');
    expect(within(hidden).getByRole('button', { name: 'Restore' })).toBeInTheDocument();
    expect(within(hidden).queryByRole('button', { name: 'Hide' })).toBeNull();
    fireEvent.click(within(live).getByRole('button', { name: 'Pin' }));
    await waitFor(() =>
      expect(api.calls.some(c => c.path === '/community/moderation/posts/5012/pin')).toBe(true),
    );
  });

  it('view-only sees no row actions', async () => {
    signIn(VIEW_ONLY, 'ADMIN');
    mockApi(routes());
    wrap(<PostsAdminScreen />);
    const live = await screen.findByTestId('post-row-5012');
    expect(
      within(live)
        .queryAllByRole('button')
        .map(b => b.textContent),
    ).toEqual([expect.stringContaining('Good plumber')]);
  });

  it('own post: no row actions, a short reason instead', async () => {
    signIn(MODERATOR_KEYS, 'ADMIN');
    mockApi(
      routes({
        'GET /community/posts': ok(
          cursorOf(
            [
              postRaw({
                author: { displayName: 'Me', unitLabel: 'A-1', isMe: true, former: false },
              }),
            ],
            null,
          ),
        ),
      }),
    );
    wrap(<PostsAdminScreen />);
    const row = await screen.findByTestId('post-row-5012');
    expect(within(row).getByTestId('own-content')).toBeInTheDocument();
    expect(within(row).queryByRole('button', { name: 'Hide' })).toBeNull();
  });

  it('loads more with the cursor', async () => {
    signIn(MODERATOR_KEYS, 'ADMIN');
    mockApi(
      routes({
        'GET /community/posts': [
          ok(cursorOf([postRaw()], 'c2')),
          ok(cursorOf([postRaw({ id: 5020 })], null)),
        ] as never,
      }),
    );
    wrap(<PostsAdminScreen />);
    fireEvent.click(await screen.findByRole('button', { name: 'Load more' }));
    expect(await screen.findByTestId('post-row-5020')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Load more' })).toBeNull();
  });

  it('opens the detail drawer from ?open=<id> with comments and comment actions', async () => {
    signIn(MODERATOR_KEYS, 'ADMIN');
    search.current = new URLSearchParams('open=5012');
    const api = mockApi(
      routes({
        'GET /community/posts/5012': ok(postRaw({ moderationNote: 'Watch this one', openReportCount: 2 })),
        'GET /community/posts/5012/comments': ok(
          cursorOf([
            commentRaw({
              author: { displayName: 'Arjun M.', unitLabel: 'A-302', isMe: false, former: false },
            }),
          ]),
        ),
        'POST /community/moderation/comments/9001/hide': ok({
          targetType: 'comments',
          id: 9001,
          status: 'HIDDEN',
          version: null,
        }),
      }),
    );
    wrap(<PostsAdminScreen />);
    const drawer = await screen.findByTestId('post-drawer');
    expect(drawer).toHaveTextContent('Moderator note: Watch this one');
    expect(drawer).toHaveTextContent('2 open reports');
    expect(await within(drawer).findByText('Thanks, saved his number.')).toBeInTheDocument();
    const hides = within(drawer).getAllByRole('button', { name: 'Hide' });
    fireEvent.click(hides.at(-1)!);
    const dialog = await screen.findByRole('dialog', { name: 'Hide this comment' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Hide' }));
    await waitFor(() =>
      expect(api.calls.find(c => c.path === '/community/moderation/comments/9001/hide')?.body).toEqual({}),
    );
  });
});

describe('Marketplace (spec 11.11)', () => {
  it('approves a held listing, removes with a note; view-only has no actions', async () => {
    signIn(MODERATOR_KEYS, 'ADMIN');
    const api = mockApi({
      ...summary,
      'GET /community/listings': ok(
        pageOf([listingRaw(), listingRaw({ id: 4411, status: 'PENDING_REVIEW', title: 'Cycle' })]),
      ),
      'POST /community/moderation/listings/4411/approve': ok({
        targetType: 'listings',
        id: 4411,
        status: 'ACTIVE',
        version: 2,
      }),
      'POST /community/moderation/listings/4410/remove': ok({
        targetType: 'listings',
        id: 4410,
        status: 'REMOVED',
        version: 2,
      }),
    });
    const { unmount } = wrap(<MarketplaceAdminScreen />);
    const held = await screen.findByTestId('listing-row-4411');
    fireEvent.click(within(held).getByRole('button', { name: 'Approve' }));
    await waitFor(() =>
      expect(api.calls.some(c => c.path === '/community/moderation/listings/4411/approve')).toBe(true),
    );
    const live = await screen.findByTestId('listing-row-4410');
    expect(live).toHaveTextContent('₹3,000');
    fireEvent.click(within(live).getByRole('button', { name: 'Remove' }));
    const dialog = await screen.findByRole('dialog', { name: 'Remove this listing' });
    fireEvent.change(within(dialog).getByLabelText(/Reason/), { target: { value: 'Prohibited item' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Remove' }));
    await waitFor(() =>
      expect(api.calls.find(c => c.path === '/community/moderation/listings/4410/remove')?.body).toEqual({
        note: 'Prohibited item',
      }),
    );
    unmount();
    signIn(VIEW_ONLY, 'ADMIN');
    wrap(<MarketplaceAdminScreen />);
    const row = await screen.findByTestId('listing-row-4411');
    expect(within(row).queryByRole('button', { name: 'Approve' })).toBeNull();
    expect(within(row).queryByRole('button', { name: 'Remove' })).toBeNull();
  });

  it('names the BUY type "Wanted" like the resident app', async () => {
    signIn(MODERATOR_KEYS, 'ADMIN');
    mockApi({
      ...summary,
      'GET /community/listings': ok(pageOf([listingRaw({ listingType: 'BUY' })])),
    });
    wrap(<MarketplaceAdminScreen />);
    expect(await screen.findByTestId('listing-row-4410')).toHaveTextContent('Wanted');
    const types = within(screen.getByLabelText('Type'))
      .getAllByRole('option')
      .map(o => o.textContent);
    expect(types).toEqual(['All types', 'Sell', 'Wanted', 'Free']);
  });

  it('opens the listing drawer from ?open=<id>', async () => {
    signIn(MODERATOR_KEYS, 'ADMIN');
    search.current = new URLSearchParams('open=4410');
    mockApi({
      ...summary,
      'GET /community/listings': ok(pageOf([listingRaw()])),
      'GET /community/listings/4410': ok(listingRaw({ interestCount: 4 })),
    });
    wrap(<MarketplaceAdminScreen />);
    const drawer = await screen.findByTestId('listing-drawer');
    expect(drawer).toHaveTextContent('Teak finish');
    expect(drawer).toHaveTextContent('4 interested');
  });
});

describe('Groups (spec 11.11)', () => {
  const routes = (over: Record<string, unknown> = {}) => ({
    ...summary,
    'GET /community/groups': ok(
      pageOf([
        groupRaw(),
        groupRaw({ id: 19, name: 'Chess Club', status: 'PENDING_REVIEW' }),
        groupRaw({ id: 20, name: 'Old Club', status: 'ARCHIVED' }),
      ]),
    ),
    'GET /community/groups/18/members': ok(
      pageOf([
        memberRaw(),
        memberRaw({
          id: 91,
          displayName: 'Ravi T.',
          status: 'PENDING',
          requestMessage: 'I grow tomatoes',
          version: 1,
        }),
      ]),
    ),
    ...over,
  });

  it('approves, archives and restores by permission', async () => {
    signIn(MODERATOR_KEYS, 'ADMIN');
    const api = mockApi(
      routes({
        'POST /community/moderation/groups/19/approve': ok({
          targetType: 'groups',
          id: 19,
          status: 'ACTIVE',
          version: 2,
        }),
        'POST /community/groups/18/archive': ok(groupRaw({ status: 'ARCHIVED' })),
        'POST /community/groups/20/restore': ok(groupRaw({ id: 20, status: 'ACTIVE' })),
      }) as never,
    );
    wrap(<GroupsAdminScreen />);
    fireEvent.click(
      within(await screen.findByTestId('group-row-19')).getByRole('button', { name: 'Approve' }),
    );
    fireEvent.click(within(screen.getByTestId('group-row-18')).getByRole('button', { name: 'Archive' }));
    fireEvent.click(within(screen.getByTestId('group-row-20')).getByRole('button', { name: 'Restore' }));
    await waitFor(() => {
      expect(api.calls.some(c => c.path === '/community/moderation/groups/19/approve')).toBe(true);
      expect(api.calls.find(c => c.path === '/community/groups/18/archive')?.body).toEqual({ version: 2 });
      expect(api.calls.find(c => c.path === '/community/groups/20/restore')?.body).toEqual({ version: 2 });
    });
  });

  it('members drawer: approve a request, make admin, remove with a reason', async () => {
    signIn(MODERATOR_KEYS, 'ADMIN');
    const api = mockApi(
      routes({
        'POST /community/groups/18/members/91/approve': ok(memberRaw({ id: 91, status: 'ACTIVE' })),
        'PATCH /community/groups/18/members/90': ok(memberRaw({ role: 'ADMIN' })),
        'POST /community/groups/18/members/90/remove': ok(memberRaw({ status: 'REMOVED' })),
      }) as never,
    );
    wrap(<GroupsAdminScreen />);
    fireEvent.click(
      within(await screen.findByTestId('group-row-18')).getByRole('button', { name: 'Members' }),
    );
    const list = await screen.findByTestId('members-list');
    expect(list).toHaveTextContent('I grow tomatoes');
    fireEvent.click(within(list).getByRole('button', { name: 'Approve' }));
    fireEvent.click(within(list).getByRole('button', { name: 'Make group admin' }));
    await waitFor(() => {
      expect(api.calls.find(c => c.path === '/community/groups/18/members/91/approve')?.body).toEqual({
        version: 1,
      });
      expect(api.calls.find(c => c.method === 'PATCH')?.body).toEqual({ version: 2, role: 'ADMIN' });
    });
    fireEvent.click(
      within(await screen.findByTestId('members-list')).getByRole('button', { name: 'Remove' }),
    );
    const dialog = await screen.findByRole('dialog', { name: 'Remove Tara N.' });
    fireEvent.change(within(dialog).getByLabelText(/Reason/), { target: { value: 'Spamming the group' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Remove' }));
    await waitFor(() =>
      expect(api.calls.find(c => c.path === '/community/groups/18/members/90/remove')?.body).toEqual({
        version: 2,
        reason: 'Spamming the group',
      }),
    );
  });

  it('view-only: no Approve or Archive, members drawer without actions', async () => {
    signIn(VIEW_ONLY, 'ADMIN');
    mockApi(routes() as never);
    wrap(<GroupsAdminScreen />);
    const row = await screen.findByTestId('group-row-19');
    expect(within(row).queryByRole('button', { name: 'Approve' })).toBeNull();
    expect(within(screen.getByTestId('group-row-18')).queryByRole('button', { name: 'Archive' })).toBeNull();
    fireEvent.click(within(screen.getByTestId('group-row-18')).getByRole('button', { name: 'Members' }));
    const list = await screen.findByTestId('members-list');
    expect(within(list).queryAllByRole('button')).toHaveLength(0);
  });
});

describe('Lost and found (spec 11.11)', () => {
  it('filters held at desk and marks a desk item returned or closed', async () => {
    signIn(MODERATOR_KEYS, 'ADMIN');
    const api = mockApi({
      ...summary,
      'GET /community/lost-found': ok(
        pageOf([
          lostFoundRaw(),
          lostFoundRaw({ id: 641, kind: 'LOST', heldAtDesk: false, title: 'Red umbrella' }),
        ]),
      ),
      'POST /community/lost-found/640/returned': ok(lostFoundRaw({ status: 'RETURNED' })),
      'POST /community/lost-found/640/close': ok(lostFoundRaw({ status: 'CLOSED' })),
    });
    wrap(<LostFoundAdminScreen />);
    const desk = await screen.findByTestId('lf-row-640');
    expect(desk).toHaveTextContent('At desk');
    expect(
      within(screen.getByTestId('lf-row-641')).queryByRole('button', { name: 'Mark returned' }),
    ).toBeNull();
    fireEvent.click(within(desk).getByRole('button', { name: 'Mark returned' }));
    const dialog = await screen.findByRole('dialog', { name: /Mark ".*" as returned/ });
    fireEvent.change(within(dialog).getByLabelText(/Who collected it\?/), {
      target: { value: 'Rohan, A-101, at the desk' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Mark returned' }));
    await waitFor(() =>
      expect(api.calls.find(c => c.path === '/community/lost-found/640/returned')?.body).toEqual({
        version: 1,
        note: 'Rohan, A-101, at the desk',
      }),
    );
    fireEvent.click(within(await screen.findByTestId('lf-row-640')).getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(api.calls.some(c => c.path === '/community/lost-found/640/close')).toBe(true));
    fireEvent.click(screen.getByLabelText('Held at desk'));
    await waitFor(() => {
      const urls = vi
        .mocked(fetch)
        .mock.calls.map(c => String(c[0]))
        .filter(u => u.includes('/community/lost-found?'));
      expect(urls.at(-1)).toContain('heldAtDesk=true');
    });
  });

  it('marks returned without a note', async () => {
    signIn(MODERATOR_KEYS, 'ADMIN');
    const api = mockApi({
      ...summary,
      'GET /community/lost-found': ok(pageOf([lostFoundRaw({ heldAtDesk: false })])),
      'POST /community/lost-found/640/returned': ok(lostFoundRaw({ status: 'RETURNED' })),
    });
    wrap(<LostFoundAdminScreen />);
    fireEvent.click(
      within(await screen.findByTestId('lf-row-640')).getByRole('button', { name: 'Mark returned' }),
    );
    const dialog = await screen.findByRole('dialog', { name: /as returned/ });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Mark returned' }));
    await waitFor(() =>
      expect(api.calls.find(c => c.path === '/community/lost-found/640/returned')?.body).toEqual({
        version: 1,
      }),
    );
  });

  it('limits the collected-by note to 200 characters and keeps the dialog open with a toast when the API refuses', async () => {
    signIn(MODERATOR_KEYS, 'ADMIN');
    const api = mockApi({
      ...summary,
      'GET /community/lost-found': ok(pageOf([lostFoundRaw()])),
      'POST /community/lost-found/640/returned': err(
        400,
        'VALIDATION_FAILED',
        [{ field: 'note', message: 'Use at most 200 characters' }],
        'Check the note',
      ),
    });
    wrap(<LostFoundAdminScreen />);
    fireEvent.click(
      within(await screen.findByTestId('lf-row-640')).getByRole('button', { name: 'Mark returned' }),
    );
    const dialog = await screen.findByRole('dialog', { name: /as returned/ });
    const note = within(dialog).getByLabelText(/Who collected it\?/);
    expect(note).toHaveAttribute('maxLength', '200');
    fireEvent.change(note, { target: { value: 'Rohan at the desk' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Mark returned' }));
    expect(await screen.findByText('Check the note')).toBeInTheDocument();
    await waitFor(() =>
      expect(api.calls.some(c => c.path === '/community/lost-found/640/returned')).toBe(true),
    );
    expect(screen.getByRole('dialog', { name: /as returned/ })).toBeInTheDocument();
  });

  it('own item: Mark returned and Close stay, the note covers only Hide and Remove', async () => {
    signIn(MODERATOR_KEYS, 'ADMIN');
    mockApi({
      ...summary,
      'GET /community/lost-found': ok(
        pageOf([
          lostFoundRaw({
            reporter: { displayName: 'Rajesh K.', unitLabel: 'A-101', isMe: true, former: false },
          }),
          lostFoundRaw({
            id: 642,
            kind: 'LOST',
            heldAtDesk: false,
            title: 'Blue bottle',
            reporter: { displayName: 'Rajesh K.', unitLabel: 'A-101', isMe: true, former: false },
          }),
        ]),
      ),
    });
    wrap(<LostFoundAdminScreen />);
    const row = await screen.findByTestId('lf-row-640');
    expect(within(row).getByRole('button', { name: 'Mark returned' })).toBeInTheDocument();
    expect(within(row).getByRole('button', { name: 'Close' })).toBeInTheDocument();
    expect(within(row).queryByRole('button', { name: 'Hide' })).toBeNull();
    expect(within(row).queryByRole('button', { name: 'Remove' })).toBeNull();
    expect(within(row).getByTestId('own-content')).toHaveTextContent(
      'This is your own. Another moderator must hide or remove it.',
    );
    const lost = screen.getByTestId('lf-row-642');
    for (const name of ['Mark returned', 'Close', 'Hide', 'Remove'])
      expect(within(lost).queryByRole('button', { name })).toBeNull();
    expect(within(lost).getByTestId('own-content')).toHaveTextContent(
      'This is your own. Another moderator must act on it.',
    );
  });

  it('offers Mark returned only when the API allows it', () => {
    const cases: [string, string, boolean, boolean][] = [
      ['FOUND', 'CLAIM_ACCEPTED', false, true],
      ['LOST', 'CLAIM_ACCEPTED', false, true],
      ['FOUND', 'OPEN', true, true],
      ['FOUND', 'OPEN', false, true],
      ['FOUND', 'CLAIM_PENDING', true, true],
      ['FOUND', 'CLAIM_PENDING', false, false],
      ['LOST', 'OPEN', false, false],
      ['LOST', 'CLAIM_PENDING', false, false],
      ['FOUND', 'RETURNED', true, false],
      ['FOUND', 'CLOSED', true, false],
      ['FOUND', 'HIDDEN', true, false],
    ];
    for (const [kind, status, heldAtDesk, want] of cases)
      expect(
        canMarkReturned({
          kind: kind as LostFoundItem['kind'],
          status: status as LostFoundItem['status'],
          heldAtDesk,
        }),
        `${kind} ${status} desk=${heldAtDesk}`,
      ).toBe(want);
  });

  it('view-only cannot mark returned or hide', async () => {
    signIn(VIEW_ONLY, 'ADMIN');
    mockApi({ ...summary, 'GET /community/lost-found': ok(pageOf([lostFoundRaw()])) });
    wrap(<LostFoundAdminScreen />);
    const row = await screen.findByTestId('lf-row-640');
    expect(within(row).queryByRole('button', { name: 'Mark returned' })).toBeNull();
    expect(within(row).queryByRole('button', { name: 'Hide' })).toBeNull();
  });

  it('shows the suspended-society error on 423', async () => {
    signIn(MODERATOR_KEYS, 'ADMIN');
    mockApi({
      ...summary,
      'GET /community/lost-found': ok(pageOf([lostFoundRaw()])),
      'POST /community/lost-found/640/close': err(423, 'SOCIETY_SUSPENDED'),
    });
    wrap(<LostFoundAdminScreen />);
    fireEvent.click(within(await screen.findByTestId('lf-row-640')).getByRole('button', { name: 'Close' }));
    expect(await screen.findByText('Not available right now.')).toBeInTheDocument();
  });
});
