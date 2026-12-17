import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/lib/apiClient';
import { setMe } from '@/lib/auth';
import { mockApi, navigationMock, ok, sampleMe, search } from '@/test/helpers';
import { renderGate, testConfig, testEngine } from '../home/testing';
import { DeliveryScreen } from './DeliveryScreen';
import { loadList } from './listCache';
import type { DeliveryRow } from './types';

vi.mock('next/navigation', () => navigationMock());
afterEach(() => setMe(null));

const units = [
  { id: 21, label: 'B-201', buildingId: 2, floor: 2, approverCount: 1 },
  { id: 22, label: 'B-202', buildingId: 2, floor: 2, approverCount: 1 },
];
const row = (over: Partial<DeliveryRow> = {}): DeliveryRow => ({
  id: 40,
  unitId: 22,
  unitLabel: 'B-202',
  courierName: 'Flipkart',
  recipientName: 'Asha',
  packageCount: 2,
  shelfLabel: 'S2',
  isPerishable: false,
  status: 'AT_GATE',
  receivedAt: '2026-12-16T05:00:00Z',
  ageHours: 3,
  codeLocked: false,
  handoverAllowed: true,
  hasPhoto: false,
  version: 1,
  ...over,
});

const pressCode = (panel: HTMLElement, code: string) => {
  for (const d of code) fireEvent.click(within(panel).getByRole('button', { name: d }));
};

