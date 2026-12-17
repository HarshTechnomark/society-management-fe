import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/lib/apiClient';
import { offlineHash } from '@/lib/gate/crypto';
import { GatePhotoUploadError } from '@/lib/gate/errors';
import type { BootstrapUnit } from '@/types/gate';
import { navigationMock, router, search } from '@/test/helpers';
import { renderGate, testDevice, testEngine, testEntry, testSettings } from '../home/testing';
import { NewVisitorScreen } from './NewVisitorScreen';

vi.mock('next/navigation', () => navigationMock());

const units: BootstrapUnit[] = [
  { id: 11, label: 'A-101', buildingId: 1, floor: 1, approverCount: 2 },
  { id: 12, label: 'A-102', buildingId: 1, floor: 1, approverCount: 0 },
  { id: 21, label: 'B-201', buildingId: 2, floor: 2, approverCount: 1 },
];

beforeEach(() => {
  router.push.mockReset();
});

const nameInput = () => screen.getByRole('textbox', { name: 'Visitor name' });
const mobileInput = () => screen.getByRole('textbox', { name: /Mobile number/ });

async function fillBasics(mobile = '9876543210') {
  fireEvent.click(await screen.findByRole('button', { name: /^A/ }));
  fireEvent.click(screen.getByRole('button', { name: 'A-101' }));
  fireEvent.change(nameInput(), { target: { value: 'Rakesh Kumar' } });
  fireEvent.change(mobileInput(), { target: { value: mobile } });
}

describe('New Visitor: flat picker and form', () => {
  it('tower tiles, then floor rows, then flat buttons; search by label', async () => {
    renderGate(<NewVisitorScreen />, { cache: { units } });
    const picker = await screen.findByTestId('gate-flat-picker');
    expect(within(picker).getByRole('button', { name: /^A/ })).toHaveTextContent('2 flats');
    fireEvent.click(within(picker).getByRole('button', { name: /^B/ }));
    expect(screen.getByRole('group', { name: 'Floor 2' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /All towers/ }));
    fireEvent.change(screen.getByRole('searchbox', { name: 'Type flat number' }), {
      target: { value: 'a102' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'A-102' }));
    expect(screen.getByTestId('gate-flat-picked')).toHaveTextContent('A-102');
  });

  it('shows errors under the fields and sends nothing', async () => {
    const { engine } = renderGate(<NewVisitorScreen />, { cache: { units } });
    await screen.findByTestId('gate-flat-picker');
    fireEvent.change(mobileInput(), { target: { value: '12345' } });
    fireEvent.click(screen.getByRole('button', { name: /Guard decision|Approved on phone/ }));
    fireEvent.click(screen.getByRole('button', { name: /Approved on phone/ }));
    expect(await screen.findByText("Enter the visitor's name (letters only).")).toBeInTheDocument();
    expect(screen.getByText('Enter a 10-digit mobile number.')).toBeInTheDocument();
    expect(screen.getByText('Pick the flat.')).toBeInTheDocument();
    expect(screen.getByText('Enter the name of the resident who said yes.')).toBeInTheDocument();
    expect(engine.fake.items).toHaveLength(0);
  });

  it('the keypad types the mobile number', async () => {
    renderGate(<NewVisitorScreen />, { cache: { units } });
    fireEvent.focus(mobileInput());
    const pad = screen.getByRole('group', { name: 'Mobile number keypad' });
    for (const d of '98') fireEvent.click(within(pad).getByRole('button', { name: d }));
    fireEvent.click(within(pad).getByRole('button', { name: 'Delete last digit' }));
    expect(mobileInput()).toHaveValue('9');
  });
});

