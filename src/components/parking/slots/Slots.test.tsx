import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { err, mockApi, navigationMock, ok, resetAll } from '@/test/helpers';
import { signInAs } from '@/test/residentsHelpers';
import {
  LOCATIONS,
  PK_ALL,
  PK_PREMIUM,
  PK_STANDARD,
  freeSlotRaw,
  pageOf,
  slotDetailRaw,
  slotRaw,
  summaryRaw,
} from '@/test/parkingSlotsFixtures';
import { ToastProvider } from '@/components/ui/Toast';
import { SlotsTab, type SlotsTabProps } from './SlotsTab';

vi.mock('next/navigation', () => navigationMock());
beforeEach(() => resetAll());

const rights: SlotsTabProps = {
  canCreate: true,
  canEdit: true,
  canDelete: true,
  canAllot: true,
  plan: { ev: false, map: false },
  mapView: false,
  onAllot: vi.fn(),
};
const wrap = (p: Partial<SlotsTabProps> = {}) =>
  render(
    <ToastProvider>
      <SlotsTab {...rights} {...p} />
    </ToastProvider>,
  );
const base = (extra: Parameters<typeof mockApi>[0] = {}) =>
  mockApi({
    'GET /parking/slots': { ...ok([slotRaw(), freeSlotRaw()]), extra: pageOf(2) },
    'GET /parking/summary': ok(summaryRaw()),
    'GET /locations': LOCATIONS,
    ...extra,
  });

