import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { gateUpdate } from '@/lib/gate/device';
import { emptyCounts } from '@/lib/gate/state';
import { navigationMock } from '@/test/helpers';
import { renderGate, testConfig } from '../home/testing';

vi.mock('next/navigation', () => navigationMock()); // usePathname → '/' (Gate Home)
const applied = vi.hoisted(() => ({ fn: vi.fn(async () => undefined) }));
vi.mock('@/lib/gate/behaviour/update', async importOriginal => ({
  ...(await importOriginal<typeof import('@/lib/gate/behaviour/update')>()),
  applyGateUpdate: applied.fn,
}));

const withApp = (minAppVersion: string, latestAppVersion: string) => ({
  ...testConfig(),
  app: { minAppVersion, latestAppVersion },
});

beforeEach(() => {
  gateUpdate.set(false);
  applied.fn.mockClear();
});
afterEach(() => gateUpdate.set(false));

describe('app updates in the shell (BR-27-66)', () => {
  it('below minAppVersion: a blocking Update card that keeps SOS usable; Update now applies', async () => {
    renderGate(<p>Home</p>, { cache: { config: withApp('2.0.0', '2.0.0') } });
    const card = await screen.findByTestId('gate-update-required');
    expect(card).toHaveAttribute('role', 'dialog');
    expect(card).toHaveTextContent('Needed: 2.0.0 or newer');
    expect(within(card).getByTestId('gate-sos-quick')).toBeEnabled();
    fireEvent.click(within(card).getByTestId('gate-update-required-now'));
    expect(applied.fn).toHaveBeenCalledTimes(1);
  });

  it('below latestAppVersion: the blue banner only, nothing blocks', async () => {
    renderGate(<p>Home</p>, { cache: { config: withApp('1.0.0', '1.4.0') } });
    await waitFor(() =>
      expect(document.querySelector('[data-banner="update"]')).toHaveTextContent('A new version is ready'),
    );
    expect(screen.queryByTestId('gate-update-required')).not.toBeInTheDocument();
    expect(applied.fn).not.toHaveBeenCalled();
  });

  it('a downloaded version is applied by itself on Home with an empty outbox', async () => {
    renderGate(<p>Home</p>);
    act(() => gateUpdate.set(true));
    await waitFor(() => expect(applied.fn).toHaveBeenCalledTimes(1));
  });

  it('waits while entries are queued, offline, or a takeover is open', async () => {
    const { engine } = renderGate(<p>Home</p>);
    act(() => engine.fake.setState({ counts: { ...emptyCounts(), pending: 1, queued: 1 } }));
    act(() => gateUpdate.set(true));
    await act(async () => undefined);
    expect(applied.fn).not.toHaveBeenCalled();
    act(() => engine.fake.setState({ counts: emptyCounts(), connectivity: 'OFFLINE' }));
    await act(async () => undefined);
    expect(applied.fn).not.toHaveBeenCalled();
    act(() => engine.fake.setState({ connectivity: 'ONLINE' }));
    await waitFor(() => expect(applied.fn).toHaveBeenCalledTimes(1));
  });

  it('a required version is applied at once even with queued entries (they survive the reload)', async () => {
    const { engine } = renderGate(<p>Home</p>, { cache: { config: withApp('2.0.0', '2.0.0') } });
    act(() => engine.fake.setState({ counts: { ...emptyCounts(), pending: 3, queued: 3 } }));
    await screen.findByTestId('gate-update-required');
    act(() => gateUpdate.set(true));
    await waitFor(() => expect(applied.fn).toHaveBeenCalledTimes(1));
  });
});
