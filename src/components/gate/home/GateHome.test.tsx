import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setMe } from '@/lib/auth';
import { createFakeEngine } from '@/lib/gate/fakeEngine';
import { mockApi, navigationMock, ok, sampleMe } from '@/test/helpers';
import { homeCounters, localDelta } from './counters';
import { GateHome, resetHomeSummary } from './GateHome';
import { renderGate, testConfig } from './testing';
import { MAIN_TILES, visibleTiles } from './tiles';
import type { OutboxView } from '@/lib/gate/engine.types';

vi.mock('next/navigation', () => navigationMock());

const summary = {
  gateNodeId: 77,
  insideNow: 5,
  waitingNow: 2,
  overstayNow: 1,
  parcelsAtGate: 3,
  keysOut: 0,
  openSos: 0,
  roundsDueNext2h: 0,
  onDutyGuards: 2,
};

beforeEach(() => {
  resetHomeSummary();
});
afterEach(() => setMe(null));

describe('Gate Home tiles', () => {
  it('shows the main tiles, the SOS tile and "Coming soon" for later screens; More opens the rest', async () => {
    mockApi({ 'GET /gate/summary': ok(summary) });
    renderGate(<GateHome />);
    expect(screen.getByTestId('gate-sos-tile')).toBeInTheDocument();
    expect(await screen.findByTestId('gate-tile-newVisitor')).toHaveAttribute('href', '/gate/visitors/new');
    expect(screen.getByTestId('gate-tile-scanPass')).toHaveAttribute('href', '/gate/pass');
    expect(screen.getByTestId('gate-tile-inside')).toHaveAttribute('href', '/gate/inside');
    expect(screen.getByTestId('gate-tile-vehicles')).toHaveAttribute('href', '/gate/vehicles');
    expect(screen.getByTestId('gate-tile-delivery')).toHaveAttribute('href', '/gate/deliveries');
    expect(screen.queryByTestId('gate-more')).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId('gate-tile-more'));
    const more = screen.getByTestId('gate-more');
    expect(within(more).getByTestId('gate-tile-amenities')).toHaveAttribute('href', '/gate/amenities');
    expect(within(more).getByTestId('gate-tile-emergency')).toHaveAttribute('href', '/gate/emergency');
    expect(within(more).getByTestId('gate-tile-keys')).toHaveAttribute('href', '/gate/keys');
    expect(within(more).getByTestId('gate-tile-moves')).toHaveAttribute('href', '/gate/moves');
    expect(within(more).getByTestId('gate-tile-notices')).toHaveAttribute('href', '/gate/notices');
    expect(screen.getByTestId('gate-end-shift')).toHaveTextContent('End shift');
  });

  it('hides a tile when the plan feature or the permission is missing', async () => {
    mockApi({ 'GET /gate/summary': ok(summary) });
    setMe(sampleMe({ permissions: ['gate.visitors.view', 'gate.visitors.create', 'gate.sos.create'] }));
    renderGate(<GateHome />, { cache: { config: testConfig({ preApproved: false }) } });
    expect(await screen.findByTestId('gate-tile-newVisitor')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByTestId('gate-tile-scanPass')).not.toBeInTheDocument());
    expect(screen.queryByTestId('gate-tile-vehicles')).not.toBeInTheDocument();
    expect(screen.queryByTestId('gate-tile-patrol')).not.toBeInTheDocument();
    expect(screen.getByTestId('gate-sos-tile')).toBeInTheDocument();
  });

  it('pure tile rule: unknown config shows the tile, a false flag hides it', () => {
    const all = visibleTiles(MAIN_TILES, null, () => true);
    expect(all.map(t => t.id)).toContain('patrol');
    const cfg = testConfig({ patrol: false }).features;
    expect(visibleTiles(MAIN_TILES, cfg, () => true).map(t => t.id)).not.toContain('patrol');
    expect(visibleTiles(MAIN_TILES, cfg, k => k !== 'gate.visitors.view').map(t => t.id)).not.toContain(
      'inside',
    );
  });
});

