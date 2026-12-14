import { act, fireEvent, render, renderHook, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { adminLink } from '@/components/notifications/format';
import { visibleAdminNav } from '@/components/setup/AdminNav';
import { resolveDeepLink } from '@/lib/resident/deepLinks';
import { err, mockApi, ok, resetAll } from '@/test/helpers';
import {
  COMMUNITY_STANDARD,
  MODERATOR_KEYS,
  RESIDENT_KEYS,
  configRaw,
  cursorOf,
  pageOf,
  postRaw,
  setPlan,
  signIn,
  summaryRaw,
} from '@/test/communityFixtures';
import { AdminCommunityFrame } from './admin/AdminCommunityFrame';
import { formatDate, relativeTime, statusTone } from './format';
import { useCommunityConfig } from './hooks';
import { FeedScreen } from './resident/feed/FeedScreens';
import { ResidentCommunityFrame, writeBlockedText } from './resident/ResidentCommunityFrame';
import { mapConfig } from '@/services/community/mappers';
import { AuthorChip, StatusChip, authorLine } from './shared/Chips';
import { PhotoGrid } from './shared/Photos';
import { BlockSheet, ReportSheet } from './shared/SafetySheets';

vi.mock('next/navigation', async () => (await import('@/test/helpers')).navigationMock());

beforeEach(() => resetAll());

describe('useCommunityConfig (spec 8.2)', () => {
  it('loads once for every screen and caches the answer', async () => {
    signIn(RESIDENT_KEYS);
    const api = mockApi({ 'GET /community/config': ok(configRaw({ canCreateEvents: false })) });
    const a = renderHook(() => useCommunityConfig());
    const b = renderHook(() => useCommunityConfig());
    await waitFor(() => expect(a.result.current.config).not.toBeNull());
    expect(b.result.current.config?.canCreateEvents).toBe(false);
    expect(api.calls.filter(c => c.path === '/community/config')).toHaveLength(1);
    await act(() => a.result.current.reload());
    expect(api.calls.filter(c => c.path === '/community/config')).toHaveLength(2);
  });

  it('keeps the error and skips the call when disabled', async () => {
    const api = mockApi({ 'GET /community/config': err(402, 'FEATURE_NOT_IN_PLAN') });
    const off = renderHook(() => useCommunityConfig(false));
    expect(off.result.current.loading).toBe(false);
    expect(api.calls).toHaveLength(0);
    const on = renderHook(() => useCommunityConfig());
    await waitFor(() => expect(on.result.current.error).toBeTruthy());
    expect(on.result.current.config).toBeNull();
  });
});

describe('display helpers', () => {
  it('relative time, dates in society time and status tones', () => {
    const now = Date.parse('2026-12-14T10:00:00Z');
    expect(relativeTime('2026-12-14T09:59:30Z', now)).toBe('just now');
    expect(relativeTime('2026-12-14T09:55:00Z', now)).toBe('5 min ago');
    expect(relativeTime('2026-12-14T07:00:00Z', now)).toBe('3 h ago');
    expect(relativeTime('2026-12-13T09:00:00Z', now)).toBe('1 day ago');
    expect(relativeTime('2026-11-01T09:00:00Z', now)).toBe('1 Nov 2026');
    expect(formatDate('2026-12-12')).toBe('12 Dec 2026');
    expect(statusTone('HIDDEN')).toBe('bad');
    expect(statusTone('WAITLISTED')).toBe('warn');
  });

  it('author line follows the API privacy fields (D9)', () => {
    const a = { displayName: 'Priya S.', unitLabel: 'B-1204', isMe: false, former: false };
    const L = { you: '(you)', former: 'Former resident', optedOut: 'A resident' };
    expect(authorLine(a, L)).toBe('Priya S., B-1204');
    expect(authorLine({ ...a, unitLabel: null, isMe: true }, L)).toBe('Priya S. (you)');
    expect(authorLine({ ...a, displayName: 'Former resident', unitLabel: null, former: true }, L)).toBe(
      'Former resident',
    );
    // the caller always sees their own name, even after moving out
    expect(authorLine({ ...a, former: true, isMe: true }, L)).toBe('Priya S., B-1204 (you)');
    // directory opt-out: localised, flat label kept
    expect(authorLine({ ...a, displayName: 'A resident' }, { ...L, optedOut: 'एक निवासी' })).toBe(
      'एक निवासी, B-1204',
    );
    render(
      <>
        <AuthorChip author={a} />
        <StatusChip status="PENDING_REVIEW" />
        <StatusChip status="SOMETHING_NEW" />
        <PhotoGrid photos={[{ fileId: 1, url: 'https://f/1', expiresAt: null }]} alt="Photo" />
      </>,
    );
    expect(screen.getByTestId('author-chip')).toHaveTextContent('Priya S., B-1204');
    expect(screen.getByText('Waiting for approval')).toBeInTheDocument();
    expect(screen.getByText('SOMETHING_NEW')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Photo 1' })).toHaveAttribute('src', 'https://f/1');
  });
});

describe('report and block sheets (spec 11.2)', () => {
  it('sends the chosen reason and note, then hides the item', async () => {
    const api = mockApi({
      'POST /community/reports': ok({
        id: 1,
        targetType: 'POST',
        targetId: 5012,
        status: 'OPEN',
        targetHidden: false,
      }),
    });
    const onDone = vi.fn();
    render(<ReportSheet open onClose={() => {}} targetType="POST" targetId={5012} onDone={onDone} />);
    const send = screen.getByRole('button', { name: 'Send report' });
    expect(send).toBeDisabled();
    fireEvent.click(screen.getByLabelText('Scam'));
    fireEvent.change(screen.getByLabelText('Note (optional)'), { target: { value: ' asks for UPI ' } });
    fireEvent.click(send);
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(api.last('POST', '/community/reports')!.body).toEqual({
      targetType: 'POST',
      targetId: 5012,
      reasonCode: 'SCAM',
      details: 'asks for UPI',
    });
  });

  it('treats "already reported" as done and shows other errors inline', async () => {
    mockApi({
      'POST /community/reports': [err(409, 'COMMUNITY_ALREADY_REPORTED'), err(422, 'COMMUNITY_SELF_ACTION')],
    });
    const onDone = vi.fn();
    const { rerender } = render(
      <ReportSheet open onClose={() => {}} targetType="POST" targetId={1} onDone={onDone} />,
    );
    fireEvent.click(screen.getByLabelText('Spam'));
    fireEvent.click(screen.getByRole('button', { name: 'Send report' }));
    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1));
    rerender(<ReportSheet open onClose={() => {}} targetType="USER" targetId={2} onDone={onDone} />);
    fireEvent.click(screen.getByLabelText('Spam'));
    fireEvent.click(screen.getByRole('button', { name: 'Send report' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('You cannot do this to yourself');
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('blocks after the confirm text', async () => {
    const api = mockApi({ 'PUT /community/blocks/412': ok({ blocked: true }) });
    const onDone = vi.fn();
    render(<BlockSheet open onClose={() => {}} userId={412} name="Priya S." onDone={onDone} />);
    expect(screen.getByText(/They are not told/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Block' }));
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(api.last('PUT', '/community/blocks/412')).toBeTruthy();
  });
});

describe('resident Community frame (spec 11.1)', () => {
  it('shows the segments the person may open and the ban banner', async () => {
    signIn(RESIDENT_KEYS);
    setPlan(COMMUNITY_STANDARD.filter(k => k !== 'community.lost_and_found'));
    mockApi({
      'GET /community/config': ok(
        configRaw({ canWrite: false, writeBlockedReason: 'POSTING_RESTRICTED', banEndsAt: null }),
      ),
    });
    render(
      <ResidentCommunityFrame area="feed">
        <p>body</p>
      </ResidentCommunityFrame>,
    );
    const nav = screen.getByRole('navigation', { name: 'Community sections' });
    expect(
      within(nav)
        .getAllByRole('link')
        .map(l => l.getAttribute('href')),
    ).toEqual([
      '/resident/community/feed',
      '/resident/community/events',
      '/resident/community/marketplace',
      '/resident/community/groups',
    ]);
    expect(within(nav).getByRole('link', { name: 'Feed' })).toHaveAttribute('aria-current', 'page');
    expect(await screen.findByTestId('community-write-blocked')).toHaveTextContent(
      'You can read but not post until the committee lifts the restriction.',
    );
    expect(screen.getByText('body')).toBeInTheDocument();
  });

  it('banner text for every writeBlockedReason (D5), also ROLE_NOT_ALLOWED with canWrite true', () => {
    const tt = (k: string) => k;
    const c = (over: Record<string, unknown>) => mapConfig(configRaw(over));
    expect(writeBlockedText(c({}), tt as never)).toBeNull();
    expect(
      writeBlockedText(c({ writeBlockedReason: 'ROLE_NOT_ALLOWED', canStartPosts: false }), tt as never),
    ).toBe('community.banner.ROLE_NOT_ALLOWED');
    expect(writeBlockedText(c({ canWrite: false, writeBlockedReason: 'NO_PERMISSION' }), tt as never)).toBe(
      'community.banner.NO_PERMISSION',
    );
  });

  it('Starter: not in the plan, no call; no permission: no access', () => {
    signIn(['resident.home.view', 'resident.community.view']);
    setPlan([], [], 'STARTER');
    const api = mockApi({});
    const { unmount } = render(
      <ResidentCommunityFrame area="events">
        <p>body</p>
      </ResidentCommunityFrame>,
    );
    expect(screen.getByText("Not available in your society's plan")).toBeInTheDocument();
    expect(screen.queryByText('body')).toBeNull();
    expect(api.calls).toHaveLength(0);
    unmount();
    signIn(['resident.home.view']);
    setPlan(COMMUNITY_STANDARD);
    render(
      <ResidentCommunityFrame area="events">
        <p>body</p>
      </ResidentCommunityFrame>,
    );
    expect(screen.getByText('You do not have access')).toBeInTheDocument();
  });

  it('feed skeleton lists posts and shows the empty state', async () => {
    signIn(RESIDENT_KEYS);
    setPlan(COMMUNITY_STANDARD);
    mockApi({
      'GET /community/config': ok(configRaw()),
      'GET /community/posts': [ok(cursorOf([postRaw()])), ok(cursorOf([]))],
    });
    const { unmount } = render(<FeedScreen />);
    expect(await screen.findByText(/Good plumber/)).toBeInTheDocument();
    unmount();
    render(<FeedScreen />);
    expect(await screen.findByText('No posts yet. Start the conversation.')).toBeInTheDocument();
  });
});

describe('admin Community (spec 11.8-11.13)', () => {
  it('nav entry needs a community key and a Standard plan key', () => {
    const titles = (keys: string[]) =>
      visibleAdminNav(signIn(keys, 'ADMIN')).flatMap(g => g.items.map(i => i.href));
    setPlan(COMMUNITY_STANDARD);
    expect(titles(['community.posts.view'])).toContain('/admin/community');
    expect(titles(['community.events.view'])).toContain('/admin/community');
    expect(titles(['resident.community.view'])).not.toContain('/admin/community');
    setPlan([], [], 'STARTER');
    expect(titles(MODERATOR_KEYS)).not.toContain('/admin/community');
  });

  it('shows only the tabs the member may open and the summary chips', async () => {
    signIn(['community.posts.view', 'community.events.view'], 'ADMIN');
    setPlan(COMMUNITY_STANDARD);
    mockApi({ 'GET /community/admin/summary': ok(summaryRaw()) });
    render(
      <AdminCommunityFrame section="moderation">
        <p>queue</p>
      </AdminCommunityFrame>,
    );
    const tabs = screen.getByRole('navigation', { name: 'Community sections' });
    expect(within(tabs).getAllByRole('link')).toHaveLength(8);
    expect(await screen.findByText('4 open reports')).toBeInTheDocument();
    expect(screen.getByText('5 waiting for approval')).toBeInTheDocument();
  });

  it('a facility manager (events only) sees the Events tab and no access elsewhere', () => {
    signIn(['community.events.view'], 'ADMIN');
    setPlan(COMMUNITY_STANDARD);
    const api = mockApi({});
    const { unmount } = render(
      <AdminCommunityFrame section="moderation">
        <p>queue</p>
      </AdminCommunityFrame>,
    );
    expect(screen.getByText('You do not have access')).toBeInTheDocument();
    expect(api.calls).toHaveLength(0);
    unmount();
    render(
      <AdminCommunityFrame section="events">
        <p>events</p>
      </AdminCommunityFrame>,
    );
    expect(screen.getByText('events')).toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Community sections' })).toBeNull();
  });

  it('a downgraded plan locks the section', () => {
    signIn(['community.posts.view', 'settings.subscription.view'], 'ADMIN');
    setPlan([], [], 'STARTER');
    mockApi({});
    render(
      <AdminCommunityFrame section="posts">
        <p>posts</p>
      </AdminCommunityFrame>,
    );
    expect(screen.queryByText('posts')).toBeNull();
    expect(screen.getByText('Not in your plan')).toBeInTheDocument();
  });

  it('lists through the admin skeleton', async () => {
    const { RestrictionsScreen } = await import('./admin/AdminScreens');
    signIn(['community.posts.view'], 'ADMIN');
    setPlan(COMMUNITY_STANDARD);
    mockApi({
      'GET /community/admin/summary': ok(summaryRaw()),
      'GET /community/moderation/sanctions': ok(pageOf([])),
    });
    render(<RestrictionsScreen />);
    expect(await screen.findByText('No warnings or posting bans.')).toBeInTheDocument();
  });
});

describe('module 26 deep links (spec 10)', () => {
  it('resident: the README template links open their screen, moderation links stay unknown', () => {
    expect(resolveDeepLink('/community/posts/5012').href).toBe('/resident/community/feed/5012');
    expect(resolveDeepLink('/community/posts').href).toBe('/resident/community/feed');
    expect(resolveDeepLink('/community/posts?mine=1').href).toBe('/resident/community/feed?mine=1');
    expect(resolveDeepLink('/community/comments/9001?postId=5012').href).toBe(
      '/resident/community/feed/5012?comment=9001',
    );
    expect(resolveDeepLink('/community/events/220?s=1').href).toBe('/resident/community/events/220');
    expect(resolveDeepLink('/community/listings/4410').href).toBe('/resident/community/marketplace/4410');
    expect(resolveDeepLink('/community/groups/18').href).toBe('/resident/community/groups/18');
    expect(resolveDeepLink('/community/lost-found/640').href).toBe('/resident/community/lost-found/640');
    expect(resolveDeepLink('/community/blocked').href).toBe('/resident/community/blocked');
    expect(resolveDeepLink('/resident/community/posts/5').href).toBe('/resident/community/feed/5');
    expect(resolveDeepLink('/community/events/new').href).toBe('/resident/community/events/new');
    expect(resolveDeepLink('/community/notices/12').href).toBe('/resident/community/notices/12');
    expect(resolveDeepLink('/community/moderation/pending').known).toBe(false);
  });

  it('admin: README admin links open Moderation, Restrictions or the item', () => {
    expect(adminLink('/community/posts/5012')).toBe('/admin/community/posts?open=5012');
    expect(adminLink('/community/moderation')).toBe('/admin/community/moderation');
    expect(adminLink('/community/moderation/reports')).toBe('/admin/community/moderation?tab=reports');
    expect(adminLink('/community/moderation/pending')).toBe('/admin/community/moderation?tab=pending');
    expect(adminLink('/community/moderation/sanctions')).toBe('/admin/community/restrictions');
    expect(adminLink('/community/moderation/users/412')).toBe('/admin/community/restrictions?user=412');
    // resident links that reach an admin (also a resident) still land somewhere useful
    expect(adminLink('/community/listings/4410')).toBe('/admin/community/marketplace?open=4410');
    expect(adminLink('/community/comments/9001?postId=5012')).toBe('/admin/community/moderation');
    // other modules unchanged
    expect(adminLink('/notices/12')).toBe('/admin/notices?open=12');
  });
});
