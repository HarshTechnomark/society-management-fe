import { fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { mockApi, navigationMock, ok } from '@/test/helpers';
import { renderGate, testEngine } from '../home/testing';
import { loadList } from './listCache';
import { NoticesScreen } from './NoticesScreen';
import type { GateNotice } from './types';

vi.mock('next/navigation', () => navigationMock());

const notice = (id: number, over: Partial<GateNotice> = {}): GateNotice => ({
  id,
  title: `Notice ${id}`,
  bodyText: `Body of notice ${id}`,
  category: 'MAINTENANCE',
  priority: null,
  isPinned: false,
  publishedAt: `2026-12-1${id}T03:00:00.000Z`,
  expiresAt: null,
  ...over,
});

describe('Notices (F20)', () => {
  it('online: last 20, pinned first; the copy is stored and read offline (read only)', async () => {
    mockApi({
      'GET /gate/notices': ok([notice(5), notice(4, { isPinned: true, priority: 'HIGH' }), notice(3)]),
    });
    const engine = testEngine();
    const first = renderGate(<NoticesScreen />, {}, engine);
    const rows = await screen.findAllByTestId('gate-notice-row');
    expect(rows.map(r => r.textContent)).toEqual([
      expect.stringContaining('Notice 4'),
      expect.stringContaining('Notice 5'),
      expect.stringContaining('Notice 3'),
    ]);
    expect(rows[0]).toHaveTextContent('Pinned');
    expect(rows[0]).toHaveTextContent('Important');
    fireEvent.click(screen.getByRole('button', { name: /Notice 5/ }));
    expect(screen.getByRole('button', { name: /Notice 5/ })).toHaveAttribute('aria-expanded', 'true');
    await waitFor(async () =>
      expect((await loadList<GateNotice[]>(engine, 'notices'))?.value).toHaveLength(3),
    );
    first.unmount();

    engine.fake.setOnline(false);
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    renderGate(<NoticesScreen />, {}, engine);
    expect(await screen.findByTestId('gate-daily-cached')).toHaveTextContent('No internet');
    await waitFor(() => expect(screen.getAllByTestId('gate-notice-row')).toHaveLength(3));
    expect(fetchSpy.mock.calls.filter(c => String(c[0]).includes('/gate/notices'))).toEqual([]);
  });

  it('offline without a stored copy says so', async () => {
    renderGate(<NoticesScreen />, { online: false });
    expect(await screen.findByTestId('gate-daily-nocache')).toBeInTheDocument();
    expect(screen.queryByTestId('gate-notices-empty')).not.toBeInTheDocument();
  });

  it('online with no notices shows the empty text', async () => {
    mockApi({ 'GET /gate/notices': ok([]) });
    renderGate(<NoticesScreen />);
    expect(await screen.findByTestId('gate-notices-empty')).toHaveTextContent('No notices for guards.');
  });
});
