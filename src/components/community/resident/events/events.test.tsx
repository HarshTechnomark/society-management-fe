import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { configureFileUploader } from '@/lib/fileUpload';
import { err, futureIso, mockApi, ok, resetAll, router } from '@/test/helpers';
import {
  COMMUNITY_STANDARD,
  MODERATOR_KEYS,
  RESIDENT_KEYS,
  configRaw,
  cursorOf,
  eventRaw,
  pageOf,
  postRaw,
  setPlan,
  signIn,
} from '@/test/communityFixtures';
import { EventDetailScreen, EventsScreen } from './EventScreens';
import { rsvpOpen, toLocalInput, fromLocalInput, venueLabel } from './eventUtil';
import { mapEvent } from '@/services/community/mappers';
import { t } from '@/lib/i18n';

vi.mock('next/navigation', async () => (await import('@/test/helpers')).navigationMock());

beforeEach(() => {
  resetAll();
  signIn(RESIDENT_KEYS);
  setPlan(COMMUNITY_STANDARD);
});
afterEach(() => {
  configureFileUploader(null);
  vi.restoreAllMocks();
});

/** An event the caller has not answered yet: per head ₹250, 38 spots, RSVP open for days. */
const fresh = (over: Record<string, unknown> = {}) =>
  eventRaw({
    myRsvp: null,
    startAt: futureIso(6 * 86400),
    endAt: futureIso(6 * 86400 + 3 * 3600),
    rsvpDeadlineAt: futureIso(5 * 86400),
    ...over,
  });

const queryOf = (api: ReturnType<typeof mockApi>, path: string) =>
  api.fn.mock.calls
    .map(c => new URL(String(c[0])))
    .filter(u => u.pathname.endsWith(path))
    .map(u => Object.fromEntries(u.searchParams));

describe('event helpers', () => {
  it('reads and writes society time (IST) for datetime-local inputs', () => {
    expect(toLocalInput('2026-12-20T13:30:00.000Z')).toBe('2026-12-20T19:00');
    expect(fromLocalInput('2026-12-20T19:00')).toBe('2026-12-20T13:30:00.000Z');
    expect(fromLocalInput('nope')).toBe('');
  });

  it('venue line for each venue type and the RSVP window', () => {
    const e = mapEvent(fresh());
    expect(venueLabel(e.venue, t)).toBe('Clubhouse (booked)');
    expect(
      venueLabel({ ...e.venue, type: 'LOCATION', locationName: 'Terrace', venueText: 'Near the tank' }, t),
    ).toBe('Terrace · Near the tank');
    expect(venueLabel({ ...e.venue, type: 'CUSTOM', venueText: 'Lawn behind B wing' }, t)).toBe(
      'Lawn behind B wing',
    );
    expect(rsvpOpen(e)).toBe(true);
    expect(rsvpOpen({ ...e, rsvpDeadlineAt: futureIso(-60) })).toBe(false);
    expect(rsvpOpen({ ...e, status: 'COMPLETED' })).toBe(false);
  });
});