describe('Gate Home counters', () => {
  it('adds what this tablet has not sent yet to GET /gate/summary', async () => {
    mockApi({ 'GET /gate/summary': ok(summary) });
    const { engine } = renderGate(<GateHome />);
    expect(await screen.findByText('5')).toBeInTheDocument();
    await act(async () => {
      await engine.recordEvent(
        'VISITOR_ENTRY_CREATE',
        {
          clientEventId: '',
          visitorType: 'GUEST',
          name: 'Anil',
          admitMode: 'GUARD_DISCRETION',
          destination: 'SOCIETY_OFFICE',
        },
        { direct: false },
      );
    });
    await waitFor(() => expect(screen.getByTestId('gate-count-inside')).toHaveTextContent('6'));
    expect(screen.getByTestId('gate-count-queued')).toHaveTextContent('1');
    expect(screen.getByTestId('gate-count-parcels')).toHaveTextContent('3');
  });

  it('offline: keeps the last counts with their time, or says they will show', async () => {
    renderGate(<GateHome />, { online: false });
    expect(screen.getByTestId('gate-count-note')).toHaveTextContent('Counts will show when online.');
    expect(screen.getByTestId('gate-count-inside')).toHaveTextContent('–');
  });

  it('pure counter rule', () => {
    const view = (type: OutboxView['type'], status: OutboxView['status'], payload = {}): OutboxView => ({
      seq: 1,
      clientEventId: 'x',
      type,
      lane: 'A',
      status,
      attempts: 0,
      deviceRecordedAt: '2026-12-16T06:00:00Z',
      recordedByUserId: null,
      resultCode: null,
      resultEntityId: null,
      timeSuspect: false,
      payload,
    });
    const d = localDelta([
      view('PASS_ADMIT', 'PENDING'),
      view('VISITOR_ENTRY_CREATE', 'PENDING', { admitMode: 'REQUEST_APPROVAL' }),
      view('VISITOR_ENTRY_EXIT', 'HELD'),
      view('VISITOR_ENTRY_EXIT', 'APPLIED'),
      view('SOS_RAISE', 'PENDING'),
    ]);
    expect(d).toEqual({ entered: 1, exited: 1, sos: 1 });
    expect(homeCounters({ ...summary, insideNow: 0 }, { entered: 0, exited: 2, sos: 0 }).insideNow).toBe(0);
    expect(homeCounters(null, d).openSos).toBe(1);
  });
});

describe('SOS tile (BR-27-51)', () => {
  it('online: picks a category and sends SOS_RAISE at once', async () => {
    mockApi({ 'GET /gate/summary': ok(summary) });
    const respond = vi.fn(async () => ({ id: 5 }));
    const { engine } = renderGate(<GateHome />, { respond });
    fireEvent.click(screen.getByTestId('gate-sos-tile'));
    fireEvent.click(within(screen.getByTestId('gate-sos-choose')).getByRole('button', { name: /Fire/ }));
    await waitFor(() => expect(screen.getByTestId('gate-takeover')).toHaveAttribute('data-kind', 'SOS'));
    expect(screen.getByTestId('gate-takeover')).toHaveTextContent('SOS sent.');
    expect(engine.fake.items[0]).toMatchObject({
      type: 'SOS_RAISE',
      status: 'APPLIED',
      payload: { category: 'FIRE' },
    });
  });

  it('offline: queues SOS_RAISE and shows the SOS Offline screen with tel: buttons', async () => {
    const { engine } = renderGate(<GateHome />, { online: false });
    fireEvent.click(screen.getByTestId('gate-sos-tile'));
    fireEvent.click(within(screen.getByTestId('gate-sos-choose')).getByRole('button', { name: /Medical/ }));
    const off = await screen.findByTestId('gate-sos-offline');
    await within(off).findByText(/Society office/);
    expect(screen.getByTestId('gate-takeover')).toHaveAttribute('data-kind', 'SOS_OFFLINE');
    expect(screen.getByTestId('gate-takeover')).toHaveAttribute('aria-live', 'assertive');
    expect(off).toHaveTextContent('No internet. Nobody has been alerted yet. Call now.');
    const hrefs = within(off)
      .getAllByRole('link')
      .map(a => a.getAttribute('href'));
    expect(hrefs).toEqual(['tel:112', 'tel:100', 'tel:101', 'tel:108', 'tel:02012345678']);
    expect(engine.fake.items[0]).toMatchObject({ type: 'SOS_RAISE', status: 'PENDING' });
  });

  it('is shown even without any other tile', () => {
    setMe(sampleMe({ permissions: [] }));
    render(<></>);
    renderGate(<GateHome />, { online: false, cache: { config: testConfig({ walkIn: false }) } });
    expect(screen.getByTestId('gate-sos-tile')).toBeVisible();
    expect(createFakeEngine).toBeDefined();
  });
});
