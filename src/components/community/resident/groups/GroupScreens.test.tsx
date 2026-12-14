import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '@/components/ui/Toast';
import { err, mockApi, ok, resetAll, router } from '@/test/helpers';
import {
  COMMUNITY_STANDARD,
  RESIDENT_KEYS,
  configRaw,
  cursorOf,
  eventRaw,
  groupRaw,
  memberRaw,
  pageOf,
  postRaw,
  setPlan,
  signIn,
} from '@/test/communityFixtures';
import { GroupDetailScreen, GroupNewScreen, GroupsScreen } from './GroupScreens';

vi.mock('next/navigation', async () => (await import('@/test/helpers')).navigationMock());

beforeEach(() => {
  resetAll();
  signIn(RESIDENT_KEYS);
  setPlan(COMMUNITY_STANDARD);
});

const queries = (api: ReturnType<typeof mockApi>, path: string) =>
  api.fn.mock.calls
    .map(c => new URL(String(c[0])))
    .filter(u => u.pathname === `/api/v1${path}`)
    .map(u => Object.fromEntries(u.searchParams));

/** Sends `GET …/members?status=PENDING` to the `…/members-pending` mock key (mockApi ignores query strings). */
function routePending(api: ReturnType<typeof mockApi>) {
  const base = api.fn.getMockImplementation()!;
  api.fn.mockImplementation(async (url: string, init?: RequestInit) => {
    const u = new URL(url);
    if (u.searchParams.get('status') === 'PENDING') u.pathname = `${u.pathname}-pending`;
    return base(u.toString(), init);
  });
}

const admin = (over: Record<string, unknown> = {}) =>
  groupRaw({ myMembership: { id: 90, role: 'ADMIN', status: 'ACTIVE', notifyMuted: false }, ...over });

describe('GroupsScreen (spec 11.5)', () => {
  it('directory cards with category, Open / Closed, member count and my membership; tabs change the query', async () => {
    const api = mockApi({
      'GET /community/config': ok(configRaw()),
      'GET /community/groups': ok(
        pageOf([
          groupRaw(),
          groupRaw({
            id: 19,
            name: 'Morning walkers',
            joinPolicy: 'OPEN',
            category: 'WELLNESS',
            myMembership: null,
          }),
        ]),
      ),
    });
    render(<GroupsScreen />);
    const cards = await screen.findAllByTestId('group-card');
    expect(cards[0]).toHaveTextContent('Terrace Gardeners');
    expect(cards[0]).toHaveTextContent('Hobby');
    expect(cards[0]).toHaveTextContent('Closed');
    expect(cards[0]).toHaveTextContent('23 members');
    expect(cards[0]).toHaveTextContent('You are a member');
    expect(cards[1]).toHaveTextContent('Open');
    expect(cards[1]).toHaveAttribute('href', '/resident/community/groups/19');
    // APPROVAL mode: the action says "Propose a group"
    expect(screen.getByRole('link', { name: 'Propose a group' })).toHaveAttribute(
      'href',
      '/resident/community/groups/new',
    );
    fireEvent.click(screen.getByRole('button', { name: 'My groups' }));
    fireEvent.change(screen.getByLabelText('Category'), { target: { value: 'SPORTS' } });
    await waitFor(() =>
      expect(queries(api, '/community/groups').at(-1)).toEqual({ mine: 'true', category: 'SPORTS' }),
    );
  });

  it('empty state and no create button when groups cannot be created', async () => {
    mockApi({
      'GET /community/config': ok(configRaw({ canCreateGroups: false })),
      'GET /community/groups': ok(pageOf([])),
    });
    render(<GroupsScreen />);
    expect(await screen.findByText('No groups yet.')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /group/ })).toBeNull();
  });
});

