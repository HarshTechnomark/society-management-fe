import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '@/components/ui/Toast';
import { configureFileUploader } from '@/lib/fileUpload';
import { err, mockApi, ok, resetAll, search } from '@/test/helpers';
import {
  COMMUNITY_STANDARD,
  MODERATOR_KEYS,
  eventRaw,
  pageOf,
  postRaw,
  cursorOf,
  setPlan,
  signIn,
  summaryRaw,
} from '@/test/communityFixtures';
import { CommunityTodayCard } from './CommunityTodayCard';
import { buildEventBody } from './EventForm';
import { EventsAdminScreen } from './EventsAdminScreen';
import { SettingsScreen, settingProblem, SETTING_GROUPS } from './SettingsScreen';

vi.mock('next/navigation', async () => (await import('@/test/helpers')).navigationMock());

const wrap = (ui: ReactNode) => render(<ToastProvider>{ui}</ToastProvider>);
const EVENTS_VIEW = ['community.events.view'];

beforeEach(() => {
  resetAll();
  setPlan(COMMUNITY_STANDARD);
});

const attendee = (over: Record<string, unknown> = {}) => ({
  id: 501,
  userId: 77,
  displayName: 'Arjun M.',
  unitLabel: 'A-302',
  status: 'GOING',
  guestCount: 1,
  headCount: 2,
  note: null,
  feeState: 'BILLED',
  feePaise: 50000,
  invoiceId: 9,
  waitlistPosition: null,
  respondedAt: '2026-12-14T08:00:00.000Z',
  ...over,
});

const eventRoutes = (over: Record<string, unknown> = {}) => ({
  'GET /community/admin/summary': ok(summaryRaw()),
  'GET /community/events': ok(
    pageOf([
      eventRaw({ rsvpSummary: { goingHeads: 62, goingRsvps: 30, maybe: 4, waitlistedRsvps: 2 } }),
      eventRaw({ id: 221, title: 'Yoga on the terrace', status: 'PENDING_REVIEW', version: 1 }),
      eventRaw({ id: 222, title: 'Quiz night', status: 'DRAFT', version: 1 }),
    ]),
  ),
  ...over,
});