describe('Delivery and Parcel Register (F07)', () => {
  it('online: lists parcels, receives a parcel through the engine with the photo and remembers the courier', async () => {
    mockApi({ 'GET /gate/deliveries': ok([row()]) });
    const respond = vi.fn(async () => ({ id: 51, unitLabel: 'B-201', status: 'AT_GATE', receivedAt: 'x' }));
    const { engine } = renderGate(<DeliveryScreen />, { respond, cache: { units } });
    expect(await screen.findByTestId('gate-delivery-row')).toHaveTextContent('B-202 · Flipkart');
    expect(screen.getByTestId('gate-delivery-row')).toHaveTextContent('2 packages');

    fireEvent.click(screen.getByRole('tab', { name: 'Receive parcel' }));
    const form = screen.getByTestId('gate-delivery-receive');
    // default courier tiles (BR-27-60)
    expect(within(form).getByRole('button', { name: 'Amazon' })).toBeInTheDocument();
    expect(within(form).getByRole('button', { name: 'Other' })).toBeInTheDocument();
    fireEvent.click(within(form).getByRole('button', { name: /Save parcel/ }));
    expect(await within(form).findByText('Choose the flat.')).toBeInTheDocument();
    expect(engine.fake.items).toHaveLength(0);

    fireEvent.click(within(form).getByRole('button', { name: 'B-201' }));
    fireEvent.click(within(form).getByRole('button', { name: 'Other' }));
    fireEvent.change(within(form).getByLabelText('Courier name'), { target: { value: 'Delhivery' } });
    fireEvent.click(within(form).getByRole('button', { name: 'One package more' }));
    fireEvent.change(within(form).getByTestId('gate-photo-file'), {
      target: { files: [new File(['x'], 'p.jpg', { type: 'image/jpeg' })] },
    });
    await waitFor(() => expect(engine.fake.photos.size).toBe(1));
    fireEvent.click(within(form).getByRole('button', { name: /Save parcel/ }));
    expect(await screen.findByTestId('gate-daily-notice')).toHaveTextContent(
      'Parcel saved. The flat has been told.',
    );
    expect(engine.fake.items[0]).toMatchObject({
      type: 'DELIVERY_RECEIVE',
      status: 'APPLIED',
      payload: { unitId: 21, courierName: 'Delhivery', packageCount: 2, isPerishable: false },
    });
    expect((respond.mock.calls[0] as unknown[])[2]).toMatchObject({
      photoLocalId: [...engine.fake.photos.keys()][0],
    });
    await waitFor(async () =>
      expect((await loadList<{ name: string }[]>(engine, 'couriers'))?.value[0].name).toBe('Delhivery'),
    );
  });

  it('offline: a parcel received here is collected with targetClientEventId; the code is checked later (BR-27-53)', async () => {
    const engine = testEngine({ online: false, cache: { units } });
    const rec = await engine.recordEvent('DELIVERY_RECEIVE', {
      clientEventId: '',
      unitId: 21,
      courierName: 'Zepto',
      packageCount: 1,
    });
    renderGate(<DeliveryScreen />, {}, engine);
    const r = await screen.findByTestId('gate-delivery-row');
    expect(r).toHaveTextContent('B-201 · Zepto');
    expect(r).toHaveTextContent('Not sent yet');
    expect(screen.getByTestId('gate-daily-nocache')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Hand over the parcel of B-201' }));
    const panel = screen.getByTestId('gate-delivery-collect');
    expect(within(panel).getByTestId('gate-delivery-offline-code')).toHaveTextContent(
      'Code will be checked when online',
    );
    pressCode(panel, '4821');
    fireEvent.click(within(panel).getByRole('button', { name: /Hand over$/ }));
    expect(
      await within(panel).findByText('Type the name of the person taking the parcel.'),
    ).toBeInTheDocument();
    fireEvent.change(within(panel).getByLabelText('Name of the person taking it'), {
      target: { value: 'Ravi' },
    });
    fireEvent.click(within(panel).getByRole('button', { name: /Hand over$/ }));
    expect(await screen.findByTestId('gate-daily-notice')).toHaveTextContent(
      'Saved on this tablet. Code will be checked when online.',
    );
    const collect = engine.fake.items[1];
    expect(collect).toMatchObject({
      type: 'DELIVERY_COLLECT',
      status: 'PENDING',
      payload: { method: 'CODE', code: '4821', collectedByName: 'Ravi' },
    });
    expect((await engine.listOutbox()).length).toBe(2);
    // the collected parcel leaves the list
    await waitFor(() => expect(screen.queryByTestId('gate-delivery-row')).not.toBeInTheDocument());
    expect(rec.clientEventId).toBeTruthy();
  });

  it('a wrong code online shows a plain sentence and clears the code', async () => {
    mockApi({ 'GET /gate/deliveries': ok([row()]) });
    const respond = vi.fn(async () => {
      throw new ApiError(422, 'DELIVERY_CODE_INVALID', 'raw server text', undefined, 'req_7');
    });
    renderGate(<DeliveryScreen />, { respond, cache: { units } });
    fireEvent.click(await screen.findByRole('button', { name: 'Hand over the parcel of B-202' }));
    const panel = screen.getByTestId('gate-delivery-collect');
    expect(within(panel).getByLabelText('Name of the person taking it')).toHaveValue('Asha');
    pressCode(panel, '1111');
    fireEvent.click(within(panel).getByRole('button', { name: /Hand over$/ }));
    expect(await within(panel).findByTestId('gate-daily-error')).toHaveTextContent(
      'Wrong code. Ask the resident for the code again.',
    );
    expect(within(panel).getByTestId('gate-daily-error')).toHaveTextContent('req_7');
    expect(document.body.textContent).not.toContain('raw server text');
    expect(within(panel).getByTestId('gate-delivery-code')).toHaveTextContent('····');
    expect((respond.mock.calls[0] as unknown[])[2]).toMatchObject({ targetId: 40 });
  });

  it('a wrong code fixed on the same panel discards the refused item (BR-27-31)', async () => {
    mockApi({ 'GET /gate/deliveries': ok([row()]) });
    const respond = vi
      .fn()
      .mockRejectedValueOnce(new ApiError(422, 'DELIVERY_CODE_INVALID', 'x'))
      .mockResolvedValueOnce(row({ status: 'COLLECTED' }));
    const { engine } = renderGate(<DeliveryScreen />, { respond, cache: { units } });
    fireEvent.click(await screen.findByRole('button', { name: 'Hand over the parcel of B-202' }));
    const panel = screen.getByTestId('gate-delivery-collect');
    pressCode(panel, '1111');
    fireEvent.click(within(panel).getByRole('button', { name: /Hand over$/ }));
    await within(panel).findByTestId('gate-daily-error');
    expect(engine.fake.items[0]).toMatchObject({ type: 'DELIVERY_COLLECT', status: 'REJECTED' });
    pressCode(panel, '4321');
    fireEvent.click(within(panel).getByRole('button', { name: /Hand over$/ }));
    await waitFor(() => expect(engine.fake.items[1]).toMatchObject({ status: 'APPLIED' }));
    await waitFor(() => expect(engine.fake.items[0].status).toBe('DISCARDED'));
  });

  it('return to courier records DELIVERY_RETURN with the reason', async () => {
    mockApi({ 'GET /gate/deliveries': ok([row()]) });
    const respond = vi.fn(async () => row({ status: 'RETURNED' }));
    const { engine } = renderGate(<DeliveryScreen />, { respond, cache: { units } });
    fireEvent.click(await screen.findByRole('button', { name: 'Return the parcel of B-202 to the courier' }));
    const panel = screen.getByTestId('gate-delivery-return');
    fireEvent.click(within(panel).getByRole('button', { name: 'Wrong address' }));
    fireEvent.click(within(panel).getByRole('button', { name: /Give back to courier/ }));
    expect(await screen.findByTestId('gate-daily-notice')).toHaveTextContent(
      'Parcel given back to the courier.',
    );
    expect(engine.fake.items[0]).toMatchObject({
      type: 'DELIVERY_RETURN',
      payload: { reason: 'Wrong address' },
    });
  });

  it('is hidden without the plan feature or the permission; receive needs gate.deliveries.create', async () => {
    const off = renderGate(<DeliveryScreen />, { cache: { config: testConfig({ parcelRoom: false }) } });
    expect(await screen.findByTestId('gate-daily-hidden')).toHaveTextContent(
      "not part of your society's plan",
    );
    off.unmount();
    setMe(sampleMe({ permissions: ['gate.visitors.view'] }));
    const noPerm = renderGate(<DeliveryScreen />);
    expect(await screen.findByTestId('gate-daily-hidden')).toHaveTextContent('You do not have access');
    noPerm.unmount();
    setMe(sampleMe({ permissions: ['gate.deliveries.view'] }));
    mockApi({ 'GET /gate/deliveries': ok([row()]) });
    renderGate(<DeliveryScreen />);
    expect(await screen.findByTestId('gate-delivery-row')).toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: 'Receive parcel' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Hand over/ })).not.toBeInTheDocument();
  });

  it('Edit and resubmit (BR-27-31): Receive opens prefilled; the new parcel keeps the first time', async () => {
    mockApi({ 'GET /gate/deliveries': ok([]) });
    const engine = testEngine({ online: false, cache: { units } });
    engine.fake.items.push({
      seq: 5,
      clientEventId: 'old-parcel',
      type: 'DELIVERY_RECEIVE',
      lane: 'A',
      status: 'REJECTED',
      attempts: 1,
      deviceRecordedAt: '2026-12-15T04:30:00.000Z',
      recordedByUserId: null,
      resultCode: 'UNIT_NOT_FOUND',
      resultEntityId: null,
      timeSuspect: false,
      payload: {
        clientEventId: 'old-parcel',
        deviceRecordedAt: '2026-12-15T04:30:00.000Z',
        unitId: 99,
        courierName: 'Delhivery',
        recipientName: 'Asha',
        packageCount: 3,
        isPerishable: true,
      },
    });
    search.current = new URLSearchParams('resend=old-parcel');
    try {
      renderGate(<DeliveryScreen />, {}, engine);
      const form = await screen.findByTestId('gate-delivery-receive');
      expect(screen.getByTestId('gate-resend-note')).toBeInTheDocument();
      await waitFor(() => expect(within(form).getByLabelText('Courier name')).toHaveValue('Delhivery'));
      expect(within(form).getByTestId('gate-delivery-count')).toHaveTextContent('3');
      expect(within(form).getByLabelText(/Name on the parcel|Recipient/)).toHaveValue('Asha');
      fireEvent.click(within(form).getByRole('button', { name: 'B-201' }));
      fireEvent.click(within(form).getByRole('button', { name: /Save parcel/ }));
      await waitFor(() =>
        expect(engine.fake.items.find(i => i.clientEventId === 'old-parcel')?.status).toBe('DISCARDED'),
      );
      expect(engine.fake.items.find(i => i.clientEventId !== 'old-parcel')).toMatchObject({
        type: 'DELIVERY_RECEIVE',
        status: 'PENDING',
        deviceRecordedAt: '2026-12-15T04:30:00.000Z',
        payload: { unitId: 21, courierName: 'Delhivery', packageCount: 3, isPerishable: true },
      });
    } finally {
      search.current = new URLSearchParams();
    }
  });
});