describe('Events list (11.3)', () => {
  it('shows cards with time, venue, going count, fee chip and my RSVP; Create only when allowed', async () => {
    mockApi({
      'GET /community/config': ok(configRaw({ canCreateEvents: true, eventsNeedApproval: false })),
      'GET /community/events': ok(
        pageOf([
          eventRaw(),
          eventRaw({
            id: 221,
            title: 'Yoga on the terrace',
            category: 'WELLNESS',
            capacity: null,
            seatsLeft: null,
            confirmedHeadCount: 12,
            fee: { mode: 'COLLECTION', perHeadPaise: null, dueDate: null, collection: null },
            myRsvp: {
              status: 'WAITLISTED',
              guestCount: 0,
              headCount: 1,
              feeState: 'NONE',
              feePaise: 0,
              waitlistPosition: 3,
            },
          }),
        ]),
      ),
    });
    render(<EventsScreen />);
    const first = await screen.findByTestId('event-card-220');
    expect(within(first).getByText('Diwali Get-together')).toBeInTheDocument();
    expect(within(first).getByText('Clubhouse (booked)')).toBeInTheDocument();
    expect(within(first).getByText('62 of 100 going')).toBeInTheDocument();
    expect(within(first).getByText('₹250 per head')).toBeInTheDocument();
    expect(within(first).getByTestId('my-rsvp-chip')).toHaveTextContent('Going (2 people)');
    expect(first).toHaveAttribute('href', '/resident/community/events/220');
    const second = screen.getByTestId('event-card-221');
    expect(within(second).getByText('12 going')).toBeInTheDocument();
    expect(within(second).getByText('Collection')).toBeInTheDocument();
    expect(within(second).getByTestId('my-rsvp-chip')).toHaveTextContent('Waitlist, position 3');
    expect(screen.getByRole('link', { name: 'Create event' })).toHaveAttribute(
      'href',
      '/resident/community/events/new',
    );
  });

  it('says "Propose event" in approval mode and hides it when the society does not allow it', async () => {
    mockApi({
      'GET /community/config': ok(configRaw({ canCreateEvents: true, eventsNeedApproval: true })),
      'GET /community/events': ok(pageOf([])),
    });
    const { unmount } = render(<EventsScreen />);
    expect(await screen.findByRole('link', { name: 'Propose event' })).toBeInTheDocument();
    unmount();
    resetAll();
    signIn(RESIDENT_KEYS);
    setPlan(COMMUNITY_STANDARD);
    mockApi({
      'GET /community/config': ok(configRaw({ canCreateEvents: false })),
      'GET /community/events': ok(pageOf([])),
    });
    render(<EventsScreen />);
    expect(await screen.findByText('No upcoming events.')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /(Create|Propose) event/ })).toBeNull();
  });

  it('filters by view and category, with an empty line per view, and grows with Show more', async () => {
    const api = mockApi({
      'GET /community/config': ok(configRaw()),
      'GET /community/events': ok(pageOf([eventRaw()], { total: 30 })),
    });
    render(<EventsScreen />);
    await screen.findByTestId('event-card-220');
    expect(queryOf(api, '/community/events')[0]).toMatchObject({ view: 'UPCOMING', page: '1', limit: '20' });
    fireEvent.click(screen.getByRole('button', { name: 'Show more' }));
    await waitFor(() => expect(queryOf(api, '/community/events').at(-1)).toMatchObject({ limit: '40' }));

    mockApi({ 'GET /community/config': ok(configRaw()), 'GET /community/events': ok(pageOf([])) });
    fireEvent.click(screen.getByRole('button', { name: 'My events' }));
    expect(await screen.findByText(/You have no events yet/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'My events' })).toHaveAttribute('aria-pressed', 'true');
    const api2 = mockApi({
      'GET /community/config': ok(configRaw()),
      'GET /community/events': ok(pageOf([])),
    });
    fireEvent.click(screen.getByRole('button', { name: 'Past' }));
    expect(await screen.findByText('No past events.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Sports' }));
    await waitFor(() =>
      expect(queryOf(api2, '/community/events').at(-1)).toMatchObject({ view: 'PAST', category: 'SPORTS' }),
    );
    // pressing the selected category again clears it
    fireEvent.click(screen.getByRole('button', { name: 'Sports' }));
    await waitFor(() => expect(queryOf(api2, '/community/events').at(-1)?.category).toBeUndefined());
    expect(screen.getByRole('button', { name: 'Sports' })).toHaveAttribute('aria-pressed', 'false');
  });

  it('shows the error with Retry', async () => {
    mockApi({
      'GET /community/config': ok(configRaw()),
      'GET /community/events': [err(500, 'INTERNAL'), ok(pageOf([eventRaw()]))],
    });
    render(<EventsScreen />);
    fireEvent.click(await screen.findByRole('button', { name: 'Retry' }));
    expect(await screen.findByTestId('event-card-220')).toBeInTheDocument();
  });
});