describe('Events (spec 11.10)', () => {
  it('lists every status with Approve / Reject, Publish, Edit, Cancel and Delete for a full moderator', async () => {
    signIn(MODERATOR_KEYS, 'ADMIN');
    const api = mockApi(
      eventRoutes({
        'POST /community/events/221/approve': ok(eventRaw({ id: 221 })),
        'POST /community/events/222/publish': ok(eventRaw({ id: 222 })),
      }) as never,
    );
    wrap(<EventsAdminScreen />);
    const published = await screen.findByTestId('event-row-220');
    expect(published).toHaveTextContent('62 / 100');
    expect(within(published).getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
    expect(within(published).getByRole('button', { name: 'Edit' })).toBeInTheDocument();
    const proposal = screen.getByTestId('event-row-221');
    fireEvent.click(within(proposal).getByRole('button', { name: 'Approve' }));
    const draft = screen.getByTestId('event-row-222');
    expect(within(draft).getByRole('button', { name: 'Delete' })).toBeInTheDocument();
    fireEvent.click(within(draft).getByRole('button', { name: 'Publish' }));
    await waitFor(() => {
      expect(api.calls.find(c => c.path === '/community/events/221/approve')?.body).toEqual({ version: 1 });
      expect(api.calls.find(c => c.path === '/community/events/222/publish')?.body).toEqual({ version: 1 });
    });
    expect(screen.getByRole('button', { name: 'New event' })).toBeInTheDocument();
  });

  it('cancels with a reason', async () => {
    signIn(MODERATOR_KEYS, 'ADMIN');
    const api = mockApi(
      eventRoutes({ 'POST /community/events/220/cancel': ok(eventRaw({ status: 'CANCELLED' })) }) as never,
    );
    wrap(<EventsAdminScreen />);
    fireEvent.click(
      within(await screen.findByTestId('event-row-220')).getByRole('button', { name: 'Cancel' }),
    );
    const dialog = await screen.findByRole('dialog', { name: 'Cancel "Diwali Get-together"' });
    fireEvent.change(within(dialog).getByLabelText(/Reason/), { target: { value: 'Heavy rain forecast' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel event' }));
    await waitFor(() =>
      expect(api.calls.find(c => c.path === '/community/events/220/cancel')?.body).toEqual({
        version: 3,
        reason: 'Heavy rain forecast',
      }),
    );
  });

  it('view-only (facility manager) sees the list without actions or New event', async () => {
    signIn(EVENTS_VIEW, 'ADMIN');
    mockApi(eventRoutes() as never);
    wrap(<EventsAdminScreen />);
    const row = await screen.findByTestId('event-row-221');
    expect(within(row).queryByRole('button', { name: 'Approve' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'New event' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Cancel' })).toBeNull();
  });

  it('filters by status and switches to the calendar', async () => {
    signIn(MODERATOR_KEYS, 'ADMIN');
    mockApi(eventRoutes() as never);
    wrap(<EventsAdminScreen />);
    await screen.findByTestId('event-row-220');
    fireEvent.change(screen.getByLabelText('Status'), { target: { value: 'DRAFT' } });
    await waitFor(() => {
      const urls = vi
        .mocked(fetch)
        .mock.calls.map(c => String(c[0]))
        .filter(u => u.includes('/community/events?'));
      expect(urls.at(-1)).toContain('status=DRAFT');
      expect(urls.at(-1)).toContain('view=ALL');
    });
    fireEvent.click(screen.getByRole('button', { name: 'Calendar' }));
    expect(await screen.findByTestId('events-calendar')).toBeInTheDocument();
    await waitFor(() => {
      const urls = vi
        .mocked(fetch)
        .mock.calls.map(c => String(c[0]))
        .filter(u => u.includes('/community/events?'));
      expect(urls.at(-1)).toMatch(/from=\d{4}-\d{2}-01/);
    });
  });

  it('drawer from ?open=<id>&tab=attendees: RSVP summary and Cancel RSVP', async () => {
    signIn(MODERATOR_KEYS, 'ADMIN');
    search.current = new URLSearchParams('open=220&tab=attendees');
    const api = mockApi(
      eventRoutes({
        'GET /community/events/220': ok(
          eventRaw({ rsvpSummary: { goingHeads: 62, goingRsvps: 30, maybe: 4, waitlistedRsvps: 2 } }),
        ),
        'GET /community/events/220/rsvps': ok(pageOf([attendee()])),
        'POST /community/events/220/rsvps/501/cancel': ok(attendee({ status: 'CANCELLED' })),
      }) as never,
    );
    wrap(<EventsAdminScreen />);
    expect(await screen.findByTestId('rsvp-summary')).toHaveTextContent('Going (heads)62');
    const table = await screen.findByRole('table', { name: 'Attendees' });
    expect(table).toHaveTextContent('Arjun M.');
    expect(table).toHaveTextContent('₹500');
    fireEvent.click(within(table).getByRole('button', { name: 'Cancel RSVP' }));
    const dialog = await screen.findByRole('dialog', { name: 'Cancel the RSVP of Arjun M.' });
    fireEvent.change(within(dialog).getByLabelText(/Reason/), { target: { value: 'Duplicate booking' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel RSVP' }));
    await waitFor(() =>
      expect(api.calls.find(c => c.path === '/community/events/220/rsvps/501/cancel')?.body).toEqual({
        reason: 'Duplicate booking',
      }),
    );
  });

  it('photos tab lists gallery posts with Hide', async () => {
    signIn(MODERATOR_KEYS, 'ADMIN');
    search.current = new URLSearchParams('open=220&tab=photos');
    mockApi(
      eventRoutes({
        'GET /community/events/220': ok(eventRaw({ status: 'COMPLETED' })),
        'GET /community/events/220/photos': ok(
          cursorOf([postRaw({ id: 7001, kind: 'EVENT_PHOTO', eventId: 220, body: 'Rangoli' })]),
        ),
      }) as never,
    );
    wrap(<EventsAdminScreen />);
    const drawer = await screen.findByTestId('event-drawer');
    expect(await within(drawer).findByText(/Rangoli/)).toBeInTheDocument();
    expect(within(drawer).getByRole('button', { name: 'Hide' })).toBeInTheDocument();
  });

  it('deleting a draft in the drawer closes it without loading the gone event', async () => {
    signIn(MODERATOR_KEYS, 'ADMIN');
    search.current = new URLSearchParams('open=222');
    const api = mockApi(
      eventRoutes({
        'GET /community/events/222': ok(
          eventRaw({ id: 222, title: 'Quiz night', status: 'DRAFT', version: 1 }),
        ),
        'DELETE /community/events/222': { status: 204, data: null },
      }) as never,
    );
    wrap(<EventsAdminScreen />);
    const drawer = await screen.findByTestId('event-drawer');
    fireEvent.click(within(drawer).getByRole('button', { name: 'Delete' }));
    expect(await screen.findByText('Draft deleted')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByTestId('event-drawer')).toBeNull());
    expect(api.calls.filter(c => c.method === 'GET' && c.path === '/community/events/222')).toHaveLength(1);
    expect(screen.queryByText(/no longer available/i)).toBeNull();
  });

  it('creates an official event as a draft and publishes it', async () => {
    signIn(MODERATOR_KEYS, 'ADMIN');
    const api = mockApi(
      eventRoutes({
        'GET /locations': ok([{ id: 12, name: 'Clubhouse', nodeType: 'AREA' }]),
        'GET /buildings': ok([]),
        'GET /community/groups': ok(pageOf([])),
        'GET /payments/collections': ok([]),
        'GET /collections': ok([]),
        'POST /community/events': ok(eventRaw({ id: 230, status: 'DRAFT', version: 1 })),
        'POST /community/events/230/publish': ok(eventRaw({ id: 230, version: 2 })),
      }) as never,
    );
    wrap(<EventsAdminScreen />);
    fireEvent.click(await screen.findByRole('button', { name: 'New event' }));
    const form = await screen.findByTestId('event-form');
    fireEvent.change(within(form).getByLabelText(/Title/), { target: { value: 'Christmas carols' } });
    fireEvent.change(within(form).getByLabelText('Starts'), { target: { value: '2027-12-24T18:00' } });
    fireEvent.change(within(form).getByLabelText('Ends'), { target: { value: '2027-12-24T20:00' } });
    await within(form).findByRole('option', { name: 'Clubhouse' });
    fireEvent.change(within(form).getByLabelText('Location'), { target: { value: '12' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Save and publish' }));
    await waitFor(() => expect(api.calls.some(c => c.path === '/community/events/230/publish')).toBe(true));
    const body = api.calls.find(c => c.method === 'POST' && c.path === '/community/events')?.body as Record<
      string,
      unknown
    >;
    expect(body).toMatchObject({
      title: 'Christmas carols',
      category: 'FESTIVAL',
      startAt: '2027-12-24T12:30:00.000Z',
      endAt: '2027-12-24T14:30:00.000Z',
      venueType: 'LOCATION',
      locationNodeId: 12,
      feeMode: 'NONE',
      audience: 'ALL',
      capacity: null,
    });
  });

  it('a deadline refused by the API (field rsvpDeadlineAt) is shown on RSVP by', async () => {
    signIn(MODERATOR_KEYS, 'ADMIN');
    mockApi(
      eventRoutes({
        'GET /locations': ok([{ id: 12, name: 'Clubhouse', nodeType: 'AREA' }]),
        'GET /buildings': ok([]),
        'GET /community/groups': ok(pageOf([])),
        'GET /payments/collections': ok([]),
        'GET /collections': ok([]),
        'POST /community/events': err(422, 'EVENT_TIME_INVALID', [
          { field: 'rsvpDeadlineAt', message: 'Close RSVP at a time in the future' },
        ]),
      }) as never,
    );
    wrap(<EventsAdminScreen />);
    fireEvent.click(await screen.findByRole('button', { name: 'New event' }));
    const form = await screen.findByTestId('event-form');
    fireEvent.change(within(form).getByLabelText(/Title/), { target: { value: 'Christmas carols' } });
    fireEvent.change(within(form).getByLabelText('Starts'), { target: { value: '2027-12-24T18:00' } });
    fireEvent.change(within(form).getByLabelText('Ends'), { target: { value: '2027-12-24T20:00' } });
    fireEvent.change(within(form).getByLabelText('RSVP by'), { target: { value: '2027-12-20T18:00' } });
    await within(form).findByRole('option', { name: 'Clubhouse' });
    fireEvent.change(within(form).getByLabelText('Location'), { target: { value: '12' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Save as draft' }));
    const msg = 'The RSVP date must be in the future and before the start.';
    expect(await within(form).findByRole('alert')).toHaveTextContent(msg);
    expect(within(form).getByLabelText('RSVP by')).toHaveAccessibleDescription(expect.stringContaining(msg));
    expect(within(form).queryByText('Check the start and end time.')).toBeNull();
  });

  it('adds a cover photo to a new official event', async () => {
    signIn(MODERATOR_KEYS, 'ADMIN');
    configureFileUploader({ upload: vi.fn(async () => ({ fileId: 991 })) });
    const api = mockApi(
      eventRoutes({
        'GET /locations': ok([{ id: 12, name: 'Clubhouse', nodeType: 'AREA' }]),
        'GET /buildings': ok([]),
        'GET /community/groups': ok(pageOf([])),
        'GET /collections': ok([]),
        'POST /community/events': ok(eventRaw({ id: 230, status: 'DRAFT', version: 1 })),
      }) as never,
    );
    try {
      wrap(<EventsAdminScreen />);
      fireEvent.click(await screen.findByRole('button', { name: 'New event' }));
      const form = await screen.findByTestId('event-form');
      expect(within(form).getByText('Cover photo')).toBeInTheDocument();
      fireEvent.change(within(form).getByLabelText(/Title/), { target: { value: 'Christmas carols' } });
      fireEvent.change(within(form).getByLabelText('Starts'), { target: { value: '2027-12-24T18:00' } });
      fireEvent.change(within(form).getByLabelText('Ends'), { target: { value: '2027-12-24T20:00' } });
      await within(form).findByRole('option', { name: 'Clubhouse' });
      fireEvent.change(within(form).getByLabelText('Location'), { target: { value: '12' } });
      const input = within(form)
        .getByTestId('photo-uploader')
        .querySelector('input[type=file]') as HTMLInputElement;
      await act(async () => {
        fireEvent.change(input, { target: { files: [new File(['x'], 'c.jpg', { type: 'image/jpeg' })] } });
      });
      const save = within(form).getByRole('button', { name: 'Save as draft' });
      await waitFor(() => expect(save).not.toBeDisabled());
      fireEvent.click(save);
      await waitFor(() =>
        expect(
          api.calls.find(c => c.method === 'POST' && c.path === '/community/events')?.body,
        ).toMatchObject({
          coverFileId: 991,
        }),
      );
    } finally {
      configureFileUploader(null);
    }
  });

  it('checks the event fields before sending (BR-26-29)', () => {
    const base = {
      title: 'Holi',
      description: '',
      category: 'FESTIVAL' as const,
      start: '2027-03-01T10:00',
      end: '2027-03-01T12:00',
      venueType: 'CUSTOM' as const,
      locationNodeId: '',
      bookingId: '',
      venueText: 'Central lawn',
      audience: 'ALL' as const,
      buildingId: '',
      groupId: '',
      capacity: '',
      maxGuests: '4',
      allowWaitlist: true,
      deadline: '',
      feeMode: 'NONE' as const,
      feeRupees: '',
      feeDueDate: '',
      collectionId: '',
      cover: [] as number[],
    };
    const now = Date.parse('2026-12-14T00:00:00Z');
    expect('body' in buildEventBody(base, now)).toBe(true);
    expect(buildEventBody({ ...base, title: 'Ho' }, now)).toEqual({
      error: expect.stringContaining('3 to 120'),
    });
    expect(buildEventBody({ ...base, end: '2027-03-01T09:00' }, now)).toEqual({
      error: 'The end must be after the start.',
    });
    expect(buildEventBody({ ...base, end: '2027-03-20T09:00' }, now)).toEqual({
      error: 'An event can last at most 14 days.',
    });
    expect(buildEventBody({ ...base, feeMode: 'PER_HEAD', feeRupees: '250' }, now)).toEqual({
      error: 'Choose the fee due date.',
    });
    const fee = buildEventBody(
      { ...base, feeMode: 'PER_HEAD', feeRupees: '250', feeDueDate: '2027-02-28' },
      now,
    );
    expect(fee).toEqual({
      body: expect.objectContaining({ feePerHeadPaise: 25000, feeDueDate: '2027-02-28' }),
    });
    // RSVP deadline: after the start, or in the past when new or changed; a saved past deadline passes
    expect(buildEventBody({ ...base, deadline: '2027-03-02T10:00' }, now)).toEqual({
      error: 'The RSVP deadline must be at or before the start.',
      field: 'deadline',
    });
    expect(buildEventBody({ ...base, deadline: '2026-12-01T10:00' }, now)).toEqual({
      error: 'The RSVP date must be in the future and before the start.',
      field: 'deadline',
    });
    expect('body' in buildEventBody({ ...base, deadline: '2026-12-01T10:00' }, now, '2026-12-01T10:00')).toBe(
      true,
    );
  });
});

const row = (key: string, value: unknown, over: Record<string, unknown> = {}) => ({
  key: `community.${key}`,
  namespace: 'community',
  type:
    typeof value === 'boolean'
      ? 'BOOL'
      : typeof value === 'number'
        ? 'INT'
        : Array.isArray(value)
          ? 'JSON'
          : 'ENUM',
  value,
  default: value,
  isDefault: true,
  version: 1,
  canEdit: true,
  requiresStepUp: false,
  requiresReason: false,
  editVia: 'SETTINGS',
  ...over,
});
const settingsRows = () => [
  row('tenantsCanPost', true),
  row('familyCanPost', true),
  row('postApprovalMode', 'OFF'),
  row('listingApprovalMode', 'OFF'),
  row('residentEventsMode', 'APPROVAL'),
  row('groupCreateMode', 'APPROVAL'),
  row('autoHideReportUnits', 3),
  row('blockedWords', ['lottery']),
  row('maskPhoneNumbers', true),
  row('postsPerHour', 10),
  row('commentsPerHour', 60),
  row('listingsPerDay', 5),
  row('reportsPerDay', 20),
  row('listingExpiryDays', 30),
  row('lostFoundExpiryDays', 60),
  row('eventReminderHours', 24),
  row('eventGalleryDays', 30),
  row('eventChargeHeadKey', null, { type: 'STRING' }),
  row('showFlatLabel', true),
  row('showAttendeesToResidents', false),
];

describe('Settings (spec 11.13)', () => {
  it('saves only the changed keys with their versions', async () => {
    signIn(MODERATOR_KEYS, 'ADMIN');
    const api = mockApi({
      'GET /community/admin/summary': ok(summaryRaw()),
      'GET /society/settings': ok(settingsRows()),
      'GET /billing/charge-heads': ok([{ id: 1, key: 'EVENT_FEE', name: 'Event fees' }]),
      'PATCH /society/settings': ok(settingsRows()),
    });
    wrap(<SettingsScreen />);
    const form = await screen.findByTestId('community-settings');
    fireEvent.change(within(form).getByLabelText('Posts need approval'), {
      target: { value: 'FIRST_POSTS' },
    });
    fireEvent.change(within(form).getByLabelText(/Hide content after reports/), { target: { value: '4' } });
    fireEvent.change(within(form).getByLabelText('Add a word'), { target: { value: 'Jackpot' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Add' }));
    fireEvent.click(within(form).getByRole('button', { name: 'Remove lottery' }));
    await within(form).findByRole('option', { name: 'Event fees (EVENT_FEE)' });
    fireEvent.change(within(form).getByLabelText('Charge head for per-head event fees'), {
      target: { value: 'EVENT_FEE' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save (4)' }));
    await waitFor(() =>
      expect(api.calls.find(c => c.method === 'PATCH')?.body).toEqual({
        changes: [
          { key: 'community.postApprovalMode', value: 'FIRST_POSTS', version: 1 },
          { key: 'community.blockedWords', value: ['jackpot'], version: 1 },
          { key: 'community.autoHideReportUnits', value: 4, version: 1 },
          { key: 'community.eventChargeHeadKey', value: 'EVENT_FEE', version: 1 },
        ],
      }),
    );
  });

  it('blocks out-of-range numbers', async () => {
    signIn(MODERATOR_KEYS, 'ADMIN');
    mockApi({
      'GET /community/admin/summary': ok(summaryRaw()),
      'GET /society/settings': ok(settingsRows()),
      'GET /billing/charge-heads': ok([]),
    });
    wrap(<SettingsScreen />);
    const form = await screen.findByTestId('community-settings');
    fireEvent.change(within(form).getByLabelText(/Hide content after reports/), { target: { value: '11' } });
    expect(await screen.findByText('Enter a whole number from 2 to 10.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save (1)' })).toBeDisabled();
    const words = SETTING_GROUPS.flatMap(g => g.defs).find(d => d.key === 'blockedWords')!;
    expect(settingProblem(words, ['a'])).toBe('Each word has 2 to 30 characters.');
  });

  it('is read-only without community.posts.approve', async () => {
    signIn(['community.posts.view', 'community.posts.edit'], 'ADMIN');
    mockApi({
      'GET /community/admin/summary': ok(summaryRaw()),
      'GET /society/settings': ok(settingsRows()),
      'GET /billing/charge-heads': ok([]),
    });
    wrap(<SettingsScreen />);
    const form = await screen.findByTestId('community-settings');
    expect(within(form).getByLabelText('Posts need approval')).toBeDisabled();
    expect(within(form).queryByLabelText('Add a word')).toBeNull();
    expect(screen.queryByRole('button', { name: /^Save/ })).toBeNull();
    expect(screen.getByText(/You can view these settings/)).toBeInTheDocument();
  });
});

describe('Today card (spec 11.14)', () => {
  it('shows waiting approvals and open reports linking to Moderation', async () => {
    signIn(['community.posts.view'], 'ADMIN');
    mockApi({ 'GET /community/admin/summary': ok(summaryRaw()) });
    render(<CommunityTodayCard />);
    const card = await screen.findByTestId('community-today');
    expect(within(card).getByRole('link', { name: '5 items wait for approval' })).toHaveAttribute(
      'href',
      '/admin/community/moderation?tab=pending',
    );
    expect(within(card).getByRole('link', { name: '4 reported items' })).toHaveAttribute(
      'href',
      '/admin/community/moderation?tab=reports',
    );
    expect(within(card).getByRole('link', { name: '2 active posting bans' })).toBeInTheDocument();
  });

  it('is hidden without the permission or on Starter, and makes no call', () => {
    signIn(['reports.dashboard.view'], 'ADMIN');
    const api = mockApi({});
    const { container, unmount } = render(<CommunityTodayCard />);
    expect(container).toBeEmptyDOMElement();
    unmount();
    signIn(['community.posts.view'], 'ADMIN');
    setPlan([], [], 'STARTER');
    const r = render(<CommunityTodayCard />);
    expect(r.container).toBeEmptyDOMElement();
    expect(api.calls).toHaveLength(0);
  });
});
