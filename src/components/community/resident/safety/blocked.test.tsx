import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '@/components/ui/Toast';
import { err, mockApi, ok, resetAll } from '@/test/helpers';
import { COMMUNITY_STANDARD, RESIDENT_KEYS, configRaw, setPlan, signIn } from '@/test/communityFixtures';
import { BlockedScreen } from './BlockedScreen';

vi.mock('next/navigation', async () => (await import('@/test/helpers')).navigationMock());

const block = (userId: number, displayName: string, unitLabel: string | null = 'B-1204') => ({
  userId,
  displayName,
  unitLabel,
  blockedAt: '2026-12-10T09:00:00.000Z',
});

beforeEach(() => {
  resetAll();
  signIn(RESIDENT_KEYS);
  setPlan(COMMUNITY_STANDARD);
});

describe('Blocked neighbours (spec 11.2, 8.9)', () => {
  it('lists blocked people with the date and unblocks one', async () => {
    const api = mockApi({
      'GET /community/config': ok(configRaw()),
      'GET /community/blocks': ok({ items: [block(412, 'Priya S.'), block(500, 'Sai R.', null)] }),
      'DELETE /community/blocks/412': ok({ blocked: false }),
    });
    render(
      <ToastProvider>
        <BlockedScreen />
      </ToastProvider>,
    );
    const list = await screen.findByTestId('blocked-list');
    expect(within(list).getByText('Priya S., B-1204')).toBeInTheDocument();
    expect(within(list).getByText('Sai R.')).toBeInTheDocument();
    expect(within(list).getAllByText('Blocked on 10 Dec 2026')).toHaveLength(2);
    expect(screen.getByRole('heading', { name: 'Blocked neighbours' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Unblock Priya S.' }));
    await waitFor(() => expect(screen.queryByText('Priya S., B-1204')).toBeNull());
    expect(api.last('DELETE', '/community/blocks/412')).toBeDefined();
    expect(screen.getByText('Priya S. is unblocked.')).toBeInTheDocument();
    expect(screen.getByText('Sai R.')).toBeInTheDocument();
  });

  it('empty list, load error with retry, and a failed unblock keeps the row', async () => {
    mockApi({
      'GET /community/config': ok(configRaw()),
      'GET /community/blocks': [ok({ items: [] })],
    });
    const { unmount } = render(<BlockedScreen />);
    expect(await screen.findByText('You have not blocked anyone.')).toBeInTheDocument();
    unmount();
    mockApi({
      'GET /community/config': ok(configRaw()),
      'GET /community/blocks': [err(500, 'INTERNAL_ERROR'), ok({ items: [block(412, 'Priya S.')] })],
      'DELETE /community/blocks/412': err(423, 'SOCIETY_SUSPENDED'),
    });
    render(
      <ToastProvider>
        <BlockedScreen />
      </ToastProvider>,
    );
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Retry|Try again/ }));
    expect(await screen.findByText('Priya S., B-1204')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Unblock Priya S.' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Unblock Priya S.' })).not.toBeDisabled());
    expect(screen.getByText('Priya S., B-1204')).toBeInTheDocument();
  });
});