describe('Event detail (11.3)', () => {
  it('shows venue, audience, spots, deadline, organiser and the per-head fee card', async () => {
    mockApi({
      'GET /community/config': ok(configRaw()),
      'GET /community/events/220': ok(
        fresh({
          description: 'Rangoli and snacks.',
          attendees: [{ displayName: 'Priya S.', unitLabel: 'A-101' }],
        }),
      ),
    });
    render(<EventDetailScreen eventId={220} />);
    expect(await screen.findByText('Diwali Get-together')).toBeInTheDocument();
    expect(screen.getByText('Rangoli and snacks.')).toBeInTheDocument();
    expect(screen.getByTestId('event-venue')).toHaveTextContent('Clubhouse (booked)');
    // only the organiser gets the booking link
    expect(screen.queryByRole('link', { name: 'Open booking' })).toBeNull();
    expect(screen.getByTestId('event-audience')).toHaveTextContent('Everyone in the society');
    expect(screen.getByTestId('event-spots')).toHaveTextContent('38 spots left · 62 of 100 going');
    expect(screen.getByText('Meera K., C-701')).toBeInTheDocument();
    expect(screen.getByTestId('fee-card')).toHaveTextContent('₹250 per head');
    expect(screen.getByTestId('fee-card')).toHaveTextContent(/Billed to your flat when you say Going\. Due/);
    expect(screen.getByTestId('event-attendees')).toHaveTextContent("Who's going (1)");
    expect(screen.getByTestId('event-attendees')).toHaveTextContent('Priya S., A-101');
    expect(screen.queryByTestId('event-manage')).toBeNull();
  });

  it('collection fee: card with progress and the module 12 Pay page', async () => {
    mockApi({
      'GET /community/config': ok(configRaw()),
      'GET /community/events/220': ok(
        fresh({
          fee: {
            mode: 'COLLECTION',
            perHeadPaise: null,
            dueDate: null,
            collection: {
              id: 9,
              title: 'Diwali fund',
              targetPaise: 1000000,
              collectedPaise: 250000,
              status: 'PUBLISHED',
            },
          },
        }),
      ),
    });
    render(<EventDetailScreen eventId={220} />);
    const card = await screen.findByTestId('fee-card');
    expect(card).toHaveTextContent('Diwali fund');
    expect(card).toHaveTextContent('₹2,500 of ₹10,000 raised');
    expect(within(card).getByRole('progressbar')).toHaveAttribute('aria-valuenow', '25');
    expect(within(card).getByRole('link', { name: 'Pay' })).toHaveAttribute(
      'href',
      '/resident/pay/collections/9',
    );
  });

  it('cancelled: banner with the reason; no RSVP panel', async () => {
    mockApi({
      'GET /community/config': ok(configRaw()),
      'GET /community/events/220': ok(
        fresh({
          status: 'CANCELLED',
          cancelReason: 'Heavy rain expected',
          myRsvp: {
            status: 'CANCELLED',
            guestCount: 1,
            headCount: 2,
            feeState: 'CANCELLED',
            feePaise: 50000,
            waitlistPosition: null,
          },
        }),
      ),
    });
    render(<EventDetailScreen eventId={220} />);
    const banner = await screen.findByTestId('event-cancelled');
    expect(banner).toHaveTextContent('This event was cancelled. Reason: Heavy rain expected');
    expect(banner).toHaveTextContent('Your fee is cancelled, or credited if already paid.');
    expect(screen.queryByTestId('rsvp-panel')).toBeNull();
  });

  it('404 shows "no longer available"; 402 shows the plan message', async () => {
    mockApi({
      'GET /community/config': ok(configRaw()),
      'GET /community/events/220': err(404, 'NOT_FOUND'),
    });
    const { unmount } = render(<EventDetailScreen eventId={220} />);
    expect(await screen.findByRole('alert')).toHaveTextContent(/no longer available/i);
    unmount();
    mockApi({
      'GET /community/config': ok(configRaw()),
      'GET /community/events/220': err(402, 'FEATURE_NOT_IN_PLAN'),
    });
    render(<EventDetailScreen eventId={220} />);
    expect(await screen.findByRole('alert')).toHaveTextContent(/plan/i);
    expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument();
  });

  it('refreshes every 30 s quietly and tells a waitlisted person they were promoted', async () => {
    const spy = vi.spyOn(window, 'setInterval');
    const waiting = {
      status: 'WAITLISTED',
      guestCount: 0,
      headCount: 1,
      feeState: 'NONE',
      feePaise: 0,
      waitlistPosition: 1,
    };
    const going = {
      ...waiting,
      status: 'GOING',
      waitlistPosition: null,
      feeState: 'BILLED',
      feePaise: 25000,
    };
    const api = mockApi({
      'GET /community/config': ok(configRaw()),
      'GET /community/events/220': [ok(fresh({ myRsvp: waiting })), ok(fresh({ myRsvp: going }))],
    });
    render(<EventDetailScreen eventId={220} />);
    expect(await screen.findByTestId('rsvp-current')).toHaveTextContent('Waitlist, position 1');
    expect(screen.getByText(/You are number 1 on the waitlist/)).toBeInTheDocument();
    const poll = spy.mock.calls.find(c => c[1] === 30_000)?.[0] as () => void;
    expect(poll).toBeTypeOf('function');
    await act(async () => poll());
    expect(await screen.findByTestId('rsvp-promoted')).toHaveTextContent('a spot opened');
    expect(screen.getByTestId('rsvp-current')).toHaveTextContent('Going (1 person)');
    const pollCall = api.fn.mock.calls.at(-1)!;
    expect(new Headers((pollCall[1] as RequestInit).headers).get('X-User-Activity')).toBe('0');
  });
});

