import { beforeEach, describe, expect, it } from 'vitest';
import { err, mockApi, ok, resetAll } from '@/test/helpers';
import {
  appConfigRaw,
  dataExportRaw,
  homeRaw,
  preferencesRaw,
  searchRaw,
  unitsRaw,
} from '@/test/residentFixtures';
import { ApiError } from '@/lib/apiClient';
import { residentService } from './resident.service';
import {
  mapAppConfig,
  mapCard,
  mapHome,
  mapPreferences,
  mapRelation,
  mapSearch,
  mapUnits,
} from './residentMappers';

beforeEach(resetAll);

describe('module 25 mappers (spec section 8 shapes)', () => {
  it('maps app-config with tabs, features, banner and attention', () => {
    const c = mapAppConfig(appConfigRaw());
    expect(c.society).toMatchObject({ id: 1, name: 'Sky Heights CHS', status: 'ACTIVE' });
    expect(c.tabs.filter(t => t.visible).map(t => t.key)).toEqual([
      'HOME',
      'PAY',
      'VISITORS',
      'HELP',
      'COMMUNITY',
      'PROFILE',
    ]);
    expect(c.features).toMatchObject({ dues: true, autopay: false, communityFeed: false });
    expect(c.features.groups).toBeUndefined();
    expect(c.attention).toEqual([
      { societyId: 2, societyName: 'Green Park CHS', unread: 4, pendingVisitors: 0 },
    ]);
    expect(c.banner).toBeNull();
    expect(
      mapAppConfig(appConfigRaw({ banner: { kind: 'CLOSED', textKey: 'banner.closed' }, tabs: [] })).banner,
    ).toEqual({ kind: 'CLOSED', textKey: 'banner.closed' });
    // a user with no society (T25-13)
    const none = mapAppConfig({
      ...appConfigRaw({ society: null, units: [], features: {} }, ['HOME', 'PROFILE']),
    });
    expect(none.society).toBeNull();
    expect(none.tabs.filter(t => t.visible).map(t => t.key)).toEqual(['HOME', 'PROFILE']);
    // variants: a plain list of tab keys, switches as 0/1, missing blocks get spec defaults
    const v = mapAppConfig({ tabs: ['home', 'PAY'], features: { dues: 1, pets: '0' } });
    expect(v.tabs).toEqual([
      { key: 'HOME', visible: true },
      { key: 'PAY', visible: true },
    ]);
    expect(v.features).toEqual({ dues: true, pets: false });
    expect(v.emergencyNumbers.national).toBe('112');
    expect(v.i18n.uiLocales).toEqual(['en-IN', 'hi-IN', 'mr-IN', 'gu-IN']);
  });

  it('maps preferences, dropping unknown layout keys and tips', () => {
    const p = mapPreferences(
      preferencesRaw({
        language: 'ta-IN',
        homeLayout: JSON.stringify({
          cardOrder: ['dues', 'bogus'],
          hiddenCards: ['tips'],
          quickActions: null,
        }),
        dismissedTips: ['addVehicle', 'nope'],
        lastSeenVersions: { whatsNew: '2026.10', x: '1' },
        highContrast: 1,
      }),
    );
    expect(p.language).toBeNull();
    expect(p.homeLayout).toEqual({ cardOrder: ['dues'], hiddenCards: ['tips'], quickActions: null });
    expect(p.dismissedTips).toEqual(['addVehicle']);
    expect(p.lastSeenVersions).toEqual({ whatsNew: '2026.10' });
    expect(p.highContrast).toBe(true);
    expect(p.version).toBe(6);
    expect(p.defaultUnitBySociety).toEqual({ '1': 51 });
  });

  it('maps units and relations', () => {
    const u = mapUnits(unitsRaw());
    expect(u.defaultUnitId).toBe(51);
    expect(u.units.map(x => [x.label, x.relation, x.outstandingPaise])).toEqual([
      ['B-1204', 'OWNER', 680900],
      ['A-0301', 'TENANT', null],
    ]);
    expect(mapRelation('co-owner')).toBe('CO_OWNER');
    expect(mapRelation('FAMILY_MEMBER')).toBe('FAMILY');
  });

  it('maps every home card by status: OK, EMPTY, HIDDEN with reason, ERROR with code', () => {
    const h = mapHome(homeRaw({ issues: { status: 'ERROR', code: 'UPSTREAM_TIMEOUT' } }));
    expect(h.unitId).toBe(51);
    expect(h.cards.dues).toMatchObject({ status: 'OK', outstandingPaise: 680900, payEnabled: true });
    expect(h.cards.upcoming).toEqual({ status: 'EMPTY', items: [] });
    expect(h.cards.dailyHelp).toEqual({ status: 'HIDDEN', reason: 'NOT_IN_PLAN' });
    expect(h.cards.issues).toEqual({ status: 'ERROR', code: 'UPSTREAM_TIMEOUT' });
    expect(h.cards.snapshot).toMatchObject({
      status: 'OK',
      balance: { totalPaise: 124730900 },
      buildingIssuesOpen: 1,
    });
    expect(h.cards.layout).toMatchObject({ status: 'OK', simpleMode: false });
    expect(mapCard({ status: 'weird' }, () => ({}))).toEqual({ status: 'ERROR', code: 'UPSTREAM_ERROR' });
    expect(mapCard({ status: 'HIDDEN', reason: 'x' }, () => ({}))).toEqual({
      status: 'HIDDEN',
      reason: 'NOT_APPLICABLE',
    });
  });

  it('maps search results and drops unknown types', () => {
    const s = mapSearch({ ...searchRaw(), results: [...searchRaw().results, { type: 'POST', id: 1 }] });
    expect(s.results.map(r => [r.type, r.deepLink])).toEqual([
      ['NOTICE', '/community/notices/290'],
      ['TICKET', '/help/issues/508'],
      ['DOCUMENT', '/community/documents?doc=44'],
    ]);
    expect(s.skipped).toEqual(['AMENITY']);
  });
});