describe('New Visitor: admit modes (BR-27-25)', () => {
  it('online Send for Approval uses sendDirect and opens Approval Waiting', async () => {
    const respond = vi.fn(async () => ({
      entries: [testEntry({ id: 901 })],
      approverCounts: { 11: 2 },
      callFlat: false,
    }));
    const { engine } = renderGate(<NewVisitorScreen />, { respond, cache: { units } });
    await fillBasics('+91 98765 43210');
    fireEvent.click(screen.getByRole('button', { name: 'Send for approval' }));
    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/gate/visitors/901'));
    const [type, body] = respond.mock.calls[0] as unknown as [string, Record<string, unknown>];
    expect(type).toBe('VISITOR_ENTRY_CREATE');
    expect(body).toMatchObject({
      admitMode: 'REQUEST_APPROVAL',
      name: 'Rakesh Kumar',
      mobile: '9876543210',
      unitIds: [11],
      destination: 'UNIT',
      visitorType: 'GUEST',
    });
    expect(engine.fake.items).toHaveLength(0); // never queued
  });

  it('when Send for Approval cannot reach the server: "No internet. Call the flat." and Phone Approved', async () => {
    const respond = vi.fn(async () => {
      throw new ApiError(0, 'NETWORK_ERROR', 'x');
    });
    renderGate(<NewVisitorScreen />, { respond, cache: { units } });
    await fillBasics();
    fireEvent.click(screen.getByRole('button', { name: 'Send for approval' }));
    expect(await screen.findByTestId('gate-call-flat')).toHaveTextContent('No internet. Call the flat.');
    expect(screen.queryByRole('button', { name: 'Send for approval' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Approved on phone/ })).toBeInTheDocument();
  });

  it('offline: no Send for Approval; Phone Approved asks the name and queues the entry', async () => {
    const { engine } = renderGate(<NewVisitorScreen />, { online: false, cache: { units } });
    await fillBasics();
    expect(screen.queryByRole('button', { name: 'Send for approval' })).not.toBeInTheDocument();
    expect(screen.getByTestId('gate-call-flat')).toHaveTextContent('No internet. Call the flat.');
    expect(screen.queryByRole('button', { name: 'Guard decision' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Approved on phone/ }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Name of the resident who said yes' }), {
      target: { value: 'Neha Shah' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Approved on phone/ }));
    await waitFor(() => expect(screen.getByTestId('gate-takeover')).toHaveAttribute('data-kind', 'APPROVED'));
    expect(screen.getByTestId('gate-takeover')).toHaveTextContent(
      'Saved on this tablet. Will send when online.',
    );
    expect(engine.fake.items[0]).toMatchObject({
      type: 'VISITOR_ENTRY_CREATE',
      status: 'PENDING',
      payload: {
        admitMode: 'PHONE_APPROVED',
        decidedByName: 'Neha Shah',
        unitIds: [11],
        mobile: '9876543210',
      },
    });
  });

  it('Guard Decision only when the society allows it; it is recorded through the engine', async () => {
    const { engine } = renderGate(<NewVisitorScreen />, {
      online: false,
      cache: { units, settings: testSettings({ approvalMode: 'GUARD_DISCRETION' }) },
    });
    await fillBasics();
    fireEvent.click(await screen.findByRole('button', { name: 'Guard decision' }));
    await waitFor(() =>
      expect(engine.fake.items[0]?.payload).toMatchObject({ admitMode: 'GUARD_DISCRETION' }),
    );
  });

  it('online with capturePhoto: a GUEST needs a photo; the photo goes to the media queue', async () => {
    const respond = vi.fn(async () => ({
      entries: [testEntry({ status: 'INSIDE' })],
      approverCounts: {},
      callFlat: false,
    }));
    const { engine } = renderGate(<NewVisitorScreen />, {
      respond,
      cache: { units, settings: testSettings({ capturePhoto: true }) },
    });
    await fillBasics();
    fireEvent.click(screen.getByRole('button', { name: /Approved on phone/ }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Name of the resident who said yes' }), {
      target: { value: 'Neha Shah' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Approved on phone/ }));
    expect(await screen.findByText('Take a photo of the visitor.')).toBeInTheDocument();
    const file = new File([new Uint8Array([1, 2, 3])], 'p.jpg', { type: 'image/jpeg' });
    await act(async () => {
      fireEvent.change(screen.getByTestId('gate-photo-file'), { target: { files: [file] } });
    });
    await waitFor(() => expect(engine.fake.photos.size).toBe(1));
    fireEvent.click(screen.getByRole('button', { name: /Approved on phone/ }));
    await waitFor(() => expect(respond).toHaveBeenCalled());
    const opts = (respond.mock.calls[0] as unknown as [string, unknown, { photoLocalId?: string }])[2];
    expect(opts.photoLocalId).toBe([...engine.fake.photos.keys()][0]);
    await waitFor(() => expect(screen.getByTestId('gate-takeover')).toHaveAttribute('data-kind', 'APPROVED'));
  });
});