describe('Slots tab (11.1)', () => {
  beforeEach(() => signInAs(PK_ALL, PK_STANDARD));

  it('shows the summary tiles and the table with the current flat and tenure', async () => {
    base();
    wrap();
    const tiles = await screen.findByRole('group', { name: 'Slot summary' });
    expect(within(tiles).getByText('90')).toBeInTheDocument();
    expect(within(tiles).getByText(/Cars: 58 allotted · 1 free · 1 out of service/)).toBeInTheDocument();
    const table = await screen.findByRole('table');
    const rows = within(table).getAllByRole('row');
    expect(within(rows[1]!).getByText('A-1203')).toBeInTheDocument();
    expect(within(rows[1]!).getByText('Society allotted')).toBeInTheDocument();
    expect(within(rows[1]!).getByText('Tower A / Basement 1')).toBeInTheDocument();
    expect(within(rows[2]!).getByText('Free')).toBeInTheDocument();
  });

  it('marks a free slot held by a waitlist offer (onOffer)', async () => {
    base({
      'GET /parking/slots': {
        ...ok([freeSlotRaw(), freeSlotRaw({ id: 99, slotCode: 'B1-099', onOffer: true })]),
        extra: pageOf(2),
      },
    });
    wrap();
    const rows = within(await screen.findByRole('table')).getAllByRole('row');
    expect(within(rows[1]!).queryByText('On offer')).toBeNull();
    expect(within(rows[2]!).getByText('Free')).toBeInTheDocument();
    expect(within(rows[2]!).getByText('On offer')).toBeInTheDocument();
  });

  it('shows the empty state with Add and Bulk add', async () => {
    base({ 'GET /parking/slots': { ...ok([]), extra: pageOf(0) } });
    wrap();
    expect(
      await screen.findByText('No slots yet. Add your basement, stilt and open slots.'),
    ).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Bulk add' }).length).toBeGreaterThan(0);
  });

  it('shows an inline error with Retry', async () => {
    base({ 'GET /parking/slots': err(500, 'INTERNAL_ERROR') });
    wrap();
    expect(await screen.findByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });

  it('filters by class and allotted, sending the 8.2 query', async () => {
    const api = base();
    wrap();
    await screen.findByRole('table');
    await userEvent.selectOptions(screen.getByLabelText('Class'), 'TWO_WHEELER');
    await userEvent.selectOptions(screen.getByLabelText('Allotted today'), 'false');
    await waitFor(() => {
      const q = new URL(String(api.fn.mock.calls.at(-1)![0])).searchParams;
      expect(q.get('vehicleClass')).toBe('TWO_WHEELER');
      expect(q.get('allotted')).toBe('false');
      expect(q.get('status')).toBe('ACTIVE,OUT_OF_SERVICE');
    });
  });

  it('adds a slot without Premium fields on Standard', async () => {
    const api = base({ 'POST /parking/slots': ok(freeSlotRaw({ slotCode: 'OPEN-01' })) });
    wrap();
    await screen.findByRole('table');
    await userEvent.click(screen.getAllByRole('button', { name: 'Add slot' })[0]!);
    const panel = await screen.findByRole('dialog', { name: 'Add slot' });
    expect(within(panel).queryByText('EV charging')).toBeNull();
    expect(within(panel).queryByLabelText(/Map position/)).toBeNull();
    await userEvent.type(within(panel).getByLabelText(/Slot code/), 'open-01');
    await userEvent.selectOptions(within(panel).getByLabelText(/Structure/), 'OPEN');
    await userEvent.click(within(panel).getByRole('button', { name: 'Add slot' }));
    await waitFor(() => expect(api.last('POST', '/parking/slots')).toBeTruthy());
    expect(api.last('POST', '/parking/slots')!.body).toEqual({
      slotCode: 'OPEN-01',
      structureType: 'OPEN',
      vehicleClass: 'FOUR_WHEELER',
      slotUsage: 'RESIDENT',
      isCovered: false,
      sizeCategory: 'STANDARD',
      levelLabel: null,
      locationNodeId: null,
      unitId: null,
      notes: null,
    });
    expect(await screen.findByText('Slot OPEN-01 added.')).toBeInTheDocument();
  });

  it('shows EV fields on Premium and needs the charger type', async () => {
    signInAs(PK_ALL, PK_PREMIUM);
    const api = base();
    wrap({ plan: { ev: true, map: true }, mapView: true });
    await screen.findByRole('table');
    await userEvent.click(screen.getAllByRole('button', { name: 'Add slot' })[0]!);
    const panel = await screen.findByRole('dialog', { name: 'Add slot' });
    await userEvent.type(within(panel).getByLabelText(/Slot code/), 'EV-01');
    await userEvent.click(within(panel).getByLabelText('This slot has an EV charger'));
    await userEvent.click(within(panel).getByRole('button', { name: 'Add slot' }));
    expect(await within(panel).findByText('Choose the charger type.')).toBeInTheDocument();
    expect(api.last('POST', '/parking/slots')).toBeUndefined();
  });

  it('bulk adds a range and lists every clashing code', async () => {
    const api = base({
      'POST /parking/slots/bulk': err(409, 'SLOT_CODE_EXISTS', [
        { field: 'slotCode', message: 'B1-001', slotCode: 'B1-001' },
        { field: 'slotCode', message: 'B1-002', slotCode: 'B1-002' },
      ]),
    });
    wrap();
    await screen.findByRole('table');
    await userEvent.click(screen.getAllByRole('button', { name: 'Bulk add' })[0]!);
    const panel = await screen.findByRole('dialog', { name: 'Bulk add slots' });
    await userEvent.type(within(panel).getByLabelText('Prefix'), 'b1-');
    await userEvent.type(within(panel).getByLabelText('To'), '120');
    expect(within(panel).getByText('120 slots: B1-001 to B1-120')).toBeInTheDocument();
    await userEvent.click(within(panel).getByRole('button', { name: 'Add slots' }));
    expect(
      await within(panel).findByText('These codes are already used: B1-001, B1-002.'),
    ).toBeInTheDocument();
    expect(api.last('POST', '/parking/slots/bulk')!.body).toMatchObject({
      range: { prefix: 'B1-', from: 1, to: 120, padding: 3 },
      structureType: 'BASEMENT',
      vehicleClass: 'FOUR_WHEELER',
    });
  });

  it('opens the history drawer and archives with a reason', async () => {
    const api = base({
      'GET /parking/slots/702': ok(slotDetailRaw({ ...freeSlotRaw(), allotments: [], notes: null })),
      'POST /parking/slots/702/archive': ok(freeSlotRaw({ status: 'ARCHIVED' })),
    });
    wrap();
    await userEvent.click(await screen.findByRole('button', { name: 'B1-046' }));
    const panel = await screen.findByRole('dialog', { name: 'Slot B1-046' });
    expect(await within(panel).findByText('Never allotted.')).toBeInTheDocument();
    // Never used: Delete is offered as well as Archive.
    expect(within(panel).getByRole('button', { name: 'Delete' })).toBeInTheDocument();
    await userEvent.click(within(panel).getByRole('button', { name: 'Archive' }));
    const ask = await screen.findByRole('dialog', { name: 'Archive slot B1-046?' });
    await userEvent.type(within(ask).getByRole('textbox'), 'Pillar moved');
    await userEvent.click(within(ask).getByRole('button', { name: 'Archive' }));
    await waitFor(() =>
      expect(api.last('POST', '/parking/slots/702/archive')!.body).toEqual({
        version: 1,
        reason: 'Pillar moved',
      }),
    );
  });

  it('shows the holder history, hides Delete for a used slot and marks it out of service', async () => {
    const api = base({
      'GET /parking/slots/701': ok(slotDetailRaw()),
      'PATCH /parking/slots/701': ok(slotRaw({ status: 'OUT_OF_SERVICE', version: 4 })),
    });
    wrap();
    await userEvent.click(await screen.findByRole('button', { name: 'B1-045' }));
    const panel = await screen.findByRole('dialog', { name: 'Slot B1-045' });
    const history = await within(panel).findByRole('region', { name: 'Allotment history' });
    expect(within(history).getByText('A-1203')).toBeInTheDocument();
    expect(within(panel).queryByRole('button', { name: 'Delete' })).toBeNull();
    expect(within(panel).queryByRole('button', { name: 'Allot' })).toBeNull();
    await userEvent.click(within(panel).getByRole('button', { name: 'Mark out of service' }));
    await waitFor(() =>
      expect(api.last('PATCH', '/parking/slots/701')!.body).toEqual({ status: 'OUT_OF_SERVICE', version: 3 }),
    );
  });

  it('sends a free slot to Allot', async () => {
    base({ 'GET /parking/slots/702': ok(slotDetailRaw({ ...freeSlotRaw(), allotments: [] })) });
    const onAllot = vi.fn();
    wrap({ onAllot });
    await userEvent.click(await screen.findByRole('button', { name: 'B1-046' }));
    const panel = await screen.findByRole('dialog', { name: 'Slot B1-046' });
    await userEvent.click(await within(panel).findByRole('button', { name: 'Allot' }));
    expect(onAllot).toHaveBeenCalledWith(expect.objectContaining({ id: 702, slotCode: 'B1-046' }));
  });

  it('hides writes for a view-only member', async () => {
    base();
    wrap({ canCreate: false, canEdit: false, canDelete: false, canAllot: false });
    await screen.findByRole('table');
    expect(screen.queryByRole('button', { name: 'Add slot' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Bulk add' })).toBeNull();
  });

  it('offers the map toggle only with the map feature and draws pins', async () => {
    base();
    const { unmount } = wrap();
    await screen.findByRole('table');
    expect(screen.queryByRole('button', { name: 'Map' })).toBeNull();
    unmount();
    signInAs(PK_ALL, PK_PREMIUM);
    base({
      'GET /parking/map': ok({
        location: { id: 77, pathLabel: 'Tower A / Basement 1' },
        slots: [
          {
            id: 701,
            slotCode: 'B1-045',
            mapX: 1000,
            mapY: 2000,
            vehicleClass: 'FOUR_WHEELER',
            slotUsage: 'RESIDENT',
            isEvCharging: false,
            status: 'ACTIVE',
            occupancy: 'ALLOTTED',
          },
          {
            id: 702,
            slotCode: 'B1-046',
            mapX: null,
            mapY: null,
            vehicleClass: 'FOUR_WHEELER',
            slotUsage: 'RESIDENT',
            isEvCharging: true,
            status: 'ACTIVE',
            occupancy: 'FREE',
          },
        ],
      }),
    });
    wrap({ plan: { ev: true, map: true }, mapView: true });
    await screen.findByRole('table');
    await userEvent.click(screen.getByRole('button', { name: 'Map' }));
    await userEvent.selectOptions(screen.getByLabelText('Show the map of'), '77');
    const map = await screen.findByRole('group', { name: 'Map of Tower A / Basement 1' });
    expect(within(map).getByRole('button', { name: 'B1-045, Allotted' })).toBeInTheDocument();
    expect(screen.getByText('Not placed on the map yet')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'B1-046, Free' })).toBeInTheDocument();
  });
});
