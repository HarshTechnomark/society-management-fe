import { beforeEach, describe, expect, it } from 'vitest';
import { api } from '@/lib/apiClient';
import { getMe, setMe } from '@/lib/auth';
import { err, mockApi, ok, resetAll, sampleMe } from '@/test/helpers';
import type { Membership } from '@/types/auth';
import {
  ensureActiveSociety,
  installSocietyAutoPick,
  lastSociety,
  resetSocietyAutoPick,
  societyToPick,
} from './societyAutoPick';

const membership = (societyId: number, over: Partial<Membership> = {}): Membership => ({
  societyId,
  societyName: `Society ${societyId}`,
  city: null,
  societyStatus: 'ACTIVE',
  memberId: 1,
  roleKey: 'family',
  roleName: 'Family member',
  roleScope: 'society',
  status: 'ACTIVE',
  ...over,
});

beforeEach(() => {
  resetAll();
  resetSocietyAutoPick();
  installSocietyAutoPick();
});

describe('societyToPick', () => {
  it('picks the only usable society, nothing when one is already active', () => {
    expect(societyToPick(sampleMe({ activeSocietyId: null, memberships: [membership(7)] }))).toBe(7);
    expect(societyToPick(sampleMe({ activeSocietyId: 7, memberships: [membership(7)] }))).toBeNull();
    expect(
      societyToPick(
        sampleMe({ activeSocietyId: null, memberships: [membership(7, { status: 'SUSPENDED' })] }),
      ),
    ).toBeNull();
  });

  it('with several societies picks only the last-used one', () => {
    const me = sampleMe({ activeSocietyId: null, memberships: [membership(1), membership(2)] });
    expect(societyToPick(me)).toBeNull();
    setMe(sampleMe({ activeSocietyId: 2 }));
    expect(lastSociety(101)).toBe(2);
    expect(societyToPick(me)).toBe(2);
  });
});

describe('403 SOCIETY_NOT_SELECTED', () => {
  it('selects the only society and retries the request once', async () => {
    const lonely = sampleMe({ activeSocietyId: null, memberships: [membership(3)] });
    const api_ = mockApi({
      'GET /me/units': [err(403, 'SOCIETY_NOT_SELECTED'), ok({ units: [] })],
      'GET /auth/me': ok(lonely),
      'POST /auth/switch-society': ok(sampleMe({ activeSocietyId: 3, memberships: [membership(3)] })),
      'GET /subscription/entitlements': ok({ features: [], limits: {} }),
    });
    await expect(api('/me/units')).resolves.toEqual({ units: [] });
    expect(api_.last('POST', '/auth/switch-society')?.body).toEqual({ societyId: 3 });
    expect(getMe()?.activeSocietyId).toBe(3);
  });

  it('does not pick between several societies and rethrows', async () => {
    const api_ = mockApi({
      'GET /me/units': err(403, 'SOCIETY_NOT_SELECTED'),
      'GET /auth/me': ok(sampleMe({ activeSocietyId: null, memberships: [membership(1), membership(2)] })),
    });
    await expect(api('/me/units')).rejects.toMatchObject({ code: 'SOCIETY_NOT_SELECTED' });
    expect(api_.last('POST', '/auth/switch-society')).toBeUndefined();
  });

  it('a refused switch is not tried again', async () => {
    const api_ = mockApi({
      'GET /me/units': err(403, 'SOCIETY_NOT_SELECTED'),
      'GET /auth/me': ok(sampleMe({ activeSocietyId: null, memberships: [membership(3)] })),
      'POST /auth/switch-society': err(403, 'MEMBERSHIP_NOT_ACTIVE'),
    });
    await expect(api('/me/units')).rejects.toMatchObject({ code: 'SOCIETY_NOT_SELECTED' });
    await expect(api('/me/units')).rejects.toMatchObject({ code: 'SOCIETY_NOT_SELECTED' });
    expect(api_.calls.filter(c => c.path === '/auth/switch-society')).toHaveLength(1);
  });

  it('ensureActiveSociety uses the given switcher', async () => {
    setMe(sampleMe({ activeSocietyId: null, memberships: [membership(4)] }));
    mockApi({});
    const seen: number[] = [];
    const done = await ensureActiveSociety({
      switcher: async id => {
        seen.push(id);
        const me = sampleMe({ activeSocietyId: id });
        setMe(me);
        return me;
      },
    });
    expect(done).toBe(true);
    expect(seen).toEqual([4]);
  });
});