describe('New Visitor: blacklist (BR-27-48)', () => {
  it('a BLOCK by mobile hash opens Blacklist Hit; Deny queues nothing', async () => {
    const hash = await offlineHash(testDevice.offlineSalt!, '9876543210');
    const { engine } = renderGate(<NewVisitorScreen />, {
      online: false,
      cache: {
        units,
        blacklist: [
          {
            id: 1,
            action: 'BLOCK',
            mobileHashOffline: hash,
            mobileLast4: '3210',
            vehicleNumber: null,
            personName: 'R K',
            reason: 'Theft in 2025',
          },
        ],
      },
    });
    await fillBasics();
    fireEvent.click(screen.getByRole('button', { name: /Approved on phone/ }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Name of the resident who said yes' }), {
      target: { value: 'Neha Shah' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Approved on phone/ }));
    const hit = await screen.findByTestId('gate-blacklist-hit');
    expect(screen.getByTestId('gate-takeover')).toHaveAttribute('data-kind', 'BLACKLIST');
    expect(screen.getByTestId('gate-takeover')).toHaveAttribute('aria-live', 'assertive');
    expect(hit).toHaveTextContent('Reason: Theft in 2025');
    expect(hit).toHaveTextContent('XXXXXX3210');
    expect(within(hit).getByRole('link', { name: /Call Society office/ })).toHaveAttribute(
      'href',
      'tel:02012345678',
    );
    fireEvent.click(within(hit).getByRole('button', { name: /Deny entry/ }));
    expect(screen.queryByTestId('gate-takeover')).not.toBeInTheDocument();
    expect(engine.fake.items).toHaveLength(0);
    expect(nameInput()).toHaveValue('');
  });

  it('a WATCH by vehicle warns; the guard confirms and the entry goes on', async () => {
    const { engine } = renderGate(<NewVisitorScreen />, {
      online: false,
      cache: {
        units,
        settings: testSettings({ approvalMode: 'GUARD_DISCRETION' }),
        blacklist: [
          {
            id: 2,
            action: 'WATCH',
            mobileHashOffline: null,
            mobileLast4: null,
            vehicleNumber: 'MH12AB1234',
            personName: null,
            reason: 'Parks badly',
          },
        ],
      },
    });
    await fillBasics();
    fireEvent.change(screen.getByRole('textbox', { name: /Vehicle number/ }), {
      target: { value: 'mh 12 ab 1234' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Guard decision' }));
    const warn = await screen.findByTestId('gate-watch-warning');
    expect(warn).toHaveTextContent('Parks badly');
    expect(engine.fake.items).toHaveLength(0);
    fireEvent.click(within(warn).getByRole('button', { name: 'I have checked. Continue' }));
    await waitFor(() => expect(engine.fake.items[0]?.payload).toMatchObject({ vehicleNumber: 'MH12AB1234' }));
  });

  it('a server VISITOR_BLACKLISTED also opens Blacklist Hit', async () => {
    const respond = vi.fn(async () => {
      throw new ApiError(422, 'VISITOR_BLACKLISTED', 'x');
    });
    renderGate(<NewVisitorScreen />, { respond, cache: { units } });
    await fillBasics();
    fireEvent.click(screen.getByRole('button', { name: 'Send for approval' }));
    expect(await screen.findByTestId('gate-blacklist-hit')).toHaveTextContent('Blocked by the society');
  });

  it('an EXPIRED cache turns the tablet check off and says so', async () => {
    renderGate(<NewVisitorScreen />, {
      cache: { units },
      state: { cache: { state: 'EXPIRED', lastBootstrapAt: 1, vehiclesAt: null } },
    });
    expect(await screen.findByTestId('gate-blacklist-off')).toBeInTheDocument();
  });
});

describe('New Visitor: recent visitors and errors', () => {
  it('fills the form from the recent strip, showing only a masked number', async () => {
    const engine = testEngine({ online: false, cache: { units } });
    await engine.recordEvent('VISITOR_ENTRY_CREATE', {
      clientEventId: '',
      visitorType: 'CAB',
      name: 'Sunil Driver',
      mobile: '9876543678',
      unitIds: [21],
      admitMode: 'PHONE_APPROVED',
      decidedByName: 'Neha',
    });
    renderGate(<NewVisitorScreen />, {}, engine);
    const strip = await screen.findByTestId('gate-recent');
    expect(strip).toHaveTextContent('98XXXXX678');
    expect(strip).not.toHaveTextContent('9876543678');
    await waitFor(() => expect(screen.getByTestId('gate-flat-picker')).toBeInTheDocument());
    fireEvent.click(within(strip).getByRole('button', { name: /Sunil Driver/ }));
    expect(nameInput()).toHaveValue('Sunil Driver');
    expect(mobileInput()).toHaveValue('9876543678');
    expect(screen.getByRole('radio', { name: /Cab/ })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByTestId('gate-flat-picked')).toHaveTextContent('B-201');
  });

  it('a refused photo upload says the photo could not be sent, never "entry not found"', async () => {
    const respond = vi.fn(async () => {
      throw new GatePhotoUploadError(404);
    });
    const { engine } = renderGate(<NewVisitorScreen />, {
      respond,
      cache: { units, settings: testSettings({ capturePhoto: true }) },
    });
    await fillBasics();
    const file = new File([new Uint8Array([1, 2, 3])], 'p.jpg', { type: 'image/jpeg' });
    await act(async () => {
      fireEvent.change(screen.getByTestId('gate-photo-file'), { target: { files: [file] } });
    });
    await waitFor(() => expect(engine.fake.photos.size).toBe(1));
    fireEvent.click(screen.getByRole('button', { name: 'Send for approval' }));
    const err = await screen.findByTestId('gate-form-error');
    expect(err).toHaveTextContent('The photo could not be sent.');
    expect(err).not.toHaveTextContent('not found');
  });

  it('leaving the screen removes a photo no entry took (no orphan media)', async () => {
    const { engine, unmount } = renderGate(<NewVisitorScreen />, {
      cache: { units, settings: testSettings({ capturePhoto: true }) },
    });
    await fillBasics();
    const file = new File([new Uint8Array([1, 2, 3])], 'p.jpg', { type: 'image/jpeg' });
    await act(async () => {
      fireEvent.change(screen.getByTestId('gate-photo-file'), { target: { files: [file] } });
    });
    await waitFor(() => expect(engine.fake.photos.size).toBe(1));
    unmount();
    await waitFor(() => expect(engine.fake.photos.size).toBe(0));
  });

  it('390 px: form fields can shrink (no page overflow from the input width)', async () => {
    renderGate(<NewVisitorScreen />, { cache: { units } });
    await screen.findByRole('button', { name: /^A/ });
    for (const box of [nameInput(), mobileInput()]) {
      expect(box).toHaveClass('w-full', 'min-w-0');
      expect(box.closest('label')).toHaveClass('min-w-0');
    }
  });

  it('maps a business error to a plain sentence with the reference', async () => {
    const respond = vi.fn(async () => {
      throw new ApiError(422, 'UNIT_NOT_FOUND', 'raw server text', undefined, 'req_9');
    });
    renderGate(<NewVisitorScreen />, { respond, cache: { units } });
    await fillBasics();
    fireEvent.click(screen.getByRole('button', { name: 'Send for approval' }));
    const err = await screen.findByTestId('gate-form-error');
    expect(err).toHaveTextContent('This flat is not active. Pick another flat.');
    expect(err).toHaveTextContent('Reference: req_9');
    expect(err).not.toHaveTextContent('raw server text');
  });
});

describe('New Visitor: Edit and resubmit from the Failure Queue (BR-27-31)', () => {
  it('opens prefilled; saving records a new event with the first time and discards the refused one', async () => {
    const engine = testEngine({ online: false, cache: { units } });
    engine.fake.items.push({
      seq: 7,
      clientEventId: 'old-1',
      type: 'VISITOR_ENTRY_CREATE',
      lane: 'A',
      status: 'REJECTED',
      attempts: 1,
      deviceRecordedAt: '2026-12-15T04:30:00.000Z',
      recordedByUserId: null,
      resultCode: 'UNIT_NOT_FOUND',
      resultEntityId: null,
      timeSuspect: false,
      payload: {
        clientEventId: 'old-1',
        deviceRecordedAt: '2026-12-15T04:30:00.000Z',
        visitorType: 'CAB',
        name: 'Sunil Driver',
        mobile: '9876543678',
        destination: 'UNIT',
        unitIds: [99],
        purpose: 'Pickup',
        admitMode: 'PHONE_APPROVED',
        decidedByName: 'Neha',
      },
    });
    search.current = new URLSearchParams('resend=old-1');
    try {
      renderGate(<NewVisitorScreen />, {}, engine);
      expect(await screen.findByTestId('gate-resend-note')).toHaveTextContent(
        'fixing an entry that was refused',
      );
      await waitFor(() => expect(nameInput()).toHaveValue('Sunil Driver'));
      expect(mobileInput()).toHaveValue('9876543678');
      expect(screen.getByRole('radio', { name: /Cab/ })).toHaveAttribute('aria-checked', 'true');
      // the flat that is gone is not offered: the guard picks the right one
      expect(screen.queryByTestId('gate-flat-picked')).not.toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: /^A/ }));
      fireEvent.click(screen.getByRole('button', { name: 'A-101' }));
      fireEvent.click(screen.getByRole('button', { name: /Approved on phone/ }));
      fireEvent.change(screen.getByRole('textbox', { name: 'Name of the resident who said yes' }), {
        target: { value: 'Neha Shah' },
      });
      fireEvent.click(screen.getByRole('button', { name: /Approved on phone/ }));
      await waitFor(() =>
        expect(engine.fake.items.find(i => i.clientEventId === 'old-1')?.status).toBe('DISCARDED'),
      );
      const fresh = engine.fake.items.find(i => i.clientEventId !== 'old-1')!;
      expect(fresh).toMatchObject({
        type: 'VISITOR_ENTRY_CREATE',
        status: 'PENDING',
        deviceRecordedAt: '2026-12-15T04:30:00.000Z',
        payload: { name: 'Sunil Driver', unitIds: [11], visitorType: 'CAB', purpose: 'Pickup' },
      });
      expect(fresh.payload.deviceRecordedAt).toBe('2026-12-15T04:30:00.000Z');
    } finally {
      search.current = new URLSearchParams();
    }
  });
});
