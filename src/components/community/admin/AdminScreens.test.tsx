import { render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '@/components/ui/Toast';
import { mockApi, ok, resetAll } from '@/test/helpers';
import {
  COMMUNITY_STANDARD,
  MODERATOR_KEYS,
  lostFoundRaw,
  pageOf,
  setPlan,
  signIn,
  summaryRaw,
} from '@/test/communityFixtures';
import {
  EventsAdminScreen,
  GroupsAdminScreen,
  LostFoundAdminScreen,
  MarketplaceAdminScreen,
  ModerationScreen,
  PostsAdminScreen,
  RestrictionsScreen,
  SettingsScreen,
} from './AdminScreens';

vi.mock('next/navigation', async () => (await import('@/test/helpers')).navigationMock());

const wrap = (ui: ReactNode) => render(<ToastProvider>{ui}</ToastProvider>);

beforeEach(() => {
  resetAll();
  setPlan(COMMUNITY_STANDARD);
});

describe('Admin community section gate', () => {
  const screens = [
    ['moderation', ModerationScreen],
    ['posts', PostsAdminScreen],
    ['events', EventsAdminScreen],
    ['marketplace', MarketplaceAdminScreen],
    ['groups', GroupsAdminScreen],
    ['lost and found', LostFoundAdminScreen],
    ['restrictions', RestrictionsScreen],
    ['settings', SettingsScreen],
  ] as const;

  it.each(screens)('%s: no community permission shows "no access" and makes no call', async (_, Screen) => {
    signIn(['facility.view'], 'ADMIN');
    const api = mockApi({});
    wrap(<Screen />);
    expect(await screen.findByText('You do not have access')).toBeInTheDocument();
    expect(api.calls.filter(c => c.path.startsWith('/community') || c.path.startsWith('/society'))).toEqual(
      [],
    );
  });

  it('with the permission the screen loads its list', async () => {
    signIn(MODERATOR_KEYS, 'ADMIN');
    const api = mockApi({
      'GET /community/admin/summary': ok(summaryRaw()),
      'GET /community/lost-found': ok(pageOf([lostFoundRaw()])),
    });
    wrap(<LostFoundAdminScreen />);
    expect(await screen.findByTestId('lf-row-640')).toBeInTheDocument();
    expect(api.calls.some(c => c.path === '/community/lost-found')).toBe(true);
  });
});
