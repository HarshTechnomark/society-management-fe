/** Incident report (F14): tiles, checks, flat picker, up to 5 photos through the media queue, INCIDENT_CREATE, 5.9 prefill and offer. */
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { navigationMock, router } from '@/test/helpers';
import { ApiError } from '@/lib/apiClient';
import { gateClock } from '@/lib/gate/clock';
import type { OutboxView } from '@/lib/gate/engine.types';
import { renderGate, testConfig, testEngine } from '../home/testing';
import { incidentDraft } from './incident';
import { IncidentOfferButton } from './IncidentOfferButton';
import { IncidentScreen } from './IncidentScreen';

vi.mock('next/navigation', () => navigationMock());

const NOW = Date.parse('2026-12-16T06:30:00Z');
const units = [
  { id: 41, label: 'A-101', buildingId: 1, floor: 1, approverCount: 1 },
  { id: 42, label: 'A-102', buildingId: 1, floor: 1, approverCount: 1 },
];
beforeEach(() => {
  vi.spyOn(gateClock, 'now').mockImplementation(() => NOW);
  router.push.mockReset();
  incidentDraft.clear();
});
afterEach(() => vi.restoreAllMocks());

const photo = (name: string) => new File(['x'], name, { type: 'image/jpeg' });

describe('Incident report', () => {
  it('checks the form, then sends INCIDENT_CREATE at this gate with flats and photos', async () => {
    const respond = vi.fn(async () => ({ id: 71, duplicate: false }));
    const { engine } = renderGate(<IncidentScreen />, {}, testEngine({ respond, cache: { units } }));
    fireEvent.click(await screen.findByTestId('gate-incident-send'));
    expect(await screen.findByText(/Choose what happened\./)).toBeInTheDocument();
    expect(screen.getByText(/Write a title of 5 to 150 letters\./)).toBeInTheDocument();
    expect(engine.fake.items).toHaveLength(0);

    fireEvent.click(screen.getByRole('button', { name: /Theft/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Critical' }));
    fireEvent.change(screen.getByRole('textbox', { name: /Title/ }), { target: { value: 'Cycle stolen' } });
    fireEvent.change(screen.getByRole('textbox', { name: /in detail/ }), {
      target: { value: 'A cycle was taken from the parking.' },
    });
    expect(screen.getByRole('button', { name: /At this gate \(Main Gate\)/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    fireEvent.click(await screen.findByRole('button', { name: 'A-101' }));
    const input = screen.getByTestId('gate-evidence-input');
    fireEvent.change(input, { target: { files: [photo('1.jpg'), photo('2.jpg')] } });
    await waitFor(() => expect(engine.fake.photos.size).toBe(2));
    expect(screen.getByRole('button', { name: /Add photo \(2\/5\)/ })).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('gate-incident-send'));
    await waitFor(() =>
      expect(engine.fake.items[0]).toMatchObject({ type: 'INCIDENT_CREATE', status: 'APPLIED' }),
    );
    expect(engine.fake.items[0].payload).toMatchObject({
      category: 'THEFT',
      severity: 'CRITICAL',
      title: 'Cycle stolen',
      locationNodeId: 77,
      involvedUnitIds: [41],
      occurredAt: new Date(NOW).toISOString(),
    });
    const opts = (
      respond.mock.calls[0] as unknown as [
        string,
        unknown,
        { photoLocalId: string; morePhotoLocalIds: string[] },
      ]
    )[2];
    expect(opts.photoLocalId).toEqual(expect.any(String));
    expect(opts.morePhotoLocalIds).toHaveLength(1);
    expect(await screen.findByText(/Incident reported/)).toBeInTheDocument();
  });

  it('offline it is saved on the tablet; elsewhere needs a place; a refusal is a sentence', async () => {
    const engine = testEngine({ online: false });
    renderGate(<IncidentScreen />, {}, engine);
    fireEvent.click(await screen.findByRole('button', { name: /Fight/ }));
    fireEvent.change(screen.getByRole('textbox', { name: /Title/ }), { target: { value: 'Fight at gate' } });
    fireEvent.change(screen.getByRole('textbox', { name: /in detail/ }), {
      target: { value: 'Two drivers fought near the barrier.' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Somewhere else/ }));
    fireEvent.click(screen.getByTestId('gate-incident-send'));
    expect(await screen.findByText(/Write the place\./)).toBeInTheDocument();
    fireEvent.change(screen.getByRole('textbox', { name: 'Place' }), { target: { value: 'Car park' } });
    fireEvent.click(screen.getByTestId('gate-incident-send'));
    await waitFor(() =>
      expect(engine.fake.items[0]).toMatchObject({ type: 'INCIDENT_CREATE', status: 'PENDING' }),
    );
    expect(engine.fake.items[0].payload).toMatchObject({ locationText: 'Car park' });
    expect(engine.fake.items[0].payload).not.toHaveProperty('locationNodeId');
    expect(await screen.findByText(/Saved on this tablet/)).toBeInTheDocument();
  });

  it('a server refusal shows a translated sentence', async () => {
    const respond = async () => {
      throw new ApiError(422, 'LOCATION_INVALID', 'server text');
    };
    const { engine } = renderGate(<IncidentScreen />, {}, testEngine({ respond }));
    incidentDraft.clear();
    fireEvent.click(await screen.findByRole('button', { name: /Damage/ }));
    fireEvent.change(screen.getByRole('textbox', { name: /Title/ }), { target: { value: 'Barrier hit' } });
    fireEvent.change(screen.getByRole('textbox', { name: /in detail/ }), {
      target: { value: 'A car hit the barrier.' },
    });
    fireEvent.click(screen.getByTestId('gate-incident-send'));
    expect(await screen.findByText(/Choose a valid place\./)).toBeInTheDocument();
    expect(screen.queryByText('server text')).not.toBeInTheDocument();
    expect(engine.fake.items[0].status).toBe('REJECTED');
  });

  it('a 5.9 offer from the failure queue opens the form prefilled', async () => {
    const view: OutboxView = {
      seq: 3,
      clientEventId: 'c-3',
      type: 'VISITOR_ENTRY_CREATE',
      lane: 'A',
      status: 'REJECTED',
      attempts: 1,
      deviceRecordedAt: '2026-12-16T06:00:00.000Z',
      recordedByUserId: null,
      resultCode: 'VISITOR_BLACKLISTED',
      resultEntityId: null,
      timeSuspect: false,
      payload: { name: 'Rakesh Kumar' },
    };
    const { unmount } = renderGate(<IncidentOfferButton view={view} unitLabel="A-101" />);
    fireEvent.click(await screen.findByRole('button', { name: /Report incident/ }));
    expect(router.push).toHaveBeenCalledWith('/gate/incident');
    unmount();
    renderGate(<IncidentScreen />);
    expect(await screen.findByText(/Filled in from the failed entry/)).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: /Title/ })).toHaveValue('Blocked visitor was let in');
    expect(screen.getByRole('button', { name: /Trespass/ })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: /High/ })).toHaveAttribute('aria-pressed', 'true');
    expect(incidentDraft.peek()).toBeNull();
  });

  it('no offer button for items without an offer, or without the plan feature', async () => {
    const base: OutboxView = {
      seq: 1,
      clientEventId: 'c-1',
      type: 'VISITOR_ENTRY_CREATE',
      lane: 'A',
      status: 'REJECTED',
      attempts: 1,
      deviceRecordedAt: '2026-12-16T06:00:00.000Z',
      recordedByUserId: null,
      resultCode: 'UNIT_NOT_FOUND',
      resultEntityId: null,
      timeSuspect: false,
      payload: {},
    };
    const { unmount } = renderGate(<IncidentOfferButton view={base} />);
    expect(screen.queryByRole('button', { name: /Report incident/ })).not.toBeInTheDocument();
    unmount();
    const engine = testEngine({ cache: { config: testConfig({ incidents: false }) } });
    renderGate(<IncidentScreen />, {}, engine);
    expect(await screen.findByText(/Incident reports are not in the society's plan/)).toBeInTheDocument();
    expect(within(document.body).queryByTestId('gate-incident-send')).not.toBeInTheDocument();
  });
});