describe('residentService', () => {
  it('calls the BFF routes with the spec queries and bodies', async () => {
    const api = mockApi({
      'GET /me/app-config': ok(appConfigRaw()),
      'GET /me/preferences': ok(preferencesRaw()),
      'PATCH /me/preferences': ok(preferencesRaw({ version: 7, language: 'hi-IN' })),
      'GET /me/units': ok(unitsRaw()),
      'PUT /me/active-unit': ok({ defaultUnitId: 77 }),
      'GET /me/home': ok(homeRaw()),
      'GET /me/search': ok(searchRaw()),
      'POST /me/data-export': ok({
        status: 'QUEUED',
        requestedAt: '2026-10-30T04:20:00.000Z',
        canRequestAfter: '2026-10-31T04:20:00.000Z',
      }),
      'GET /me/data-export': ok(dataExportRaw()),
      'GET /me/data-export/download-url': ok({
        url: 'https://files.test/x.zip',
        expiresAt: '2026-10-30T04:30:00.000Z',
        fileName: 'societyapp-my-data-2026-10-30.zip',
        sizeBytes: 483211,
      }),
    });
    expect((await residentService.appConfig()).society?.name).toBe('Sky Heights CHS');
    expect((await residentService.updatePreferences(6, { language: 'hi-IN' })).version).toBe(7);
    expect(api.last('PATCH', '/me/preferences')?.body).toEqual({ version: 6, language: 'hi-IN' });
    expect(await residentService.setActiveUnit(77)).toBe(77);
    expect(api.last('PUT', '/me/active-unit')?.body).toEqual({ unitId: 77 });

    await residentService.home({ unitId: 51, cards: ['dues', 'visitors'], touch: true });
    const url = new URL(String(api.fn.mock.calls.at(-1)?.[0]));
    expect(url.searchParams.get('unitId')).toBe('51');
    expect(url.searchParams.get('cards')).toBe('dues,visitors');
    expect(url.searchParams.get('touch')).toBe('1');

    await residentService.search({ q: '  lift ', types: ['TICKET', 'NOTICE'] });
    const s = new URL(String(api.fn.mock.calls.at(-1)?.[0]));
    expect(s.searchParams.get('q')).toBe('lift');
    expect(s.searchParams.get('types')).toBe('TICKET,NOTICE');

    // 202 answer of README 2.6: status, requestedAt and canRequestAfter only
    expect(await residentService.requestDataExport()).toMatchObject({
      status: 'QUEUED',
      readyAt: null,
      sizeBytes: null,
    });
    const exportCall = api.fn.mock.calls.find(
      c => String(c[0]).endsWith('/me/data-export') && c[1]?.method === 'POST',
    );
    expect((exportCall?.[1]?.headers as Record<string, string>)['Idempotency-Key']).toBeTruthy();
    expect((await residentService.dataExport()).expiresAt).toBe('2026-11-06T04:23:41.000Z');
    expect((await residentService.dataExportDownloadUrl()).fileName).toBe(
      'societyapp-my-data-2026-10-30.zip',
    );
  });

  it('throws the API errors for the screen to show', async () => {
    mockApi({ 'GET /me/data-export/download-url': err(409, 'EXPORT_NOT_READY') });
    await expect(residentService.dataExportDownloadUrl()).rejects.toBeInstanceOf(ApiError);
  });
});
