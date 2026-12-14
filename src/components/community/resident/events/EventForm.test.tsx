import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { UpcomingView } from '@/components/resident/home/cards';
import { err, futureIso, mockApi, ok, resetAll, router, search } from '@/test/helpers';
import {
  COMMUNITY_STANDARD,
  MODERATOR_KEYS,
  RESIDENT_KEYS,
  configRaw,
  eventRaw,
  groupRaw,
  pageOf,
  setPlan,
  signIn,
} from '@/test/communityFixtures';
import { EventEditScreen, EventNewScreen, EventsScreen } from './EventScreens';
import { initialValues, toInput, toPatch, validateEvent, type EventFormValues } from './EventForm';
import { toLocalInput } from './eventUtil';

vi.mock('next/navigation', async () => (await import('@/test/helpers')).navigationMock());

beforeEach(() => {
  resetAll();
  signIn(RESIDENT_KEYS);
  setPlan(COMMUNITY_STANDARD);
});

/** `datetime-local` value `days` from now, whole minutes, society time. */
const local = (days: number, hours = 0) => toLocalInput(futureIso(days * 86400 + hours * 3600));

const base = (over: Partial<EventFormValues> = {}): EventFormValues => ({
  ...initialValues(null, null),
  title: 'Board games night',
  start: local(3),
  end: local(3, 3),
  venueType: 'CUSTOM',
  venueText: 'Lawn behind B wing',
  ...over,
});

describe('validateEvent and the request bodies (8.14, 8.15, BR-26-29 to 34)', () => {
  it('checks title, times, deadline, venue, audience, capacity, guests and fee', () => {
    expect(validateEvent(base(), { publishing: true })).toEqual({});
    const e = validateEvent(
      base({
        title: 'ab',
        start: local(-1),
        deadline: local(4),
        venueType: 'LOCATION',
        venueText: '',
        audience: 'BUILDING',
        capacity: '0',
        maxGuests: '11',
        feeMode: 'PER_HEAD',
        feeRupees: '0.5',
        feeDueDate: '2020-01-01',
      }),
      { publishing: true },
    );
    expect(e).toMatchObject({
      title: 'community.eventForm.err.title',
      start: 'community.eventForm.err.startPast',
      venue: 'community.eventForm.err.location',
      buildingId: 'community.eventForm.err.building',
      capacity: 'community.eventForm.err.capacity',
      maxGuests: 'community.eventForm.err.guests',
      feeRupees: 'community.eventForm.err.fee',
      feeDueDate: 'community.eventForm.err.feeDue',
    });
    expect(validateEvent(base({ end: local(2) }), { publishing: false }).end).toBe(
      'community.eventForm.err.endBefore',
    );
    expect(validateEvent(base({ end: local(18) }), { publishing: false }).end).toBe(
      'community.eventForm.err.endSpan',
    );
    expect(validateEvent(base({ deadline: local(4) }), { publishing: false }).deadline).toBe(
      'community.eventForm.err.deadline',
    );
    // a deadline in the past is refused when it is new or changed, not when it is the saved one
    expect(validateEvent(base({ deadline: local(-1) }), { publishing: false }).deadline).toBe(
      'community.eventForm.err.deadlineInvalid',
    );
    expect(
      validateEvent(base({ deadline: local(-1) }), { publishing: false, initialDeadline: local(-1) })
        .deadline,
    ).toBeUndefined();
    // publishing needs at least 1 hour; a draft may start sooner
    const soon = base({ start: local(0, 0.5), end: local(0, 2) });
    expect(validateEvent(soon, { publishing: true }).start).toBe('community.eventForm.err.startHour');
    expect(validateEvent(soon, { publishing: false }).start).toBeUndefined();
    expect(validateEvent(base({ maxGuests: '2' }), { publishing: false, minGuests: 4 }).maxGuests).toBe(
      'community.eventForm.err.guestsLower',
    );
  });

  it('builds the create body (fee only for creators) and a PATCH with the changed fields only', () => {
    const v = base({ feeMode: 'PER_HEAD', feeRupees: '250', feeDueDate: '2027-01-02', capacity: '50' });
    const resident = toInput(v, false, false);
    expect(resident).not.toHaveProperty('feeMode');
    expect(resident).toMatchObject({ venueType: 'CUSTOM', venueText: 'Lawn behind B wing', capacity: 50 });
    const admin = toInput(v, true, false);
    expect(admin).toMatchObject({ feeMode: 'PER_HEAD', feePerHeadPaise: 25000, feeDueDate: '2027-01-02' });
    const patch = toPatch(resident, { ...resident, title: 'Chess night', audience: 'OWNERS' }, 7);
    expect(patch).toEqual({ version: 7, title: 'Chess night' });
  });
});

