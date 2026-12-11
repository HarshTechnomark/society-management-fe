/** Resident inbox (spec 25 sections 11.5, 11.14, 11.2): rows open through the deep link router; read marks wait offline. */
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mockApi, navigationMock, ok, resetAll, router, sampleMe } from '@/test/helpers';
import { notificationRaw, pagination } from '@/test/communicationFixtures';
import { appConfigRaw, homeRaw, unitsRaw } from '@/test/residentFixtures';
import { resetAdminAppUrl } from '@/lib/resident/adminApp';
import { ToastProvider } from '@/components/ui/Toast';
import { setMe } from '@/lib/auth';
import { resetKvForTests } from '@/lib/resident/pwa/idb';
import { outboxStore } from '@/lib/resident/pwa/outbox';
import type { Membership } from '@/types/auth';
import { ResidentInbox } from './ResidentInbox';

vi.mock('next/navigation', () => navigationMock());

const inbox = (items: unknown[]) => ({
  data: items,
  extra: { pagination: pagination(items.length), unreadCount: items.length },
});
const wrap = () =>
  render(
    <ToastProvider>
      <ResidentInbox />
    </ToastProvider>,
  );
const membership = (societyId: number, societyName: string): Membership => ({
  societyId,
  societyName,
  city: 'Pune',
  societyStatus: 'ACTIVE',
  memberId: societyId * 10,
  roleKey: 'owner',
  roleName: 'Owner',
  roleScope: 'resident',
  status: 'ACTIVE',
});

beforeEach(() => {
  resetAll();
  resetKvForTests();
  outboxStore.set([]);
});
afterEach(() => {
  vi.unstubAllGlobals();
  Object.defineProperty(window.navigator, 'onLine', { configurable: true, get: () => true });
});

describe('resident inbox', () => {
  it('T25-45: a link of another society switches society first, then opens the approval page', async () => {
    const me = sampleMe({
      activeSocietyId: 1,
      memberships: [membership(1, 'Sky Heights CHS'), membership(2, 'Sunrise Towers')],
    });
    setMe(me);
    const api = mockApi({
      'GET /notifications': inbox([notificationRaw({ deepLink: '/visitors/9021?s=2&u=77' })]),
      'POST /notifications/77120/read': ok(),
      'POST /auth/switch-society': ok({ ...me, activeSocietyId: 2 }),
      'GET /subscription/entitlements': ok({ features: {} }),
      'GET /me/app-config': ok(appConfigRaw()),
      'GET /me/units': ok(unitsRaw()),
      'PUT /me/active-unit': ok({ defaultUnitId: 77 }),
    });
    wrap();
    await userEvent.click(await screen.findByRole('button', { name: /Approval needed/ }));
    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/resident/visitors/approval/9021'));
    expect(api.last('POST', '/auth/switch-society')?.body).toEqual({ societyId: 2 });
    expect(await screen.findByText(/Switched to Sunrise Towers/)).toBeInTheDocument();
  });

  it('marking read waits in the outbox while offline', async () => {
    setMe(sampleMe({ activeSocietyId: 1 }));
    const api = mockApi({ 'GET /notifications': inbox([notificationRaw({ deepLink: '/notices/12' })]) });
    wrap();
    const row = await screen.findByRole('button', { name: /Approval needed/ });
    Object.defineProperty(window.navigator, 'onLine', { configurable: true, get: () => false });
    await userEvent.click(row);
    await waitFor(() => expect(outboxStore.get()).toHaveLength(1));
    expect(outboxStore.get()[0]).toMatchObject({ kind: 'MARK_READ', path: '/notifications/77120/read' });
    expect(api.calls.some(c => c.method === 'POST')).toBe(false);
    expect(router.push).toHaveBeenCalledWith('/resident/community/notices/12');
  });

  describe('items of another app (`app` not null)', () => {
    const assign = vi.fn();
    beforeEach(() => {
      resetAdminAppUrl();
      assign.mockReset();
      vi.stubGlobal('location', { ...window.location, assign, origin: 'http://my.localhost:3200' });
    });
    const parkingAdmin = notificationRaw({
      title: 'Parking complaint escalated',
      deepLink: '/parking/violations/1',
      app: 'ADMIN',
    });

    it('opens the admin app for a committee member, never a resident path', async () => {
      setMe(sampleMe({ activeSocietyId: 1 }));
      const api = mockApi({
        'GET /notifications': inbox([parkingAdmin]),
        'POST /notifications/77120/read': ok(),
        'GET /me/home': ok(
          homeRaw({
            committee: {
              status: 'OK',
              pendingApprovals: 2,
              adminAppUrl: 'http://admin.localhost:3200/today',
            },
          }),
        ),
      });
      wrap();
      await userEvent.click(await screen.findByRole('button', { name: /Parking complaint escalated/ }));
      await waitFor(() =>
        expect(assign).toHaveBeenCalledWith('http://admin.localhost:3200/admin/parking?tab=violations'),
      );
      expect(router.push).not.toHaveBeenCalled();
      expect(api.last('GET', '/me/home')).toBeTruthy();
    });

    it('stays on the item without an admin app (no committee card) or for a gate / work link', async () => {
      setMe(sampleMe({ activeSocietyId: 1 }));
      mockApi({
        'GET /notifications': inbox([
          parkingAdmin,
          notificationRaw({ id: 77121, title: 'Shift note', deepLink: '/visitors/9', app: 'GATE' }),
        ]),
        'POST /notifications/77120/read': ok(),
        'POST /notifications/77121/read': ok(),
        'GET /me/home': ok(homeRaw()),
      });
      wrap();
      await userEvent.click(await screen.findByRole('button', { name: /Parking complaint escalated/ }));
      // the list reloads after the read mark: wait for the row again
      await userEvent.click(await screen.findByRole('button', { name: /Shift note/ }));
      await new Promise(r => setTimeout(r, 20));
      expect(assign).not.toHaveBeenCalled();
      expect(router.push).not.toHaveBeenCalled();
    });
  });
});
