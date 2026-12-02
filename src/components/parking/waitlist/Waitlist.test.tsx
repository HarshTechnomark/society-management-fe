import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { err, mockApi, navigationMock, ok, resetAll } from '@/test/helpers';
import { signInAs } from '@/test/residentsHelpers';
import { draw, slot, waitlistItem, WAITLIST_PERMS, PARKING_FEATURES } from '@/test/parkingMeFixtures';
import { ToastProvider } from '@/components/ui/Toast';
import { entitlementsStore } from '@/lib/entitlements';
import { WaitlistTab } from './index';

vi.mock('next/navigation', () => navigationMock());
beforeEach(resetAll);

const queue = () => [
  waitlistItem(),
  waitlistItem({ id: 4102, unitLabel: 'A-0101', queuePosition: 2, wantsEv: true }),
  waitlistItem({
    id: 4105,
    unitLabel: 'C-0704',
    status: 'OFFERED',
    queuePosition: 3,
    offeredSlot: { id: 501, slotCode: 'B2-010' },
    offerExpiresAt: '2026-12-09T12:30:00.000Z',
    drawRef: 'PLO/2026-27/000001',
    drawRank: 1,
    drawStatus: 'CONFIRMED',
    version: 3,
  }),
];
const listReply = (items: unknown[] = queue()) =>
  ok(items, 'OK', { pagination: { page: 1, limit: 100, total: items.length, totalPages: 1 } });

const summary = (over: Record<string, unknown> = {}) => {
  const head: Record<string, unknown> = { ...draw(over) };
  delete head.entries;
  return {
    ...head,
    vehicleClass: 'FOUR_WHEELER',
    drawnAt: '2026-11-14T10:30:00.000Z',
    decidedAt: null,
    decidedBy: null,
    entryCount: 2,
    slotCount: 2,
    ...over,
  };
};
const drawsReply = (items: unknown[] = [], total = items.length) =>
  ok(items, 'OK', {
    pagination: { page: 1, limit: 20, total, totalPages: Math.max(1, Math.ceil(total / 20)) },
  });
const confirmedDraw = () =>
  summary({
    drawStatus: 'CONFIRMED',
    decidedAt: '2026-11-15T05:30:00.000Z',
    decidedBy: { id: 31, name: 'Rajesh Kulkarni' },
  });
const drawsUrls = (api: { fn: { mock: { calls: unknown[][] } } }) =>
  api.fn.mock.calls
    .map(c => new URL(String(c[0])))
    .filter(u => u.pathname.endsWith('/parking/waitlist/draws'));

const renderTab = () =>
  render(
    <ToastProvider>
      <WaitlistTab />
    </ToastProvider>,
  );
const row = (label: string) => screen.getByText(label).closest('tr')!;