describe('GroupDetailScreen: membership', () => {
  it('OPEN group: Join, then member chip and Leave', async () => {
    const api = mockApi({
      'GET /community/config': ok(configRaw()),
      'GET /community/groups/18': [
        ok(groupRaw({ joinPolicy: 'OPEN', myMembership: null })),
        ok(groupRaw({ joinPolicy: 'OPEN', memberCount: 24 })),
      ],
      'POST /community/groups/18/join': ok({ membership: { id: 90, status: 'ACTIVE', role: 'MEMBER' } }),
    });
    render(<GroupDetailScreen groupId={18} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Join' }));
    await waitFor(() => expect(api.last('POST', '/community/groups/18/join')?.body).toEqual({}));
    expect(await screen.findByText('You are a member')).toBeInTheDocument();
    expect(screen.getByText('24 members')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Leave' })).toBeInTheDocument();
  });

  it('CLOSED group: request to join with a message, then Pending with Cancel request', async () => {
    const api = mockApi({
      'GET /community/config': ok(configRaw()),
      'GET /community/groups/18': [
        ok(groupRaw({ myMembership: { id: 90, role: 'MEMBER', status: 'LEFT', notifyMuted: false } })),
        ok(groupRaw({ myMembership: { id: 90, role: 'MEMBER', status: 'PENDING', notifyMuted: false } })),
        ok(groupRaw({ myMembership: { id: 90, role: 'MEMBER', status: 'LEFT', notifyMuted: false } })),
      ],
      'POST /community/groups/18/join': ok({ membership: { id: 90, status: 'PENDING', role: 'MEMBER' } }),
      'POST /community/groups/18/leave': ok({ membership: { id: 90, status: 'LEFT', role: 'MEMBER' } }),
    });
    render(<GroupDetailScreen groupId={18} />);
    // closed group and not a member: members and posts are hidden
    fireEvent.click(await screen.findByRole('button', { name: 'Members' }));
    expect(screen.getByText('Join this group to see its members and posts.')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Request to join' }));
    fireEvent.change(screen.getByLabelText(/Message to the group admins/), {
      target: { value: 'I grow tulsi' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Send request' }));
    await waitFor(() =>
      expect(api.last('POST', '/community/groups/18/join')?.body).toEqual({ message: 'I grow tulsi' }),
    );
    expect(await screen.findByText('Request pending')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel request' }));
    fireEvent.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: 'Cancel request' }),
    );
    await waitFor(() => expect(api.last('POST', '/community/groups/18/leave')).toBeTruthy());
    expect(await screen.findByRole('button', { name: 'Request to join' })).toBeInTheDocument();
  });

  it('last admin cannot leave (GROUP_LAST_ADMIN shown in the dialog)', async () => {
    mockApi({
      'GET /community/config': ok(configRaw()),
      'GET /community/groups/18': ok(admin()),
      'GET /community/groups/18/members': ok(pageOf([])),
      'POST /community/groups/18/leave': err(409, 'GROUP_LAST_ADMIN'),
    });
    render(<GroupDetailScreen groupId={18} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Leave' }));
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Leave' }));
    expect(await screen.findByText('Make someone else a group admin first.')).toBeInTheDocument();
  });

  it('mute switch uses my own member row version', async () => {
    const api = mockApi({
      'GET /community/config': ok(configRaw()),
      'GET /community/groups/18': ok(groupRaw()),
      'GET /community/groups/18/members': ok(pageOf([memberRaw({ id: 90, notifyMuted: false, version: 7 })])),
      'PATCH /community/groups/18/members/90': ok(memberRaw({ id: 90, notifyMuted: true, version: 8 })),
    });
    render(
      <ToastProvider>
        <GroupDetailScreen groupId={18} />
      </ToastProvider>,
    );
    const sw = await screen.findByRole('switch', { name: 'Mute group notifications' });
    expect(sw).toHaveAttribute('aria-checked', 'false');
    expect(screen.getByTestId('group-mute-state')).toHaveTextContent('On: you get alerts from this group.');
    fireEvent.click(sw);
    await waitFor(() =>
      expect(api.last('PATCH', '/community/groups/18/members/90')?.body).toEqual({
        version: 7,
        notifyMuted: true,
      }),
    );
    await waitFor(() => expect(sw).toHaveAttribute('aria-checked', 'true'));
    expect(await screen.findByText('Group notifications turned off')).toBeInTheDocument();
    expect(screen.getByTestId('group-mute-state')).toHaveTextContent(
      'Off: you get no alerts from this group.',
    );
  });

  it('removed from an OPEN group: a note and Request to join, no Join; archived: read only, no buttons', async () => {
    const api = mockApi({
      'GET /community/config': ok(configRaw()),
      'GET /community/groups/18': ok(
        groupRaw({
          joinPolicy: 'OPEN',
          myMembership: { id: 90, role: 'MEMBER', status: 'REMOVED', notifyMuted: false },
        }),
      ),
      'GET /community/groups/19': ok(groupRaw({ id: 19, status: 'ARCHIVED', myMembership: null })),
      'POST /community/groups/18/join': ok(memberRaw({ id: 90, status: 'PENDING' })),
    });
    const { unmount } = render(
      <ToastProvider>
        <GroupDetailScreen groupId={18} />
      </ToastProvider>,
    );
    expect(await screen.findByText(/You were removed from this group\./)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Join' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Request to join' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: /Send request/ }));
    await waitFor(() => expect(api.last('POST', '/community/groups/18/join')?.body).toEqual({}));
    expect(await screen.findByText('Request sent to the group admins.')).toBeInTheDocument();
    unmount();
    render(<GroupDetailScreen groupId={19} />);
    expect(await screen.findByText('This group is archived. It is read only.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Request to join' })).toBeNull();
  });

  it('pending and rejected groups show the review state; banned residents cannot join', async () => {
    mockApi({
      'GET /community/config': ok(configRaw({ canWrite: false, writeBlockedReason: 'POSTING_RESTRICTED' })),
      'GET /community/groups/18': ok(
        groupRaw({ status: 'REJECTED', reviewNote: 'Use the existing garden group', myMembership: null }),
      ),
      'GET /community/groups/19': ok(groupRaw({ id: 19, joinPolicy: 'OPEN', myMembership: null })),
    });
    const { unmount } = render(<GroupDetailScreen groupId={18} />);
    expect(
      await screen.findByText('The committee did not approve this group: Use the existing garden group'),
    ).toBeInTheDocument();
    unmount();
    render(<GroupDetailScreen groupId={19} />);
    expect(await screen.findByRole('button', { name: 'Join' })).toBeDisabled();
  });
});

describe('GroupDetailScreen: tabs and group admin tools', () => {
  it('members tab: pending requests with approve / reject, make admin and remove with reason and versions', async () => {
    const api = mockApi({
      'GET /community/config': ok(configRaw()),
      'GET /community/groups/18': ok(admin()),
      'GET /community/groups/18/members': ok(
        pageOf([
          memberRaw({ id: 90, displayName: 'Meera K.', role: 'ADMIN', notifyMuted: false }),
          memberRaw({ id: 91, displayName: 'Tara N.', version: 2 }),
        ]),
      ),
      // `?status=PENDING` is routed to this key by `routePending()` below
      'GET /community/groups/18/members-pending': ok(
        pageOf([
          memberRaw({
            id: 95,
            displayName: 'Ravi P.',
            unitLabel: 'C-201',
            status: 'PENDING',
            requestMessage: 'Love plants',
            version: 1,
          }),
        ]),
      ),
      'POST /community/groups/18/members/95/approve': ok(memberRaw({ id: 95, status: 'ACTIVE' })),
      'POST /community/groups/18/members/95/reject': ok(memberRaw({ id: 95, status: 'REJECTED' })),
      'PATCH /community/groups/18/members/91': ok(memberRaw({ id: 91, role: 'ADMIN', version: 3 })),
      'POST /community/groups/18/members/91/remove': ok(memberRaw({ id: 91, status: 'REMOVED' })),
    });
    routePending(api);
    render(<GroupDetailScreen groupId={18} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Members' }));
    const pending = await screen.findByTestId('group-pending');
    expect(pending).toHaveTextContent('Requests to join (1)');
    expect(pending).toHaveTextContent('Ravi P., C-201');
    expect(pending).toHaveTextContent('Love plants');
    const status = queries(api, '/community/groups/18/members').map(q => q.status ?? 'ACTIVE');
    expect(status).toContain('PENDING');

    fireEvent.click(within(pending).getByRole('button', { name: 'Approve' }));
    await waitFor(() =>
      expect(api.last('POST', '/community/groups/18/members/95/approve')?.body).toEqual({ version: 1 }),
    );

    const members = await screen.findByTestId('group-members');
    // my own row (notifyMuted not null) has no tools
    const rows = await within(members).findAllByRole('listitem');
    expect(within(rows[0]).queryByRole('button')).toBeNull();
    expect(rows[0]).toHaveTextContent('Admin');
    fireEvent.click(within(rows[1]).getByRole('button', { name: 'Make admin' }));
    await waitFor(() =>
      expect(api.last('PATCH', '/community/groups/18/members/91')?.body).toEqual({
        version: 2,
        role: 'ADMIN',
      }),
    );

    fireEvent.click(
      (await within(screen.getByTestId('group-members')).findAllByRole('button', { name: 'Remove' }))[0],
    );
    const dialog = await screen.findByRole('dialog');
    const confirm = within(dialog).getByRole('button', { name: 'Remove' });
    fireEvent.change(within(dialog).getByLabelText(/Reason/), { target: { value: 'spam' } });
    expect(confirm).toBeDisabled(); // 5 to 200 characters
    fireEvent.change(within(dialog).getByLabelText(/Reason/), { target: { value: 'Posting ads again' } });
    fireEvent.click(confirm);
    await waitFor(() =>
      expect(api.last('POST', '/community/groups/18/members/91/remove')?.body).toEqual({
        version: 2,
        reason: 'Posting ads again',
      }),
    );

    fireEvent.click(
      within(await screen.findByTestId('group-pending')).getByRole('button', { name: 'Reject' }),
    );
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Reject' }));
    await waitFor(() =>
      expect(api.last('POST', '/community/groups/18/members/95/reject')?.body).toEqual({ version: 1 }),
    );
  });

  it('plain member sees members without tools; Posts tab shows the group feed', async () => {
    const api = mockApi({
      'GET /community/config': ok(configRaw()),
      'GET /community/groups/18': ok(groupRaw()),
      'GET /community/groups/18/members': ok(pageOf([memberRaw({ id: 91 })])),
      'GET /community/posts': ok(
        cursorOf([postRaw({ id: 501, body: 'Seed swap this Sunday', groupId: 18 })]),
      ),
    });
    render(<GroupDetailScreen groupId={18} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Members' }));
    const members = await screen.findByTestId('group-members');
    await waitFor(() => expect(members).toHaveTextContent('Tara N., A-103'));
    expect(within(members).queryByRole('button')).toBeNull();
    expect(screen.queryByTestId('group-pending')).toBeNull();
    expect(screen.queryByTestId('group-admin')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Posts' }));
    expect(screen.getByTestId('group-feed-slot')).toHaveAttribute('data-group-id', '18');
    expect(await screen.findByText('Seed swap this Sunday')).toBeInTheDocument();
    expect(api.calls.some(c => c.method === 'GET' && c.path === '/community/posts')).toBe(true);
  });

  it('events tab lists group events from the events service; admins get a create link', async () => {
    const api = mockApi({
      'GET /community/config': ok(configRaw()),
      'GET /community/groups/18': ok(admin()),
      'GET /community/events': ok(
        pageOf([eventRaw({ id: 301, title: 'Seed swap', groupId: 18, audience: 'GROUP' })]),
      ),
    });
    render(<GroupDetailScreen groupId={18} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Events' }));
    expect(await screen.findByRole('link', { name: /Seed swap/ })).toHaveAttribute(
      'href',
      '/resident/community/events/301',
    );
    expect(queries(api, '/community/events').at(-1)).toEqual({ groupId: '18' });
    expect(screen.getByRole('link', { name: 'Create group event' })).toHaveAttribute(
      'href',
      '/resident/community/events/new?groupId=18',
    );
  });

  it('group admin edits (PATCH with version) and archives ({ version })', async () => {
    const api = mockApi({
      'GET /community/config': ok(configRaw()),
      'GET /community/groups/18': ok(admin()),
      'PATCH /community/groups/18': ok(admin({ name: 'Terrace Gardeners Club', version: 3 })),
      'POST /community/groups/18/archive': ok(admin({ status: 'ARCHIVED', version: 4 })),
    });
    render(<GroupDetailScreen groupId={18} />);
    const tools = await screen.findByTestId('group-admin');
    fireEvent.click(within(tools).getByRole('button', { name: 'Edit' }));
    fireEvent.change(screen.getByLabelText(/Group name/), { target: { value: 'Terrace Gardeners Club' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(api.last('PATCH', '/community/groups/18')?.body).toEqual({
        version: 2,
        name: 'Terrace Gardeners Club',
        description: 'Share seeds, tips and weekend plantation drives.',
        category: 'HOBBY',
        joinPolicy: 'CLOSED',
      }),
    );
    expect(await screen.findByRole('heading', { name: 'Terrace Gardeners Club' })).toBeInTheDocument();
    fireEvent.click(within(screen.getByTestId('group-admin')).getByRole('button', { name: 'Archive' }));
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Archive' }));
    await waitFor(() =>
      expect(api.last('POST', '/community/groups/18/archive')?.body).toEqual({ version: 3 }),
    );
    expect(await screen.findByText('This group is archived. It is read only.')).toBeInTheDocument();
  });
});

describe('GroupNewScreen', () => {
  it('APPROVAL mode: note, "Send for approval", held message after create', async () => {
    const api = mockApi({
      'GET /community/config': ok(configRaw()),
      'POST /community/groups': ok(groupRaw({ id: 40, status: 'PENDING_REVIEW', name: 'Chess club' })),
    });
    render(<GroupNewScreen />);
    expect(
      await screen.findByText('New groups are checked by the committee before they appear.'),
    ).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/Group name/), { target: { value: 'ab' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send for approval' }));
    expect(await screen.findByText('3 to 60 characters.')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/Group name/), { target: { value: 'Chess club' } });
    fireEvent.change(screen.getByLabelText('Category'), { target: { value: 'SPORTS' } });
    fireEvent.click(screen.getByRole('button', { name: 'Closed' }));
    fireEvent.click(screen.getByRole('button', { name: 'Send for approval' }));
    await waitFor(() =>
      expect(api.last('POST', '/community/groups')?.body).toEqual({
        name: 'Chess club',
        description: '',
        category: 'SPORTS',
        joinPolicy: 'CLOSED',
      }),
    );
    expect(await screen.findByTestId('group-held')).toHaveTextContent('Sent to the committee for approval');
  });

  it('OPEN mode goes to the new group; GROUP_NAME_TAKEN is shown', async () => {
    mockApi({
      'GET /community/config': ok(configRaw({ groupsNeedApproval: false })),
      'POST /community/groups': [err(409, 'GROUP_NAME_TAKEN'), ok(groupRaw({ id: 41 }))],
    });
    render(<GroupNewScreen />);
    fireEvent.change(await screen.findByLabelText(/Group name/), { target: { value: 'Terrace Gardeners' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create group' }));
    expect(await screen.findByText('A group with this name already exists.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Create group' }));
    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/resident/community/groups/41'));
  });

  it('not allowed to create groups: a short note instead of the form', async () => {
    mockApi({ 'GET /community/config': ok(configRaw({ canCreateGroups: false })) });
    render(<GroupNewScreen />);
    expect(await screen.findByText('Your society does not allow you to create groups.')).toBeInTheDocument();
    expect(screen.queryByTestId('group-form')).toBeNull();
  });
});
