import { waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { err, mockApi, ok, resetAll, sampleMe } from '@/test/helpers';
import { appConfigRaw, preferencesRaw, unitRaw, unitsRaw } from '@/test/residentFixtures';
import { getMe, setMe } from '@/lib/auth';
import { localeStore } from '@/lib/i18n/locale';
import { mapAppConfig } from '@/services/residentMappers';
import { appConfigStore, loadAppConfig } from './appConfig';
import { deriveAppConfig, deriveFeatures, deriveTabs, visibleTabs } from './features';
import { loadPreferences, preferencesStore, updatePreferences } from './preferences';
import {
  chooseActiveUnit,
  getActiveUnitId,
  loadUnits,
  onResidentScopeChange,
  onResidentScopeReset,
  setActiveUnit,
  switchSociety,
} from './units';

const OWNER = [
  'resident.home.view',
  'resident.dues.view',
  'resident.payments.view',
  'resident.visitors.view',
  'resident.helpdesk.view',
  'resident.notices.view',
  'resident.household.view',
];
const resident = (permissions = OWNER, features: string[] = []) => {
  const me = sampleMe({
    permissions,
    features,
    memberships: [
      {
        societyId: 1,
        societyName: 'Sky Heights CHS',
        city: 'Pune',
        societyStatus: 'ACTIVE',
        memberId: 9,
        roleKey: 'owner',
        roleName: 'Owner',
        roleScope: 'resident',
        status: 'ACTIVE',
      },
      {
        societyId: 2,
        societyName: 'Green Park CHS',
        city: 'Pune',
        societyStatus: 'ACTIVE',
        memberId: 10,
        roleKey: 'tenant',
        roleName: 'Tenant',
        roleScope: 'resident',
        status: 'ACTIVE',
      },
    ],
  });
  me.session.clientApp = 'RESIDENT';
  setMe(me);
  return me;
};

beforeEach(resetAll);

describe('tab visibility from permissions and plan (8.2, BR-25-12)', () => {
  it('shows Pay with dues or payments, Visitors only with a visitor feature, Help with home.view', () => {
    const f = deriveFeatures(OWNER, []);
    // notices is on every plan (README 2.2), so Community shows for a resident with notices.view
    expect(deriveTabs(OWNER, f, true)).toEqual(['HOME', 'PAY', 'HELP', 'COMMUNITY', 'PROFILE']);
    expect(f).toMatchObject({ dues: true, notices: true, sos: true, statement: false, helpdesk: false });
    const withGate = deriveFeatures(OWNER, ['visitor.pre_approved_invites']);
    expect(deriveTabs(OWNER, withGate, true)).toContain('VISITORS');
    // a family member without the Pay grant (US-25-5); Community needs a community feature in the plan
    const family = ['resident.home.view', 'resident.helpdesk.view'];
    expect(deriveTabs(family, deriveFeatures(family, []), true)).toEqual(['HOME', 'HELP', 'PROFILE']);
    const committee = deriveFeatures(family, ['governance.committee_terms']);
    expect(deriveTabs(family, committee, true)).toEqual(['HOME', 'HELP', 'COMMUNITY', 'PROFILE']);
    expect(deriveTabs([], deriveFeatures([], []), true)).toEqual(['HOME', 'PROFILE']);
    // no society yet (T25-13)
    expect(deriveTabs([], {}, false)).toEqual(['HOME', 'PROFILE']);
  });

  it('turns on module 26 areas from permission and plan, and needs both', () => {
    const f = deriveFeatures(
      ['resident.community.view', 'resident.polls.view'],
      ['community.community_feed', 'governance.polls_engine'],
    );
    expect(f.communityFeed).toBe(true);
    expect(f.lostFound).toBe(false);
    expect(deriveFeatures(['resident.polls.view'], ['community.community_feed']).communityFeed).toBe(false);
    expect(f.polls).toBe(true);
    expect(f.elections).toBe(false);
    // any permission of the list is enough
    expect(deriveFeatures(['resident.amenities.view'], ['approvals.unified_inbox']).approvalRequests).toBe(
      true,
    );
  });

  it('reads the visible tabs of app-config in the 11.1 order; a closed society shows none', () => {
    const c = mapAppConfig(appConfigRaw({}, ['PROFILE', 'HOME', 'HELP']));
    expect(visibleTabs(c)).toEqual(['HOME', 'HELP', 'PROFILE']);
    const closed = mapAppConfig(appConfigRaw({ society: { ...appConfigRaw().society, status: 'CLOSED' } }));
    expect(visibleTabs(closed)).toEqual([]);
    expect(visibleTabs(null)).toEqual([]);
  });

  it('builds the config on the client when the BFF route is missing (404)', async () => {
    resident(OWNER, ['visitor.walk_in_with_resident_approval']);
    mockApi({
      'GET /me/app-config': err(404, 'NOT_FOUND'),
      'GET /subscription/entitlements': ok({
        planCode: 'STANDARD',
        status: 'ACTIVE',
        generation: 1,
        features: ['visitor.walk_in_with_resident_approval'],
        readOnlyFeatures: [],
        flags: {},
      }),
    });
    const c = await loadAppConfig();
    expect(c?.derived).toBe(true);
    expect(visibleTabs(c)).toEqual(['HOME', 'PAY', 'VISITORS', 'HELP', 'COMMUNITY', 'PROFILE']);
    expect(c?.society?.name).toBe('Sky Heights CHS');
    const suspended = deriveAppConfig(
      { ...getMe()!, memberships: getMe()!.memberships.map(m => ({ ...m, societyStatus: 'SUSPENDED' })) },
      [],
    );
    expect(suspended.banner?.kind).toBe('SUSPENDED');
  });

  it('keeps other errors (the shell shows Retry)', async () => {
    resident();
    mockApi({ 'GET /me/app-config': err(500, 'INTERNAL_ERROR') });
    expect(await loadAppConfig()).toBeNull();
    expect(appConfigStore.get().error).toBeTruthy();
  });
});

describe('preferences (8.3, 8.4)', () => {
  it('applies language, text size and contrast to the page', async () => {
    resident();
    mockApi({
      'GET /me/preferences': ok(
        preferencesRaw({
          language: 'hi-IN',
          effectiveLanguage: 'hi-IN',
          textSize: 'LARGE',
          highContrast: true,
        }),
      ),
    });
    await loadPreferences();
    await waitFor(() => expect(localeStore.get()).toBe('hi-IN'));
    expect(document.documentElement.dataset.textSize).toBe('LARGE');
    expect(document.documentElement.dataset.contrast).toBe('high');
    expect(document.documentElement.lang).toBe('hi-IN');
  });

  it('sends only the changed fields with the version, and retries once after 409 STALE_VERSION', async () => {
    resident();
    const api = mockApi({
      'GET /me/preferences': [ok(preferencesRaw()), ok(preferencesRaw({ version: 9 }))],
      'PATCH /me/preferences': [
        err(409, 'STALE_VERSION'),
        ok(preferencesRaw({ version: 10, themeMode: 'DARK' })),
      ],
    });
    await loadPreferences();
    const p = await updatePreferences({ themeMode: 'DARK' });
    const patches = api.calls.filter(c => c.method === 'PATCH');
    expect(patches.map(c => c.body)).toEqual([
      { version: 6, themeMode: 'DARK' },
      { version: 9, themeMode: 'DARK' },
    ]);
    expect(p.version).toBe(10);
    expect(preferencesStore.get().prefs?.themeMode).toBe('DARK');
  });

  it('throws other errors', async () => {
    resident();
    mockApi({
      'GET /me/preferences': ok(preferencesRaw()),
      'PATCH /me/preferences': err(422, 'LOCALE_NOT_AVAILABLE'),
    });
    await loadPreferences();
    await expect(updatePreferences({ language: 'en-IN' })).rejects.toMatchObject({
      code: 'LOCALE_NOT_AVAILABLE',
    });
  });
});

describe('flats and the active flat (BR-25-7 to BR-25-11)', () => {
  it('chooses the current flat, else the stored default, else the first', () => {
    const units = unitsRaw().units.map(u => ({ ...(u as ReturnType<typeof unitRaw>), buildingName: null }));
    const mapped = units as unknown as Parameters<typeof chooseActiveUnit>[0];
    expect(chooseActiveUnit(mapped, 77, 51)).toBe(77);
    expect(chooseActiveUnit(mapped, 99, 51)).toBe(51);
    expect(chooseActiveUnit(mapped, null, 99)).toBe(51);
    expect(chooseActiveUnit([], null, 51)).toBeNull();
  });

  it('loads the flats, switches the active one and stores the default in the background', async () => {
    resident();
    const api = mockApi({
      'GET /me/units': ok(unitsRaw()),
      'PUT /me/active-unit': ok({ defaultUnitId: 77 }),
    });
    const seen = vi.fn();
    const off = onResidentScopeChange(seen);
    await loadUnits();
    expect(getActiveUnitId()).toBe(51);
    setActiveUnit(77);
    expect(getActiveUnitId()).toBe(77);
    expect(seen).toHaveBeenCalledWith({ kind: 'unit', unitId: 77 });
    await waitFor(() => expect(api.last('PUT', '/me/active-unit')?.body).toEqual({ unitId: 77 }));
    setActiveUnit(12345); // not mine: ignored
    expect(getActiveUnitId()).toBe(77);
    off();
  });

  it('falls back and tells the resident when the active flat is gone (BR-25-9)', async () => {
    resident();
    mockApi({ 'GET /me/units': [ok(unitsRaw()), ok(unitsRaw([unitRaw()]))], 'PUT /me/active-unit': ok({}) });
    const seen = vi.fn();
    const off = onResidentScopeChange(seen);
    await loadUnits();
    setActiveUnit(77);
    await loadUnits(true);
    expect(getActiveUnitId()).toBe(51);
    expect(seen).toHaveBeenCalledWith({ kind: 'unit-gone', label: 'A-0301' });
    off();
  });

  it('switches society: caches dropped before the request, then the new config and flats (BR-25-11)', async () => {
    resident();
    const order: string[] = [];
    const api = mockApi({
      'GET /me/units': ok(unitsRaw()),
      'GET /me/app-config': ok(appConfigRaw()),
      'POST /auth/switch-society': () => {
        order.push('switch');
        const next = sampleMe({ activeSocietyId: 2, permissions: OWNER });
        next.session.clientApp = 'RESIDENT';
        return ok(next);
      },
      'GET /subscription/entitlements': ok({
        planCode: 'STARTER',
        status: 'ACTIVE',
        generation: 1,
        features: [],
        readOnlyFeatures: [],
        flags: {},
      }),
    });
    await loadAppConfig();
    await loadUnits();
    const off = onResidentScopeReset(() => {
      order.push('reset');
      // a screen re-rendering during the reset asks for the flats again: nothing may be sent
      void loadUnits(true);
    });
    await switchSociety(2);
    off();
    expect(order).toEqual(['reset', 'switch']);
    // no screen reloaded the old society's flats between the reset and the switch (old flat → 404 on Home)
    const calls = api.calls.map(c => `${c.method} ${c.path}`);
    const sw = calls.indexOf('POST /auth/switch-society');
    expect(calls.slice(0, sw).filter(c => c === 'GET /me/units')).toHaveLength(1);
    expect(api.last('POST', '/auth/switch-society')?.body).toEqual({ societyId: 2 });
    expect(getMe()?.activeSocietyId).toBe(2);
    expect(appConfigStore.get().key).toBe('101:2');
    // every app-config read revalidates with the server (never a browser copy of another society or user)
    const inits = (api.fn.mock.calls as unknown as [string, RequestInit][]).filter(([u]) =>
      u.includes('/me/app-config'),
    );
    expect(inits.length).toBeGreaterThanOrEqual(2);
    for (const [, init] of inits) expect(init.cache).toBe('no-cache');
    expect(getActiveUnitId()).toBe(51);
  });

  it('keeps the old society when the switch is refused', async () => {
    resident();
    mockApi({
      'GET /me/units': ok(unitsRaw()),
      'GET /me/app-config': ok(appConfigRaw()),
      'POST /auth/switch-society': err(403, 'MEMBERSHIP_NOT_ACTIVE'),
    });
    await expect(switchSociety(2)).rejects.toMatchObject({ code: 'MEMBERSHIP_NOT_ACTIVE' });
    expect(getMe()?.activeSocietyId).toBe(1);
    await waitFor(() => expect(appConfigStore.get().config?.society?.id).toBe(1));
  });
});
