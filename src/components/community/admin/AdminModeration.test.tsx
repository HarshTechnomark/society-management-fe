import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '@/components/ui/Toast';
import { err, mockApi, ok, resetAll, search } from '@/test/helpers';
import {
  COMMUNITY_STANDARD,
  MODERATOR_KEYS,
  eventRaw,
  pageOf,
  pendingRaw,
  postRaw,
  reportGroupRaw,
  sanctionRaw,
  setPlan,
  signIn,
  summaryRaw,
} from '@/test/communityFixtures';
import { ModerationScreen } from './ModerationScreen';
import { RestrictionsScreen } from './RestrictionsScreen';

vi.mock('next/navigation', async () => (await import('@/test/helpers')).navigationMock());

const wrap = (ui: ReactNode) => render(<ToastProvider>{ui}</ToastProvider>);
const VIEW_ONLY = ['community.posts.view'];

beforeEach(() => {
  resetAll();
  setPlan(COMMUNITY_STANDARD);
});

const history = {
  userId: 412,
  displayName: 'Priya S.',
  unitLabel: 'B-1204',
  removed90d: 1,
  warnings180d: 2,
  activeBan: null,
  openReportsAgainst: 3,
  recentSanctions: [sanctionRaw({ sanctionType: 'WARNING', status: 'EXPIRED', endsAt: null })],
};

const moderationRoutes = (over: Record<string, ReturnType<typeof ok>> = {}) => ({
  'GET /community/admin/summary': ok(summaryRaw()),
  'GET /community/moderation/reports': ok(pageOf([reportGroupRaw()])),
  'GET /community/moderation/pending': ok(
    pageOf([
      pendingRaw(),
      pendingRaw({
        targetType: 'POST',
        targetId: 5013,
        actionPath: null,
        statusReason: 'FIRST_POSTS',
        preview: 'Hello neighbours',
      }),
    ]),
  ),
  'GET /community/posts/5012': ok(postRaw({ status: 'HIDDEN', photos: [] })),
  'GET /community/posts/5013': ok(postRaw({ id: 5013, status: 'PENDING_REVIEW', photos: [] })),
  'GET /community/moderation/users/412': ok(history),
  ...over,
});

async function openFirstReport() {
  fireEvent.click(await screen.findByTestId('queue-POST-5012'));
  return screen.findByTestId('item-pane');
}