describe('Admin parking Waitlist tab', () => {
  it('shows the queue in order with groups, preferences, offers and draws', async () => {
    signInAs(WAITLIST_PERMS, PARKING_FEATURES);
    mockApi({
      'GET /parking/waitlist': listReply(),
      'GET /parking/waitlist/draws': drawsReply([confirmedDraw()]),
    });
    renderTab();
    expect(await screen.findByText('A-1203')).toBeInTheDocument();
    expect(within(row('A-0101')).getByText('EV charging')).toBeInTheDocument();
    expect(within(row('C-0704')).getByText('Slot offered')).toBeInTheDocument();
    expect(within(row('C-0704')).getByText(/B2-010 until/)).toBeInTheDocument();
    expect(within(row('C-0704')).getByText('Rank 1 in PLO/2026-27/000001')).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'View result PLO/2026-27/000001' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Run lottery' })).toBeEnabled();
  });

  it('shows the rank only while the draw stands; a rejected draw is labelled and still opens', async () => {
    signInAs(WAITLIST_PERMS, PARKING_FEATURES);
    const items = [
      waitlistItem({ drawRef: 'PLO/2026-27/000002', drawRank: 2, drawStatus: 'REJECTED' }),
      waitlistItem({
        id: 4102,
        unitLabel: 'A-0101',
        queuePosition: 2,
        drawRef: 'PLO/2026-27/000003',
        drawRank: 1,
        drawStatus: 'PENDING',
      }),
    ];
    const api = mockApi({
      'GET /parking/waitlist': listReply(items),
      'GET /parking/waitlist/draws': drawsReply(),
      'GET /parking/waitlist/draws/PLO-2026-27-000002': ok(
        draw({ drawRef: 'PLO/2026-27/000002', drawKey: 'PLO-2026-27-000002', drawStatus: 'REJECTED' }),
      ),
    });
    const user = userEvent.setup();
    renderTab();
    expect(await screen.findByText('A-1203')).toBeInTheDocument();
    const rejected = within(row('A-1203')).getByRole('button', {
      name: 'PLO/2026-27/000002 (draw rejected)',
    });
    expect(within(row('A-1203')).queryByText(/Rank 2/)).not.toBeInTheDocument();
    expect(
      within(row('A-0101')).getByRole('button', { name: 'Rank 1 in PLO/2026-27/000003' }),
    ).toBeInTheDocument();
    await user.click(rejected);
    expect(await screen.findByRole('dialog', { name: 'Lottery result' })).toBeInTheDocument();
    expect(api.last('GET', '/parking/waitlist/draws/PLO-2026-27-000002')).toBeTruthy();
  });

  it('shows the empty state', async () => {
    signInAs(WAITLIST_PERMS, PARKING_FEATURES);
    mockApi({
      'GET /parking/waitlist': listReply([]),
      'GET /parking/waitlist/draws': drawsReply(),
    });
    renderTab();
    expect(await screen.findByText('Nobody is waiting')).toBeInTheDocument();
    expect(await screen.findByText('No lottery has been run for this vehicle type.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Run lottery' })).toBeDisabled();
  });

  it('offers a slot out of turn only with a reason (NOT_HEAD_OF_QUEUE)', async () => {
    signInAs(WAITLIST_PERMS, PARKING_FEATURES);
    const api = mockApi({
      'GET /parking/waitlist/draws': drawsReply(),
      'GET /parking/waitlist': listReply(),
      'GET /parking/slots': ok([slot(501, 'B2-010'), slot(502, 'B2-011', { isEvCharging: true })]),
      'POST /parking/waitlist/4102/offer': [
        err(422, 'EV_PREFERENCE_MISMATCH'),
        ok(
          waitlistItem({
            id: 4102,
            unitLabel: 'A-0101',
            status: 'OFFERED',
            offeredSlot: { id: 501, slotCode: 'B2-010' },
          }),
        ),
      ],
    });
    const user = userEvent.setup();
    renderTab();
    await screen.findByText('A-0101');
    await user.click(within(row('A-0101')).getByRole('button', { name: 'Offer slot' }));
    const dialog = await screen.findByRole('dialog');
    await user.selectOptions(await within(dialog).findByLabelText('Slot'), '501');
    // position 2: the reason field is there before the first try
    await user.click(within(dialog).getByRole('button', { name: 'Offer slot' }));
    expect(within(dialog).getByText(/at least 5 characters/)).toBeInTheDocument();
    await user.type(
      within(dialog).getByLabelText('Reason to offer out of turn'),
      'Medical need, approved by MC',
    );
    await user.click(within(dialog).getByRole('button', { name: 'Offer slot' }));
    expect(await within(dialog).findByText(/asked for an EV charging slot/)).toBeInTheDocument();
    await user.click(within(dialog).getByLabelText('Offer anyway if the slot has no EV charger'));
    await user.click(within(dialog).getByRole('button', { name: 'Offer slot' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(api.last('POST', '/parking/waitlist/4102/offer')?.body).toEqual({
      version: 1,
      slotId: 501,
      ignorePreference: true,
      overrideReason: 'Medical need, approved by MC',
    });
  });

  it('accepts an offer on behalf and shows the allotted slot', async () => {
    signInAs(WAITLIST_PERMS, PARKING_FEATURES);
    const api = mockApi({
      'GET /parking/waitlist/draws': drawsReply(),
      'GET /parking/waitlist': listReply(),
      'POST /parking/waitlist/4105/accept': ok({
        ...waitlistItem({ id: 4105, status: 'ALLOTTED' }),
        allotment: {
          id: 9101,
          slot: { id: 501, slotCode: 'B2-010', vehicleClass: 'FOUR_WHEELER' },
          fromDate: '2026-12-02',
        },
      }),
    });
    const user = userEvent.setup();
    renderTab();
    await screen.findByText('C-0704');
    await user.click(within(row('C-0704')).getByRole('button', { name: 'Accept' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Accept and allot' }));
    expect(await screen.findByText('B2-010 allotted to C-0704')).toBeInTheDocument();
    expect(api.last('POST', '/parking/waitlist/4105/accept')?.body).toMatchObject({ version: 3 });
  });

  it('runs a lottery, marks invalid slots inline, then opens the pending result', async () => {
    signInAs(WAITLIST_PERMS, PARKING_FEATURES);
    const api = mockApi({
      'GET /parking/waitlist/draws': drawsReply(),
      'GET /parking/waitlist': listReply(queue().slice(0, 2)),
      'GET /parking/slots': ok([slot(501, 'B2-010'), slot(502, 'B2-011')]),
      'POST /parking/waitlist/draws': [
        err(422, 'DRAW_SLOTS_INVALID', [
          { field: 'slotIds', message: 'SLOT_ON_OFFER', slotId: 502, slotCode: 'B2-011' },
        ]),
        ok(draw()),
      ],
    });
    const user = userEvent.setup();
    renderTab();
    await screen.findByText('A-1203');
    await user.click(screen.getByRole('button', { name: 'Run lottery' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(await within(dialog).findByLabelText(/B2-010/));
    await user.click(within(dialog).getByLabelText(/B2-011/));
    await user.type(within(dialog).getByLabelText('Seed text'), 'short');
    expect(
      within(dialog).getByText('Use 8 to 120 letters, digits, spaces or punctuation.'),
    ).toBeInTheDocument();
    await user.clear(within(dialog).getByLabelText('Seed text'));
    await user.type(within(dialog).getByLabelText('Seed text'), 'Sensex close 14-Nov-2026 77,412.35');
    await user.click(within(dialog).getByRole('button', { name: 'Run lottery' }));
    expect(await within(dialog).findByText('B2-011: already offered')).toBeInTheDocument();
    await user.click(within(dialog).getByLabelText(/B2-011/));
    await user.click(within(dialog).getByRole('button', { name: 'Run lottery' }));
    expect(await screen.findByRole('dialog', { name: 'Lottery result' })).toBeInTheDocument();
    expect(api.last('POST', '/parking/waitlist/draws')?.body).toEqual({
      vehicleClass: 'FOUR_WHEELER',
      slotIds: [501],
      seedText: 'Sensex close 14-Nov-2026 77,412.35',
    });
    const result = screen.getByRole('dialog', { name: 'Lottery result' });
    expect(within(result).getByText('How was this decided?')).toBeInTheDocument();
    expect(within(result).getByText('Sensex close 14-Nov-2026 77,412.35')).toBeInTheDocument();
    expect(within(result).getByRole('button', { name: 'Confirm draw' })).toBeEnabled();
  });

  it('confirms a pending draw as a second person', async () => {
    signInAs(WAITLIST_PERMS, PARKING_FEATURES);
    const pending = queue().map(i => ({
      ...i,
      drawRef: 'PLO/2026-27/000001',
      drawStatus: 'PENDING',
      drawRank: 1,
    }));
    const api = mockApi({
      'GET /parking/waitlist/draws': drawsReply([summary()]),
      'GET /parking/waitlist': listReply(pending),
      'GET /parking/waitlist/draws/PLO-2026-27-000001': ok(draw()),
      'POST /parking/waitlist/draws/PLO-2026-27-000001/confirm': ok(draw({ drawStatus: 'CONFIRMED' })),
    });
    const user = userEvent.setup();
    renderTab();
    await user.click(await screen.findByRole('button', { name: 'Review and confirm PLO/2026-27/000001' }));
    expect(screen.getByRole('button', { name: 'Run lottery' })).toBeDisabled();
    const dialog = await screen.findByRole('dialog', { name: 'Lottery result' });
    const rows = within(dialog).getAllByRole('row');
    expect(within(rows[1]).getByText('C-0704')).toBeInTheDocument(); // rank 1 first
    await user.click(within(dialog).getByRole('button', { name: 'Confirm draw' }));
    expect(await screen.findByText(/confirmed. The winning flats have their offers/)).toBeInTheDocument();
    expect(api.last('POST', '/parking/waitlist/draws/PLO-2026-27-000001/confirm')?.body).toEqual({
      confirm: true,
    });
    expect(within(dialog).queryByRole('button', { name: 'Confirm draw' })).not.toBeInTheDocument();
  });

  it('does not let the person who ran the draw confirm it; reject needs a reason', async () => {
    signInAs(WAITLIST_PERMS, PARKING_FEATURES);
    const api = mockApi({
      'GET /parking/waitlist/draws': drawsReply(),
      'GET /parking/waitlist': listReply(queue().slice(2)),
      'GET /parking/waitlist/draws/PLO-2026-27-000001': ok(
        draw({ drawnBy: { id: 101, name: 'Rajesh Kulkarni' } }),
      ),
      'POST /parking/waitlist/draws/PLO-2026-27-000001/reject': ok(draw({ drawStatus: 'REJECTED' })),
    });
    const user = userEvent.setup();
    renderTab();
    await user.type(await screen.findByLabelText('Open a draw by number'), 'PLO/2026-27/000001');
    await user.click(screen.getByRole('button', { name: 'Open' }));
    const dialog = await screen.findByRole('dialog', { name: 'Lottery result' });
    expect(await within(dialog).findByText(/You ran this lottery/)).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Confirm draw' })).toBeDisabled();
    await user.click(within(dialog).getByRole('button', { name: 'Reject draw' }));
    const reason = await screen.findByRole('dialog', { name: 'Reject this lottery' });
    await user.type(within(reason).getByRole('textbox'), 'Seed was not published in advance');
    await user.click(within(reason).getByRole('button', { name: 'Reject draw' }));
    expect(await screen.findByText(/rejected. Every flat stays in the queue/)).toBeInTheDocument();
    expect(api.last('POST', '/parking/waitlist/draws/PLO-2026-27-000001/reject')?.body).toEqual({
      reason: 'Seed was not published in advance',
    });
  });

  it('shows MAKER_CHECKER_VIOLATION from the API in plain words', async () => {
    signInAs(WAITLIST_PERMS, PARKING_FEATURES);
    const pending = [waitlistItem({ drawRef: 'PLO/2026-27/000001', drawStatus: 'PENDING', drawRank: 1 })];
    mockApi({
      'GET /parking/waitlist/draws': drawsReply([summary()]),
      'GET /parking/waitlist': listReply(pending),
      'GET /parking/waitlist/draws/PLO-2026-27-000001': ok(draw()),
      'POST /parking/waitlist/draws/PLO-2026-27-000001/confirm': err(409, 'MAKER_CHECKER_VIOLATION'),
    });
    const user = userEvent.setup();
    renderTab();
    await user.click(await screen.findByRole('button', { name: 'Review and confirm PLO/2026-27/000001' }));
    const dialog = await screen.findByRole('dialog', { name: 'Lottery result' });
    await user.click(await within(dialog).findByRole('button', { name: 'Confirm draw' }));
    expect(
      await within(dialog).findByText(/Another committee member must confirm or reject it/),
    ).toBeInTheDocument();
  });

  it('is read-only without the edit permission or after a downgrade', async () => {
    signInAs(['parking.slots.view'], PARKING_FEATURES);
    mockApi({ 'GET /parking/waitlist/draws': drawsReply(), 'GET /parking/waitlist': listReply() });
    const a = renderTab();
    await screen.findByText('A-1203');
    expect(screen.queryByRole('button', { name: 'Run lottery' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Offer slot' })).not.toBeInTheDocument();
    a.unmount();
    signInAs(WAITLIST_PERMS, []);
    entitlementsStore.set({
      planCode: 'STARTER',
      status: 'ACTIVE',
      generation: 1,
      features: [],
      readOnlyFeatures: ['parking.waitlist_fair_lottery'],
      flags: {},
    });
    renderTab();
    await screen.findByText('A-1203');
    expect(screen.queryByRole('button', { name: 'Add flat' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Withdraw' })).not.toBeInTheDocument();
  });

  it('shows the plan card without calling the API when the plan has no waitlist', async () => {
    signInAs(WAITLIST_PERMS, []);
    const api = mockApi({});
    renderTab();
    expect(await screen.findByText(/Parking waitlist is not available in your plan/)).toBeInTheDocument();
    expect(api.calls).toEqual([]);
  });

  it('adds a flat on its behalf and explains WAITLIST_NOT_ELIGIBLE', async () => {
    signInAs([...WAITLIST_PERMS, 'residents.flats.view'], PARKING_FEATURES);
    const api = mockApi({
      'GET /parking/waitlist/draws': drawsReply(),
      'GET /parking/waitlist': listReply([]),
      'GET /residents/units': ok([{ unitId: 205, unitLabel: 'B-0402' }], 'OK', {
        pagination: { page: 1, limit: 20, total: 1, totalPages: 1 },
      }),
      'POST /parking/waitlist': [
        err(422, 'WAITLIST_NOT_ELIGIBLE', [{ field: 'unitId', message: 'No vehicle', reason: 'NO_VEHICLE' }]),
        ok(waitlistItem({ id: 4120, unitLabel: 'B-0402' })),
      ],
    });
    const user = userEvent.setup();
    renderTab();
    await screen.findByText('Nobody is waiting');
    await user.click(screen.getByRole('button', { name: 'Add flat' }));
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByLabelText('Search flat'), 'B-04');
    await within(dialog).findByRole('option', { name: 'B-0402' });
    await user.selectOptions(within(dialog).getByLabelText('Flat'), '205');
    await user.click(within(dialog).getByLabelText('Prefers a covered slot'));
    await user.click(within(dialog).getByRole('button', { name: 'Add flat' }));
    expect(await within(dialog).findByText(/Register a verified vehicle of this type/)).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Add flat' }));
    expect(await screen.findByText('B-0402 added to the waitlist')).toBeInTheDocument();
    expect(api.last('POST', '/parking/waitlist')?.body).toEqual({
      unitId: 205,
      vehicleClass: 'FOUR_WHEELER',
      wantsEv: false,
      preferCovered: true,
    });
  });

  it('lists draws newest first with a status filter, pages on the server and opens a result', async () => {
    signInAs(WAITLIST_PERMS, PARKING_FEATURES);
    const many = Array.from({ length: 20 }, (_, i) =>
      summary({
        drawRef: `PLO/2026-27/${String(30 - i).padStart(6, '0')}`,
        drawKey: `PLO-2026-27-${String(30 - i).padStart(6, '0')}`,
        drawStatus: 'CONFIRMED',
      }),
    );
    const api = mockApi({
      'GET /parking/waitlist': listReply(),
      'GET /parking/waitlist/draws': [
        drawsReply(many, 25),
        drawsReply([confirmedDraw()], 25),
        drawsReply([summary({ drawStatus: 'REJECTED', decidedBy: { id: 31, name: 'Rajesh Kulkarni' } })]),
        drawsReply([]),
      ],
      'GET /parking/waitlist/draws/PLO-2026-27-000001': ok(draw({ drawStatus: 'REJECTED' })),
    });
    const user = userEvent.setup();
    renderTab();
    const list = await screen.findByRole('list', { name: 'Lottery draws' });
    expect(within(list).getAllByRole('listitem')).toHaveLength(20);
    expect(within(list).getAllByRole('listitem')[0]).toHaveTextContent('PLO/2026-27/000030');
    expect(screen.getByText('Page 1 of 2')).toBeInTheDocument();
    let url = drawsUrls(api).at(-1)!;
    expect(url.searchParams.get('vehicleClass')).toBe('FOUR_WHEELER');
    expect(url.searchParams.get('status')).toBeNull();
    expect(url.searchParams.get('page')).toBe('1');

    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(await screen.findByText('Page 2 of 2')).toBeInTheDocument();
    expect(await screen.findByText(/confirmed .* by Rajesh Kulkarni/)).toBeInTheDocument();
    expect(drawsUrls(api).at(-1)!.searchParams.get('page')).toBe('2');

    await user.click(screen.getByRole('button', { name: 'Rejected' }));
    const rejected = await screen.findByRole('button', { name: 'View result PLO/2026-27/000001' });
    url = drawsUrls(api).at(-1)!;
    expect(url.searchParams.get('status')).toBe('REJECTED');
    expect(url.searchParams.get('page')).toBe('1');
    expect(screen.getByText('Rejected', { selector: 'span' })).toBeInTheDocument();

    await user.click(rejected);
    const dialog = await screen.findByRole('dialog', { name: 'Lottery result' });
    expect(within(dialog).queryByRole('button', { name: 'Confirm draw' })).not.toBeInTheDocument();
    await user.keyboard('{Escape}');

    await user.click(screen.getByRole('button', { name: 'Two-wheeler' }));
    expect(await screen.findByText('No draw with this status.')).toBeInTheDocument();
    url = drawsUrls(api).at(-1)!;
    expect(url.searchParams.get('vehicleClass')).toBe('TWO_WHEELER');
    expect(url.searchParams.get('status')).toBe('REJECTED');
  });

  it('disables Run lottery while the draws list holds a pending draw', async () => {
    signInAs(WAITLIST_PERMS, PARKING_FEATURES);
    mockApi({
      'GET /parking/waitlist': listReply(queue().slice(0, 2)),
      'GET /parking/waitlist/draws': drawsReply([summary()]),
    });
    renderTab();
    expect(
      await screen.findByRole('button', { name: 'Review and confirm PLO/2026-27/000001' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Run lottery' })).toBeDisabled();
  });

  it('shows the draws list error with a retry', async () => {
    signInAs(WAITLIST_PERMS, PARKING_FEATURES);
    mockApi({
      'GET /parking/waitlist': listReply(),
      'GET /parking/waitlist/draws': [err(500, 'INTERNAL_ERROR'), drawsReply([confirmedDraw()])],
    });
    const user = userEvent.setup();
    renderTab();
    await user.click(await screen.findByRole('button', { name: 'Retry' }));
    expect(await screen.findByRole('button', { name: 'View result PLO/2026-27/000001' })).toBeInTheDocument();
  });
});