describe('Create or propose an event (11.3)', () => {
  it('a resident in approval mode proposes: create the draft, then submit, then open it', async () => {
    const api = mockApi({
      'GET /community/config': ok(configRaw({ canCreateEvents: true, eventsNeedApproval: true })),
      'POST /community/events': ok(eventRaw({ id: 230, status: 'DRAFT', version: 1 })),
      'POST /community/events/230/submit': ok(eventRaw({ id: 230, status: 'PENDING_REVIEW', version: 2 })),
    });
    render(<EventNewScreen />);
    expect(await screen.findByRole('heading', { name: 'Propose event' })).toBeInTheDocument();
    expect(screen.getByText(/The committee reviews your event/)).toBeInTheDocument();
    expect(screen.queryByTestId('fee-fields')).toBeNull();
    fireEvent.change(screen.getByLabelText(/Title/), { target: { value: 'Board games night' } });
    fireEvent.change(screen.getByLabelText(/Category/), { target: { value: 'MEETUP' } });
    fireEvent.change(screen.getByLabelText(/Starts/), { target: { value: local(3) } });
    fireEvent.change(screen.getByLabelText(/Ends/), { target: { value: local(3, 3) } });
    fireEvent.click(screen.getByLabelText('Other'));
    fireEvent.change(screen.getByLabelText(/Where is it\?/), { target: { value: 'Lawn behind B wing' } });
    fireEvent.change(screen.getByLabelText(/Capacity/), { target: { value: '40' } });
    fireEvent.click(screen.getByRole('button', { name: 'Submit for approval' }));
    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/resident/community/events/230'));
    const body = api.last('POST', '/community/events')?.body as Record<string, unknown>;
    expect(body).toMatchObject({
      title: 'Board games night',
      category: 'MEETUP',
      venueType: 'CUSTOM',
      venueText: 'Lawn behind B wing',
      audience: 'ALL',
      capacity: 40,
      maxGuestsPerRsvp: 4,
      allowWaitlist: true,
      rsvpDeadlineAt: null,
    });
    expect(body).not.toHaveProperty('feeMode');
    expect(body.startAt).toMatch(/Z$/);
    expect(api.last('POST', '/community/events/230/submit')?.body).toEqual({ version: 1 });
  });

  it('shows client errors without calling the API', async () => {
    const api = mockApi({ 'GET /community/config': ok(configRaw({ eventsNeedApproval: false })) });
    render(<EventNewScreen />);
    fireEvent.click(await screen.findByRole('button', { name: 'Publish' }));
    expect(await screen.findByText('Enter a title of 3 to 120 characters.')).toBeInTheDocument();
    expect(screen.getByText('Pick the start date and time.')).toBeInTheDocument();
    expect(screen.getByText(/Pick a common area\./)).toBeInTheDocument();
    expect(api.calls.filter(c => c.method === 'POST')).toHaveLength(0);
  });

  it('a committee member publishes at a common area with a per-head fee', async () => {
    signIn([...RESIDENT_KEYS, ...MODERATOR_KEYS]);
    const api = mockApi({
      'GET /community/config': ok(configRaw({ eventsNeedApproval: false })),
      'GET /locations': ok([
        {
          id: 5,
          nodeType: 'BUILDING',
          name: 'Tower A',
          children: [{ id: 12, nodeType: 'SPOT', name: 'Terrace', children: [] }],
        },
      ]),
      'POST /community/events': ok(eventRaw({ id: 231, status: 'DRAFT', version: 1 })),
      'POST /community/events/231/publish': ok(eventRaw({ id: 231, status: 'PUBLISHED', version: 2 })),
    });
    render(<EventNewScreen />);
    fireEvent.change(await screen.findByLabelText(/Title/), { target: { value: 'Diwali Get-together' } });
    fireEvent.change(screen.getByLabelText(/Starts/), { target: { value: local(5) } });
    fireEvent.change(screen.getByLabelText(/Ends/), { target: { value: local(5, 4) } });
    const area = await screen.findByLabelText('Common area', { selector: 'select' });
    expect(within(area).getByRole('option', { name: 'Tower A › Terrace' })).toBeInTheDocument();
    fireEvent.change(area, { target: { value: '12' } });
    const fees = screen.getByTestId('fee-fields');
    fireEvent.change(within(fees).getByLabelText(/Fee type/), { target: { value: 'PER_HEAD' } });
    fireEvent.change(within(fees).getByLabelText(/Amount per head/), { target: { value: '250' } });
    fireEvent.change(within(fees).getByLabelText(/Due date/), { target: { value: local(4).slice(0, 10) } });
    fireEvent.click(screen.getByRole('button', { name: 'Publish' }));
    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/resident/community/events/231'));
    expect(api.last('POST', '/community/events')?.body).toMatchObject({
      venueType: 'LOCATION',
      locationNodeId: 12,
      feeMode: 'PER_HEAD',
      feePerHeadPaise: 25000,
    });
    expect(api.last('POST', '/community/events/231/publish')?.body).toEqual({ version: 1 });
  });

  it('a publish error keeps the draft: the retry publishes it without creating a second one', async () => {
    const api = mockApi({
      'GET /community/config': ok(configRaw({ eventsNeedApproval: false })),
      'POST /community/events': ok(
        eventRaw({
          id: 232,
          status: 'DRAFT',
          version: 1,
          venue: {
            ...eventRaw().venue,
            type: 'CUSTOM',
            venueText: 'Lawn behind B wing',
            bookingId: null,
            amenityName: null,
            bookingStatus: null,
          },
          title: 'Board games night',
          fee: { mode: 'NONE', perHeadPaise: null, dueDate: null, collection: null },
          capacity: null,
          rsvpDeadlineAt: null,
          startAt: new Date(Date.parse(`${local(3)}:00+05:30`)).toISOString(),
          endAt: new Date(Date.parse(`${local(3, 3)}:00+05:30`)).toISOString(),
          category: 'MEETUP',
        }),
      ),
      'POST /community/events/232/publish': [
        err(422, 'EVENT_VENUE_INVALID'),
        ok(eventRaw({ id: 232, version: 2 })),
      ],
    });
    render(<EventNewScreen />);
    fireEvent.change(await screen.findByLabelText(/Title/), { target: { value: 'Board games night' } });
    fireEvent.change(screen.getByLabelText(/Starts/), { target: { value: local(3) } });
    fireEvent.change(screen.getByLabelText(/Ends/), { target: { value: local(3, 3) } });
    fireEvent.click(screen.getByLabelText('Other'));
    fireEvent.change(screen.getByLabelText(/Where is it\?/), { target: { value: 'Lawn behind B wing' } });
    fireEvent.click(screen.getByRole('button', { name: 'Publish' }));
    expect(await screen.findByTestId('event-form-error')).toHaveTextContent('Check the venue.');
    fireEvent.click(screen.getByRole('button', { name: 'Publish' }));
    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/resident/community/events/232'));
    expect(api.calls.filter(c => c.method === 'POST' && c.path === '/community/events')).toHaveLength(1);
    expect(api.calls.filter(c => c.method === 'PATCH')).toHaveLength(0);
  });

  it('EVENT_TIME_INVALID from the API shows under the start time', async () => {
    mockApi({
      'GET /community/config': ok(configRaw({ eventsNeedApproval: false })),
      'POST /community/events': err(422, 'EVENT_TIME_INVALID'),
    });
    render(<EventNewScreen />);
    fireEvent.change(await screen.findByLabelText(/Title/), { target: { value: 'Board games night' } });
    fireEvent.change(screen.getByLabelText(/Starts/), { target: { value: local(3) } });
    fireEvent.change(screen.getByLabelText(/Ends/), { target: { value: local(3, 3) } });
    fireEvent.click(screen.getByLabelText('Other'));
    fireEvent.change(screen.getByLabelText(/Where is it\?/), { target: { value: 'Lawn' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));
    expect(await screen.findAllByText('Check the start and end time.')).toHaveLength(2);
  });

  it('EVENT_TIME_INVALID on rsvpDeadlineAt shows under the RSVP deadline, not the start', async () => {
    mockApi({
      'GET /community/config': ok(configRaw({ eventsNeedApproval: false })),
      'POST /community/events': err(422, 'EVENT_TIME_INVALID', [
        { field: 'rsvpDeadlineAt', message: 'Close RSVP at a time in the future' },
      ]),
    });
    render(<EventNewScreen />);
    fireEvent.change(await screen.findByLabelText(/Title/), { target: { value: 'Board games night' } });
    fireEvent.change(screen.getByLabelText(/Starts/), { target: { value: local(3) } });
    fireEvent.change(screen.getByLabelText(/Ends/), { target: { value: local(3, 3) } });
    fireEvent.change(screen.getByLabelText(/RSVP deadline/), { target: { value: local(1) } });
    fireEvent.click(screen.getByLabelText('Other'));
    fireEvent.change(screen.getByLabelText(/Where is it\?/), { target: { value: 'Lawn' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));
    const msg = 'The RSVP date must be in the future and before the start.';
    expect(await screen.findAllByText(msg)).toHaveLength(2);
    expect(screen.getByLabelText(/RSVP deadline/)).toHaveAccessibleDescription(expect.stringContaining(msg));
    expect(screen.queryByText('Check the start and end time.')).toBeNull();
  });

  it('amenity booking: lists my confirmed bookings and fills the times; group from the link', async () => {
    search.current = new URLSearchParams('groupId=18');
    mockApi({
      'GET /community/config': ok(configRaw({ eventsNeedApproval: false })),
      'GET /me/bookings': ok([
        {
          id: 3301,
          bookingNo: 'BK-3301',
          status: 'CONFIRMED',
          amenityName: 'Clubhouse',
          startAt: '2026-12-24T12:30:00.000Z',
          endAt: '2026-12-24T16:30:00.000Z',
        },
        {
          id: 3302,
          bookingNo: 'BK-3302',
          status: 'PENDING_PAYMENT',
          amenityName: 'Pool',
          startAt: '2026-12-25T12:30:00.000Z',
          endAt: '2026-12-25T13:30:00.000Z',
        },
      ]),
      'GET /community/groups': ok(
        pageOf([
          groupRaw({ myMembership: { id: 90, role: 'ADMIN', status: 'ACTIVE', notifyMuted: false } }),
          groupRaw({ id: 19, name: 'Runners' }),
        ]),
      ),
    });
    render(<EventNewScreen />);
    fireEvent.click(await screen.findByLabelText('Amenity booking'));
    const booking = await screen.findByLabelText(/Your confirmed booking/);
    expect(within(booking).queryByRole('option', { name: /Pool/ })).toBeNull();
    fireEvent.change(booking, { target: { value: '3301' } });
    expect(screen.getByLabelText(/Starts/)).toHaveValue('2026-12-24T18:00');
    expect(screen.getByLabelText(/Ends/)).toHaveValue('2026-12-24T22:00');
    expect(screen.getByLabelText(/Who can see and join/)).toHaveValue('GROUP');
    const group = await screen.findByLabelText(/^Group/);
    // only groups I run
    expect(within(group).getByRole('option', { name: 'Terrace Gardeners' })).toBeInTheDocument();
    expect(within(group).queryByRole('option', { name: 'Runners' })).toBeNull();
    expect(group).toHaveValue('18');
  });

  it('says so when the society does not let the person create events; Starter shows the plan gate', async () => {
    mockApi({ 'GET /community/config': ok(configRaw({ canCreateEvents: false })) });
    const { unmount } = render(<EventNewScreen />);
    expect(await screen.findByText('You cannot create events here')).toBeInTheDocument();
    unmount();
    setPlan([], [], 'STARTER');
    mockApi({ 'GET /community/config': ok(configRaw()), 'GET /community/events': ok(pageOf([])) });
    render(<EventsScreen />);
    expect(await screen.findByText("Not available in your society's plan")).toBeInTheDocument();
  });
});

describe('Edit an event (8.15)', () => {
  it('published: audience fixed, guests raise only, PATCH sends only the changes', async () => {
    const ev = eventRaw({
      organiser: { displayName: 'Arjun M.', unitLabel: 'A-302', isMe: true, former: false },
      startAt: futureIso(6 * 86400),
      endAt: futureIso(6 * 86400 + 3 * 3600),
      rsvpDeadlineAt: null,
    });
    const api = mockApi({
      'GET /community/config': ok(configRaw()),
      'GET /community/events/220': ok(ev),
      'GET /me/bookings': ok([]),
      'PATCH /community/events/220': ok({ ...ev, title: 'Diwali Night', version: 4 }),
    });
    render(<EventEditScreen eventId={220} />);
    const title = await screen.findByLabelText(/Title/);
    expect(title).toHaveValue('Diwali Get-together');
    expect(screen.getByLabelText(/Who can see and join/)).toBeDisabled();
    expect(screen.getByText('Can only go up after publishing.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Save draft' })).toBeNull();
    fireEvent.change(screen.getByLabelText(/Guests per RSVP/), { target: { value: '2' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(await screen.findByText('Guests per RSVP cannot go down after publishing.')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/Guests per RSVP/), { target: { value: '4' } });
    fireEvent.change(title, { target: { value: 'Diwali Night' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/resident/community/events/220'));
    expect(api.last('PATCH', '/community/events/220')?.body).toEqual({ version: 3, title: 'Diwali Night' });
  });

  it('a cancelled event cannot be edited', async () => {
    mockApi({
      'GET /community/config': ok(configRaw()),
      'GET /community/events/220': ok(eventRaw({ status: 'CANCELLED' })),
    });
    render(<EventEditScreen eventId={220} />);
    expect(await screen.findByText('This event can no longer be edited.')).toBeInTheDocument();
  });
});

describe('Home "Upcoming" card (module 25)', () => {
  it('links an EVENT item to the event detail', () => {
    render(
      <UpcomingView
        card={{
          items: [
            {
              type: 'EVENT',
              id: 220,
              title: 'Diwali Get-together',
              startsAt: '2026-12-20T13:30:00.000Z',
              status: null,
            },
          ],
        }}
      />,
    );
    expect(screen.getByRole('link', { name: /Diwali Get-together/ })).toHaveAttribute(
      'href',
      '/resident/community/events/220',
    );
  });
});