describe('Moderation reports (spec 11.8)', () => {
  it('lists reports grouped by target with count, reasons, flats and the hidden flag', async () => {
    signIn(MODERATOR_KEYS, 'ADMIN');
    mockApi(moderationRoutes());
    wrap(<ModerationScreen />);
    const row = await screen.findByTestId('queue-POST-5012');
    expect(within(row).getByText('3 reports')).toBeInTheDocument();
    expect(within(row).getByText('Auto-hidden or hidden')).toBeInTheDocument();
    expect(row).toHaveTextContent('Spam 2, Scam 1 · 3 flats');
    expect(screen.getByText('Choose an item to review.')).toBeInTheDocument();
  });

  it('own content: no actions, a short reason instead (BR-26-23)', async () => {
    const me = signIn(MODERATOR_KEYS, 'ADMIN');
    mockApi(
      moderationRoutes({
        'GET /community/moderation/reports': ok(pageOf([reportGroupRaw({ targetUserId: me.user.id })])),
      }),
    );
    wrap(<ModerationScreen />);
    const pane = await openFirstReport();
    expect(within(pane).getByTestId('own-content')).toHaveTextContent(
      'This is your own. Another moderator must act on it.',
    );
    expect(within(pane).queryByTestId('item-actions')).toBeNull();
    expect(within(pane).queryByRole('button', { name: 'Restore' })).toBeNull();
  });

  it('own pending post (detail says isMe): no Approve or Reject', async () => {
    signIn(MODERATOR_KEYS, 'ADMIN');
    search.current = new URLSearchParams('tab=pending');
    mockApi(
      moderationRoutes({
        'GET /community/posts/5013': ok(
          postRaw({
            id: 5013,
            status: 'PENDING_REVIEW',
            photos: [],
            author: { displayName: 'Me', unitLabel: 'A-1', isMe: true, former: false },
          }),
        ),
      }),
    );
    wrap(<ModerationScreen />);
    fireEvent.click(await screen.findByTestId('queue-POST-5013'));
    const pane = await screen.findByTestId('item-pane');
    expect(await within(pane).findByTestId('own-content')).toBeInTheDocument();
    expect(within(pane).queryByRole('button', { name: 'Approve' })).toBeNull();
  });

  it('shows the item, the author card and every action for a full moderator; Restore posts the action', async () => {
    signIn(MODERATOR_KEYS, 'ADMIN');
    const api = mockApi(
      moderationRoutes({
        'POST /community/moderation/posts/5012/restore': ok({
          targetType: 'posts',
          id: 5012,
          status: 'PUBLISHED',
          version: 5,
        }),
      }),
    );
    wrap(<ModerationScreen />);
    const pane = await openFirstReport();
    expect(within(pane).getByTestId('author-history')).toHaveTextContent(
      '1 removed in 90 days · 0 warnings in',
    );
    const actions = within(pane).getByTestId('item-actions');
    for (const b of ['Restore', 'Remove', 'Dismiss reports', 'Warn or ban']) {
      expect(within(actions).getByRole('button', { name: b })).toBeInTheDocument();
    }
    expect(within(actions).queryByRole('button', { name: 'Hide' })).toBeNull(); // already hidden
    expect(await within(actions).findByRole('button', { name: 'Pin' })).toBeInTheDocument();
    expect(within(actions).getByRole('button', { name: 'Lock comments' })).toBeInTheDocument();
    fireEvent.click(within(actions).getByRole('button', { name: 'Restore' }));
    await waitFor(() =>
      expect(
        api.calls.some(c => c.method === 'POST' && c.path === '/community/moderation/posts/5012/restore'),
      ).toBe(true),
    );
    expect(await screen.findByText('Restored')).toBeInTheDocument();
  });

  it('Remove needs a note of 5 or more characters and sends it', async () => {
    signIn(MODERATOR_KEYS, 'ADMIN');
    const api = mockApi(
      moderationRoutes({
        'POST /community/moderation/posts/5012/remove': ok({
          targetType: 'posts',
          id: 5012,
          status: 'REMOVED',
          version: 5,
        }),
      }),
    );
    wrap(<ModerationScreen />);
    const pane = await openFirstReport();
    fireEvent.click(within(pane).getByRole('button', { name: 'Remove' }));
    const dialog = await screen.findByRole('dialog', { name: 'Remove this post' });
    const confirm = within(dialog).getByRole('button', { name: 'Remove' });
    expect(confirm).toBeDisabled();
    fireEvent.change(within(dialog).getByLabelText(/Reason/), {
      target: { value: 'Advertising is not allowed' },
    });
    fireEvent.click(confirm);
    await waitFor(() => {
      const call = api.calls.find(c => c.path === '/community/moderation/posts/5012/remove');
      expect(call?.body).toEqual({ note: 'Advertising is not allowed' });
    });
  });

  it('refuses self-moderation with the spec 12 text', async () => {
    signIn(MODERATOR_KEYS, 'ADMIN');
    mockApi(
      moderationRoutes({
        'POST /community/moderation/posts/5012/restore': err(403, 'COMMUNITY_SELF_MODERATION'),
      }),
    );
    wrap(<ModerationScreen />);
    const pane = await openFirstReport();
    fireEvent.click(within(pane).getByRole('button', { name: 'Restore' }));
    expect(await screen.findByText('You cannot moderate your own content or request.')).toBeInTheDocument();
  });

  it('shows the pin limit message', async () => {
    signIn(MODERATOR_KEYS, 'ADMIN');
    mockApi(
      moderationRoutes({
        'POST /community/moderation/posts/5012/pin': err(422, 'COMMUNITY_PIN_LIMIT'),
      }),
    );
    wrap(<ModerationScreen />);
    const pane = await openFirstReport();
    fireEvent.click(await within(pane).findByRole('button', { name: 'Pin' }));
    expect(await screen.findByText('At most 3 posts can be pinned. Unpin one first.')).toBeInTheDocument();
  });

  it('dismisses reports with an optional note', async () => {
    signIn(MODERATOR_KEYS, 'ADMIN');
    const api = mockApi(
      moderationRoutes({
        'POST /community/moderation/reports/dismiss': ok({ dismissed: 3, targetStatus: 'PUBLISHED' }),
      }),
    );
    wrap(<ModerationScreen />);
    const pane = await openFirstReport();
    fireEvent.click(within(pane).getByRole('button', { name: 'Dismiss reports' }));
    const dialog = await screen.findByRole('dialog', { name: 'Dismiss the reports' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Dismiss reports' }));
    await waitFor(() =>
      expect(api.calls.find(c => c.path === '/community/moderation/reports/dismiss')?.body).toEqual({
        targetType: 'POST',
        targetId: 5012,
      }),
    );
  });

  it('a view-only member sees the queue but no action buttons', async () => {
    signIn(VIEW_ONLY, 'ADMIN');
    mockApi(moderationRoutes());
    wrap(<ModerationScreen />);
    const pane = await openFirstReport();
    expect(within(pane).getByTestId('item-actions')).toBeEmptyDOMElement();
  });

  it('hide only (community.posts.edit) offers no Remove and only Warn', async () => {
    signIn(['community.posts.view', 'community.posts.edit'], 'ADMIN');
    mockApi(
      moderationRoutes({
        'GET /community/moderation/reports': ok(pageOf([reportGroupRaw({ targetStatus: 'PUBLISHED' })])),
      }),
    );
    wrap(<ModerationScreen />);
    const pane = await openFirstReport();
    const actions = within(pane).getByTestId('item-actions');
    expect(within(actions).getByRole('button', { name: 'Hide' })).toBeInTheDocument();
    expect(within(actions).queryByRole('button', { name: 'Remove' })).toBeNull();
    expect(within(actions).getByRole('button', { name: 'Warn' })).toBeInTheDocument();
  });

  it('opens the user history drawer', async () => {
    signIn(MODERATOR_KEYS, 'ADMIN');
    mockApi(moderationRoutes());
    wrap(<ModerationScreen />);
    const pane = await openFirstReport();
    fireEvent.click(within(pane).getByRole('button', { name: 'History' }));
    const drawer = await screen.findByTestId('user-history');
    expect(drawer).toHaveTextContent('Warnings in 180 days2');
    expect(drawer).toHaveTextContent('Open reports against3');
    expect(drawer).toHaveTextContent('Repeated ads');
  });

  it('says "Nothing to review." when the queue is empty', async () => {
    signIn(MODERATOR_KEYS, 'ADMIN');
    mockApi(moderationRoutes({ 'GET /community/moderation/reports': ok(pageOf([])) }));
    wrap(<ModerationScreen />);
    expect(await screen.findByText('Nothing to review.')).toBeInTheDocument();
  });

  it('shows the plan error on 402', async () => {
    signIn(MODERATOR_KEYS, 'ADMIN');
    mockApi(moderationRoutes({ 'GET /community/moderation/reports': err(402, 'FEATURE_NOT_IN_PLAN') }));
    wrap(<ModerationScreen />);
    expect(await screen.findByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });
});

describe('Waiting for approval (spec 11.8)', () => {
  it('approves an event proposal at the events route with its version', async () => {
    signIn(MODERATOR_KEYS, 'ADMIN');
    search.current = new URLSearchParams('tab=pending');
    const api = mockApi(
      moderationRoutes({
        'GET /community/events/221': ok(eventRaw({ id: 221, status: 'PENDING_REVIEW', version: 7 })),
        'POST /community/events/221/approve': ok(eventRaw({ id: 221, status: 'PUBLISHED', version: 8 })),
      }),
    );
    wrap(<ModerationScreen />);
    fireEvent.click(await screen.findByTestId('queue-EVENT-221'));
    const pane = await screen.findByTestId('item-pane');
    expect(within(pane).getByText('Approval mode')).toBeInTheDocument();
    fireEvent.click(within(pane).getByRole('button', { name: 'Approve' }));
    await waitFor(() =>
      expect(api.calls.find(c => c.path === '/community/events/221/approve')?.body).toEqual({ version: 7 }),
    );
  });

  it('rejects a held post with a note', async () => {
    signIn(MODERATOR_KEYS, 'ADMIN');
    search.current = new URLSearchParams('tab=pending');
    const api = mockApi(
      moderationRoutes({
        'POST /community/moderation/posts/5013/reject': ok({
          targetType: 'posts',
          id: 5013,
          status: 'REMOVED',
          version: 2,
        }),
      }),
    );
    wrap(<ModerationScreen />);
    fireEvent.click(await screen.findByTestId('queue-POST-5013'));
    const pane = await screen.findByTestId('item-pane');
    expect(within(pane).getByText('First posts of a new author')).toBeInTheDocument();
    fireEvent.click(within(pane).getByRole('button', { name: 'Reject' }));
    const dialog = await screen.findByRole('dialog', { name: 'Reject this post' });
    fireEvent.change(within(dialog).getByLabelText(/Reason/), {
      target: { value: 'Please post in the group' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Reject' }));
    await waitFor(() =>
      expect(api.calls.find(c => c.path === '/community/moderation/posts/5013/reject')?.body).toEqual({
        note: 'Please post in the group',
      }),
    );
  });

  it('hides Approve and Reject without community.posts.approve', async () => {
    signIn(['community.posts.view', 'community.posts.edit', 'community.posts.delete'], 'ADMIN');
    search.current = new URLSearchParams('tab=pending');
    mockApi(moderationRoutes());
    wrap(<ModerationScreen />);
    fireEvent.click(await screen.findByTestId('queue-POST-5013'));
    const pane = await screen.findByTestId('item-pane');
    expect(within(pane).queryByRole('button', { name: 'Approve' })).toBeNull();
    expect(within(pane).queryByRole('button', { name: 'Reject' })).toBeNull();
  });
});

describe('Restrictions (spec 11.12)', () => {
  const routes = (over: Record<string, ReturnType<typeof ok>> = {}) => ({
    'GET /community/admin/summary': ok(summaryRaw()),
    'GET /community/moderation/sanctions': ok(
      pageOf([
        sanctionRaw(),
        sanctionRaw({
          id: 78,
          sanctionType: 'WARNING',
          reasonCode: 'ABUSE',
          endsAt: '2027-06-01T00:00:00.000Z',
        }),
      ]),
    ),
    'GET /community/moderation/users/412': ok(history),
    ...over,
  });

  it('lists warnings and bans and lifts a ban with a note', async () => {
    signIn(MODERATOR_KEYS, 'ADMIN');
    const api = mockApi(
      routes({ 'POST /community/moderation/sanctions/77/lift': ok(sanctionRaw({ status: 'LIFTED' })) }),
    );
    wrap(<RestrictionsScreen />);
    const row = await screen.findByTestId('sanction-row-77');
    expect(row).toHaveTextContent('Posting ban');
    expect(row).toHaveTextContent('Rajesh K.');
    fireEvent.click(within(row).getByRole('button', { name: 'Lift' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText(/Reason/), {
      target: { value: 'Apologised to the committee' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Lift' }));
    await waitFor(() =>
      expect(api.calls.find(c => c.path === '/community/moderation/sanctions/77/lift')?.body).toEqual({
        note: 'Apologised to the committee',
      }),
    );
  });

  it('lifts by the type permission: edit-only lifts warnings, not bans', async () => {
    signIn(['community.posts.view', 'community.posts.edit'], 'ADMIN');
    mockApi(routes());
    wrap(<RestrictionsScreen />);
    expect(
      within(await screen.findByTestId('sanction-row-77')).queryByRole('button', { name: 'Lift' }),
    ).toBeNull();
    expect(
      within(screen.getByTestId('sanction-row-78')).getByRole('button', { name: 'Lift' }),
    ).toBeInTheDocument();
  });

  it('view-only has no Warn or ban button and no Lift', async () => {
    signIn(VIEW_ONLY, 'ADMIN');
    mockApi(routes());
    wrap(<RestrictionsScreen />);
    await screen.findByTestId('sanction-row-77');
    expect(screen.queryByRole('button', { name: 'Warn or ban a resident' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Lift' })).toBeNull();
  });

  it('opens the user history from ?user=<id>', async () => {
    signIn(MODERATOR_KEYS, 'ADMIN');
    search.current = new URLSearchParams('user=412');
    mockApi(routes());
    wrap(<RestrictionsScreen />);
    expect(await screen.findByTestId('user-history')).toHaveTextContent('Removed in 90 days1');
  });

  it('bans a searched resident until lifted', async () => {
    signIn([...MODERATOR_KEYS, 'settings.members.view'], 'ADMIN');
    const api = mockApi(
      routes({
        'GET /members': ok([{ id: 5, userId: 412, name: 'Priya Shah', locationLabel: 'B-1204' }]),
        'POST /community/moderation/sanctions': ok(sanctionRaw({ endsAt: null })),
      }),
    );
    wrap(<RestrictionsScreen />);
    fireEvent.click(await screen.findByRole('button', { name: 'Warn or ban a resident' }));
    const dialog = await screen.findByRole('dialog', { name: 'Warn or ban a resident' });
    fireEvent.change(within(dialog).getByLabelText('Find a resident (name or flat)'), {
      target: { value: 'Priya' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Search' }));
    fireEvent.click(await within(dialog).findByRole('button', { name: 'Priya Shah, B-1204' }));
    fireEvent.change(within(dialog).getByLabelText('Type'), { target: { value: 'POSTING_BAN' } });
    fireEvent.change(within(dialog).getByLabelText('Reason'), { target: { value: 'SPAM' } });
    fireEvent.change(within(dialog).getByLabelText('Ends'), { target: { value: 'LIFTED' } });
    fireEvent.change(within(dialog).getByLabelText('Note to the resident'), {
      target: { value: 'Repeated ads in the feed' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Ban from posting' }));
    await waitFor(() =>
      expect(
        api.calls.find(c => c.method === 'POST' && c.path === '/community/moderation/sanctions')?.body,
      ).toEqual({
        userId: 412,
        sanctionType: 'POSTING_BAN',
        reasonCode: 'SPAM',
        note: 'Repeated ads in the feed',
        endsAt: null,
      }),
    );
  });

  it('finds a resident by flat through the residents list', async () => {
    signIn([...MODERATOR_KEYS, 'settings.members.view', 'residents.people.view'], 'ADMIN');
    const api = mockApi(
      routes({
        // first the name search for "A-101" (nothing), then the lookup of "Priya Shah" by name
        'GET /members': [
          ok([]),
          ok([{ id: 5, userId: 412, name: 'Priya Shah', locationLabel: null }]),
        ] as never,
        'GET /residents': ok([
          {
            id: 77,
            name: 'Priya Shah',
            status: 'ACTIVE',
            hasLogin: true,
            links: [{ linkId: 1, unitId: 9, unitLabel: 'A-101', relation: 'OWNER', toDate: null }],
          },
        ]),
      }),
    );
    wrap(<RestrictionsScreen />);
    fireEvent.click(await screen.findByRole('button', { name: 'Warn or ban a resident' }));
    const dialog = await screen.findByRole('dialog', { name: 'Warn or ban a resident' });
    fireEvent.change(within(dialog).getByLabelText('Find a resident (name or flat)'), {
      target: { value: 'A-101' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Search' }));
    expect(await within(dialog).findByRole('button', { name: 'Priya Shah, A-101' })).toBeInTheDocument();
    const residentsCall = vi
      .mocked(fetch)
      .mock.calls.map(c => String(c[0]))
      .find(u => u.includes('/residents?'));
    expect(residentsCall).toContain('q=A-101');
    expect(api.calls.filter(c => c.path === '/members')).toHaveLength(2);
  });

  it('does not ask the residents list without residents.people.view', async () => {
    signIn([...MODERATOR_KEYS, 'settings.members.view'], 'ADMIN');
    const api = mockApi(routes({ 'GET /members': ok([]) }));
    wrap(<RestrictionsScreen />);
    fireEvent.click(await screen.findByRole('button', { name: 'Warn or ban a resident' }));
    const dialog = await screen.findByRole('dialog', { name: 'Warn or ban a resident' });
    fireEvent.change(within(dialog).getByLabelText('Find a resident (name or flat)'), {
      target: { value: 'A-101' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Search' }));
    await waitFor(() => expect(api.calls.some(c => c.path === '/members')).toBe(true));
    expect(api.calls.some(c => c.path === '/residents')).toBe(false);
  });

  it('offers only a warning without community.posts.approve and shows the active-ban conflict', async () => {
    signIn(['community.posts.view', 'community.posts.edit'], 'ADMIN');
    mockApi(
      routes({
        'POST /community/moderation/sanctions': err(409, 'COMMUNITY_SANCTION_ACTIVE'),
      }),
    );
    wrap(<RestrictionsScreen />);
    fireEvent.click((await screen.findAllByRole('button', { name: 'Priya S.' }))[0]!);
    fireEvent.click(await screen.findByRole('button', { name: 'Warn or ban' }));
    const dialog = await screen.findByRole('dialog', { name: 'Warn or ban a resident' });
    const type = within(dialog).getByLabelText('Type');
    expect(
      within(type)
        .getAllByRole('option')
        .map(o => o.textContent),
    ).toEqual(['Warning']);
    fireEvent.change(within(dialog).getByLabelText('Note to the resident'), {
      target: { value: 'Please keep it civil' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Send warning' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(/./);
  });
});