describe('RSVP panel (8.17, BR-26-31 to 36)', () => {
  it('per head: confirms "2 heads × ₹250 = ₹500" before Going, then shows the bill', async () => {
    const api = mockApi({
      'GET /community/config': ok(configRaw()),
      'GET /community/events/220': ok(fresh()),
      'PUT /community/events/220/rsvp': ok({
        eventId: 220,
        status: 'GOING',
        guestCount: 1,
        headCount: 2,
        feeState: 'BILLED',
        feePaise: 50000,
        invoiceId: 7712,
        waitlistPosition: null,
        confirmedHeadCount: 64,
        seatsLeft: 36,
      }),
    });
    render(<EventDetailScreen eventId={220} />);
    await screen.findByTestId('rsvp-panel');
    fireEvent.click(screen.getByRole('button', { name: 'One guest more' }));
    expect(screen.getByTestId('guest-count')).toHaveTextContent('1');
    expect(screen.getByTestId('rsvp-fee-line')).toHaveTextContent('2 heads × ₹250 = ₹500, billed to Flat 41');
    fireEvent.click(screen.getByRole('button', { name: 'Going' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByTestId('fee-confirm-text')).toHaveTextContent('2 heads × ₹250 = ₹500');
    expect(api.last('PUT', '/community/events/220/rsvp')).toBeUndefined();
    fireEvent.click(within(dialog).getByRole('button', { name: "Yes, I'm going" }));
    const note = await screen.findByTestId('rsvp-result');
    expect(note).toHaveTextContent("You're going (2 people). ₹500 is billed to your flat.");
    expect(within(note).getByRole('link', { name: 'View bill' })).toHaveAttribute(
      'href',
      '/resident/pay/invoices/7712',
    );
    expect(api.last('PUT', '/community/events/220/rsvp')?.body).toEqual({ status: 'GOING', guestCount: 1 });
    const put = api.fn.mock.calls.find(c => (c[1] as RequestInit)?.method === 'PUT')!;
    expect(new Headers((put[1] as RequestInit).headers).get('Idempotency-Key')).toBeTruthy();
  });

  it('a full event puts me on the waitlist with my position', async () => {
    mockApi({
      'GET /community/config': ok(configRaw()),
      'GET /community/events/220': ok(
        fresh({ fee: { mode: 'NONE', perHeadPaise: null, dueDate: null, collection: null }, seatsLeft: 2 }),
      ),
      'PUT /community/events/220/rsvp': ok({
        eventId: 220,
        status: 'WAITLISTED',
        guestCount: 3,
        headCount: 4,
        feeState: 'NONE',
        feePaise: 0,
        invoiceId: null,
        waitlistPosition: 2,
        confirmedHeadCount: 98,
        seatsLeft: 2,
      }),
    });
    render(<EventDetailScreen eventId={220} />);
    await screen.findByTestId('rsvp-panel');
    for (let i = 0; i < 6; i++) fireEvent.click(screen.getByRole('button', { name: 'One guest more' }));
    // bounded by maxGuestsPerRsvp (4)
    expect(screen.getByTestId('guest-count')).toHaveTextContent('4');
    expect(screen.getByRole('button', { name: 'One guest more' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'One guest less' }));
    expect(screen.getByText('Not enough spots left. You will join the waitlist.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Going' }));
    expect(await screen.findByTestId('rsvp-result')).toHaveTextContent(
      'The event is full. You are number 2 on the waitlist.',
    );
  });

  it('shows EVENT_FULL and reloads the config on COMMUNITY_NO_UNIT', async () => {
    const api = mockApi({
      'GET /community/config': ok(configRaw()),
      'GET /community/events/220': ok(
        fresh({ fee: { mode: 'NONE', perHeadPaise: null, dueDate: null, collection: null } }),
      ),
      'PUT /community/events/220/rsvp': [err(409, 'EVENT_FULL'), err(403, 'COMMUNITY_NO_UNIT')],
    });
    render(<EventDetailScreen eventId={220} />);
    await screen.findByTestId('rsvp-panel');
    fireEvent.click(screen.getByRole('button', { name: 'Maybe' }));
    expect(await screen.findByTestId('rsvp-error')).toHaveTextContent('This event is full.');
    fireEvent.click(screen.getByRole('button', { name: 'Maybe' }));
    await waitFor(() => expect(api.calls.filter(c => c.path === '/community/config')).toHaveLength(2));
    expect(screen.getByTestId('rsvp-error')).not.toHaveTextContent('This event is full.');
  });

  it('billed RSVP: guests locked, cancelling asks first and mentions the bill', async () => {
    const api = mockApi({
      'GET /community/config': ok(configRaw()),
      'GET /community/events/220': ok(
        fresh({
          myRsvp: {
            status: 'GOING',
            guestCount: 1,
            headCount: 2,
            feeState: 'BILLED',
            feePaise: 50000,
            waitlistPosition: null,
            invoiceId: 7712,
          },
        }),
      ),
      'PUT /community/events/220/rsvp': ok({
        eventId: 220,
        status: 'NOT_GOING',
        guestCount: 0,
        headCount: 0,
        feeState: 'CANCELLED',
        feePaise: 50000,
        invoiceId: 7712,
        waitlistPosition: null,
        confirmedHeadCount: 60,
        seatsLeft: 40,
      }),
      'GET /me/invoices/7712': ok({ id: 7712, status: 'ISSUED' }),
    });
    render(<EventDetailScreen eventId={220} />);
    await screen.findByTestId('rsvp-panel');
    expect(screen.getByRole('button', { name: 'One guest more' })).toBeDisabled();
    expect(screen.getByText(/guests cannot change/)).toBeInTheDocument();
    expect(screen.getByTestId('rsvp-billed')).toHaveTextContent('₹500 billed to your flat.');
    expect(
      within(screen.getByTestId('rsvp-billed')).getByRole('link', { name: 'View bill' }),
    ).toHaveAttribute('href', '/resident/pay/invoices/7712');
    fireEvent.click(screen.getByRole('button', { name: 'Not going' }));
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent('The ₹500 bill is cancelled, or credited in full if already paid.');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel RSVP' }));
    await waitFor(() =>
      expect(api.last('PUT', '/community/events/220/rsvp')?.body).toEqual({ status: 'NOT_GOING' }),
    );
  });

  it('a paid per-head bill says paid, not billed to your flat', async () => {
    mockApi({
      'GET /community/config': ok(configRaw()),
      'GET /community/events/220': ok(
        fresh({
          myRsvp: {
            status: 'GOING',
            guestCount: 0,
            headCount: 1,
            feeState: 'BILLED',
            feePaise: 10000,
            waitlistPosition: null,
            invoiceId: 7712,
          },
        }),
      ),
      'GET /me/invoices/7712': ok({ id: 7712, status: 'PAID' }),
    });
    render(<EventDetailScreen eventId={220} />);
    await waitFor(() => expect(screen.getByTestId('rsvp-billed')).toHaveTextContent('₹100 paid. Thank you.'));
    expect(screen.getByTestId('rsvp-billed')).not.toHaveTextContent('billed to your flat');
  });

  it('keeps the billed text when the bill cannot be read', async () => {
    const api = mockApi({
      'GET /community/config': ok(configRaw()),
      'GET /community/events/220': ok(
        fresh({
          myRsvp: {
            status: 'GOING',
            guestCount: 0,
            headCount: 1,
            feeState: 'BILLED',
            feePaise: 10000,
            waitlistPosition: null,
            invoiceId: 7712,
          },
        }),
      ),
      'GET /me/invoices/7712': err(403, 'FORBIDDEN'),
    });
    render(<EventDetailScreen eventId={220} />);
    await waitFor(() => expect(api.calls.some(c => c.path === '/me/invoices/7712')).toBe(true));
    expect(screen.getByTestId('rsvp-billed')).toHaveTextContent('₹100 billed to your flat.');
  });

  it('after the deadline RSVP is closed; while banned only Not going works', async () => {
    mockApi({
      'GET /community/config': ok(configRaw()),
      'GET /community/events/220': ok(fresh({ rsvpDeadlineAt: futureIso(-3600) })),
    });
    const { unmount } = render(<EventDetailScreen eventId={220} />);
    expect(await screen.findByTestId('rsvp-closed')).toHaveTextContent('RSVP has closed for this event.');
    expect(screen.queryByRole('button', { name: 'Going' })).toBeNull();
    unmount();
    resetAll();
    signIn(RESIDENT_KEYS);
    setPlan(COMMUNITY_STANDARD);
    mockApi({
      'GET /community/config': ok(
        configRaw({ canWrite: false, writeBlockedReason: 'POSTING_RESTRICTED', banEndsAt: futureIso(86400) }),
      ),
      'GET /community/events/220': ok(fresh()),
    });
    render(<EventDetailScreen eventId={220} />);
    await screen.findByTestId('rsvp-panel');
    await waitFor(() => expect(screen.getByRole('button', { name: 'Going' })).toBeDisabled());
    expect(screen.getByRole('button', { name: 'Maybe' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Not going' })).toBeEnabled();
    expect(screen.getByTestId('community-write-blocked')).toHaveTextContent(
      /You can read but not post until/,
    );
  });

  it('two flats: picks the flat to bill', async () => {
    const api = mockApi({
      'GET /community/config': ok(configRaw({ unitIds: [41, 42], defaultUnitId: 41 })),
      'GET /community/events/220': ok(
        fresh({ fee: { mode: 'NONE', perHeadPaise: null, dueDate: null, collection: null } }),
      ),
      'PUT /community/events/220/rsvp': ok({
        eventId: 220,
        status: 'MAYBE',
        guestCount: 0,
        headCount: 1,
        feeState: 'NONE',
        feePaise: 0,
        invoiceId: null,
        waitlistPosition: null,
        confirmedHeadCount: 62,
        seatsLeft: 38,
      }),
    });
    render(<EventDetailScreen eventId={220} />);
    fireEvent.change(await screen.findByLabelText('Flat'), { target: { value: '42' } });
    fireEvent.click(screen.getByRole('button', { name: 'Maybe' }));
    expect(await screen.findByTestId('rsvp-result')).toHaveTextContent('Saved as maybe.');
    expect(api.last('PUT', '/community/events/220/rsvp')?.body).toEqual({ status: 'MAYBE', unitId: 42 });
  });
});

describe('Organiser Manage (6.3, 8.16, 8.18)', () => {
  const mine = (over: Record<string, unknown> = {}) =>
    fresh({
      organiser: { displayName: 'Arjun M.', unitLabel: 'A-302', isMe: true, former: false },
      rsvpSummary: { goingHeads: 62, goingRsvps: 30, maybe: 4, waitlistedRsvps: 2 },
      ...over,
    });

  it('draft sent back: shows the note and Publish (or Submit for approval in approval mode)', async () => {
    const api = mockApi({
      'GET /community/config': ok(configRaw({ eventsNeedApproval: true })),
      'GET /community/events/220': ok(mine({ status: 'DRAFT', reviewNote: 'Add the time please' })),
      'POST /community/events/220/submit': ok(mine({ status: 'PENDING_REVIEW', version: 4 })),
    });
    render(<EventDetailScreen eventId={220} />);
    expect(await screen.findByTestId('event-draft')).toHaveTextContent(
      'The committee sent it back: Add the time please',
    );
    const manage = screen.getByTestId('event-manage');
    expect(within(manage).getByRole('link', { name: 'Edit' })).toHaveAttribute(
      'href',
      '/resident/community/events/220/edit',
    );
    await waitFor(() =>
      expect(within(manage).getByRole('button', { name: 'Submit for approval' })).toBeInTheDocument(),
    );
    fireEvent.click(within(manage).getByRole('button', { name: 'Submit for approval' }));
    expect(await screen.findByText(/Waiting for committee approval/)).toBeInTheDocument();
    expect(api.last('POST', '/community/events/220/submit')?.body).toEqual({ version: 3 });
  });

  it('pending proposal: Withdraw to edit goes back to draft and opens the form', async () => {
    const api = mockApi({
      'GET /community/config': ok(configRaw({ eventsNeedApproval: true })),
      'GET /community/events/220': ok(mine({ status: 'PENDING_REVIEW' })),
      'POST /community/events/220/withdraw': ok(mine({ status: 'DRAFT', version: 4 })),
    });
    render(<EventDetailScreen eventId={220} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Withdraw to edit' }));
    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/resident/community/events/220/edit'));
    expect(api.last('POST', '/community/events/220/withdraw')?.body).toEqual({ version: 3 });
    expect(screen.queryByRole('link', { name: 'Edit' })).toBeInTheDocument();
  });

  it('published: cancel with a reason (5 to 300), summary and the booking link', async () => {
    const api = mockApi({
      'GET /community/config': ok(configRaw()),
      'GET /community/events/220': ok(mine()),
      'POST /community/events/220/cancel': ok(
        mine({ status: 'CANCELLED', cancelReason: 'Rain forecast', version: 4 }),
      ),
    });
    render(<EventDetailScreen eventId={220} />);
    expect(await screen.findByTestId('rsvp-summary')).toHaveTextContent(
      '62 people going in 30 RSVPs, 4 maybe, 2 on the waitlist',
    );
    expect(screen.getByRole('link', { name: 'Open booking' })).toHaveAttribute(
      'href',
      '/resident/community/bookings/3301',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Cancel event' }));
    const dialog = await screen.findByRole('dialog');
    const confirm = within(dialog).getByRole('button', { name: 'Cancel event' });
    fireEvent.change(within(dialog).getByLabelText('Reason'), { target: { value: 'Rain' } });
    expect(confirm).toBeDisabled();
    fireEvent.change(within(dialog).getByLabelText('Reason'), { target: { value: ' Rain forecast ' } });
    fireEvent.click(confirm);
    expect(await screen.findByTestId('event-cancelled')).toHaveTextContent('Reason: Rain forecast');
    expect(api.last('POST', '/community/events/220/cancel')?.body).toEqual({
      version: 3,
      reason: 'Rain forecast',
    });
  });

  it('venue problem warning when the linked booking is no longer confirmed', async () => {
    mockApi({
      'GET /community/config': ok(configRaw()),
      'GET /community/events/220': ok(mine({ venue: { ...eventRaw().venue, bookingStatus: 'CANCELLED' } })),
    });
    render(<EventDetailScreen eventId={220} />);
    expect(await screen.findByText(/no longer confirmed \(CANCELLED\)/)).toBeInTheDocument();
  });

  it('attendees drawer: lists by status and removes an RSVP with a reason', async () => {
    const attendee = {
      id: 9,
      userId: 412,
      displayName: 'Priya S.',
      unitLabel: 'A-101',
      status: 'GOING',
      guestCount: 1,
      headCount: 2,
      note: null,
      feeState: 'BILLED',
      feePaise: 50000,
      invoiceId: 7712,
      waitlistPosition: null,
      respondedAt: '2026-12-10T10:00:00.000Z',
    };
    const api = mockApi({
      'GET /community/config': ok(configRaw()),
      'GET /community/events/220': ok(mine()),
      'GET /community/events/220/rsvps': ok(pageOf([attendee])),
      'POST /community/events/220/rsvps/9/cancel': ok({ ...attendee, status: 'CANCELLED' }),
    });
    render(<EventDetailScreen eventId={220} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Attendees' }));
    const drawer = await screen.findByRole('dialog', { name: 'Attendees' });
    const list = await within(drawer).findByTestId('attendee-list');
    expect(list).toHaveTextContent('Priya S., A-101');
    expect(list).toHaveTextContent('2 people');
    expect(queryOf(api, '/community/events/220/rsvps')[0]).toMatchObject({
      status: 'GOING',
      sortBy: 'respondedAt',
    });
    fireEvent.click(within(drawer).getByRole('button', { name: 'Waitlisted' }));
    await waitFor(() =>
      expect(queryOf(api, '/community/events/220/rsvps').at(-1)).toMatchObject({
        status: 'WAITLISTED',
        sortBy: 'waitlistedAt',
      }),
    );
    fireEvent.click(within(drawer).getByRole('button', { name: 'Going' }));
    fireEvent.click(
      await within(await within(drawer).findByTestId('attendee-list')).findByRole('button', {
        name: 'Remove',
      }),
    );
    const dialog = await screen.findByRole('dialog', { name: 'Remove Priya S.?' });
    fireEvent.change(within(dialog).getByLabelText('Reason'), { target: { value: 'Duplicate booking' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Remove' }));
    await waitFor(() =>
      expect(api.last('POST', '/community/events/220/rsvps/9/cancel')?.body).toEqual({
        reason: 'Duplicate booking',
      }),
    );
  });

  it('delete draft goes back to the list', async () => {
    const api = mockApi({
      'GET /community/config': ok(configRaw()),
      'GET /community/events/220': ok(mine({ status: 'DRAFT' })),
      'DELETE /community/events/220': ok(null),
    });
    render(<EventDetailScreen eventId={220} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Delete draft' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete draft' }));
    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/resident/community/events'));
    expect(api.last('DELETE', '/community/events/220')).toBeTruthy();
  });

  it('an event admin (not organiser) sees Attendees and Cancel but not Publish', async () => {
    signIn([...RESIDENT_KEYS, ...MODERATOR_KEYS]);
    mockApi({
      'GET /community/config': ok(configRaw()),
      'GET /community/events/220': ok(fresh()),
    });
    render(<EventDetailScreen eventId={220} />);
    const manage = await screen.findByTestId('event-manage');
    expect(within(manage).getByRole('button', { name: 'Attendees' })).toBeInTheDocument();
    expect(within(manage).getByRole('button', { name: 'Cancel event' })).toBeInTheDocument();
    expect(within(manage).queryByRole('button', { name: 'Publish' })).toBeNull();
  });
});

describe('Gallery (8.19, BR-26-40)', () => {
  const done = (over: Record<string, unknown> = {}) =>
    eventRaw({
      status: 'COMPLETED',
      galleryOpen: true,
      startAt: futureIso(-3 * 86400),
      endAt: futureIso(-3 * 86400 + 3600),
      ...over,
    });

  it('after the event: photos newest first, Add photos for people who went, held note', async () => {
    const upload = vi.fn().mockResolvedValue({ fileId: 77 });
    configureFileUploader({ upload });
    const photoPost = postRaw({
      id: 7001,
      kind: 'EVENT_PHOTO',
      eventId: 220,
      body: 'Lights!',
      category: 'GENERAL',
    });
    const api = mockApi({
      'GET /community/config': ok(configRaw()),
      'GET /community/events/220': ok(done()),
      'GET /community/events/220/photos': ok(cursorOf([photoPost], 'c2')),
      'POST /community/events/220/photos': ok({
        ...photoPost,
        id: 7002,
        status: 'PENDING_REVIEW',
        held: true,
      }),
    });
    render(<EventDetailScreen eventId={220} />);
    expect(await screen.findByText('This event has ended.')).toBeInTheDocument();
    const list = await screen.findByTestId('gallery-list');
    expect(list).toHaveTextContent('Lights!');
    expect(screen.queryByTestId('rsvp-panel')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Add photos' }));
    const dialog = await screen.findByRole('dialog', { name: 'Add photos' });
    const send = within(dialog).getByRole('button', { name: 'Add' });
    expect(send).toBeDisabled();
    const input = dialog.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File(['x'], 'diya.jpg', { type: 'image/jpeg' });
    await act(async () => {
      fireEvent.change(input, { target: { files: [file] } });
    });
    await waitFor(() => expect(send).toBeEnabled());
    fireEvent.change(within(dialog).getByLabelText('Caption (optional)'), { target: { value: 'Rangoli' } });
    fireEvent.click(send);
    expect(await screen.findByTestId('gallery-held')).toHaveTextContent('show once a moderator approves');
    expect(api.last('POST', '/community/events/220/photos')?.body).toEqual({
      photoFileIds: [77],
      caption: 'Rangoli',
    });
    expect(upload).toHaveBeenCalledWith(file, 'COMMUNITY_PHOTO');
  });

  it('no Add photos for someone who did not go; gallery closed note; hidden without the plan key', async () => {
    mockApi({
      'GET /community/config': ok(configRaw()),
      'GET /community/events/220': ok(done({ myRsvp: null, galleryOpen: false })),
      'GET /community/events/220/photos': ok(cursorOf([])),
    });
    const { unmount } = render(<EventDetailScreen eventId={220} />);
    expect(await screen.findByText('No photos yet.')).toBeInTheDocument();
    expect(screen.getByText('New photos can no longer be added.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Add photos' })).toBeNull();
    unmount();
    setPlan(COMMUNITY_STANDARD.filter(k => k !== 'community.photo_gallery'));
    render(<EventDetailScreen eventId={220} />);
    await screen.findByTestId('event-detail');
    expect(screen.queryByTestId('event-gallery')).toBeNull();
  });

  it('EVENT_GALLERY_CLOSED from the API is shown in the dialog', async () => {
    configureFileUploader({ upload: vi.fn().mockResolvedValue({ fileId: 78 }) });
    mockApi({
      'GET /community/config': ok(configRaw()),
      'GET /community/events/220': ok(done()),
      'GET /community/events/220/photos': ok(cursorOf([])),
      'POST /community/events/220/photos': err(409, 'EVENT_GALLERY_CLOSED'),
    });
    render(<EventDetailScreen eventId={220} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Add photos' }));
    const dialog = await screen.findByRole('dialog', { name: 'Add photos' });
    await act(async () => {
      fireEvent.change(dialog.querySelector('input[type="file"]')!, {
        target: { files: [new File(['x'], 'a.png', { type: 'image/png' })] },
      });
    });
    const send = within(dialog).getByRole('button', { name: 'Add' });
    await waitFor(() => expect(send).toBeEnabled());
    fireEvent.click(send);
    expect(await within(dialog).findByTestId('gallery-error')).toHaveTextContent(
      'The photo gallery is closed.',
    );
  });
});
