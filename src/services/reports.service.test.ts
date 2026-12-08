import { beforeEach, describe, expect, it } from 'vitest';
import { ApiError } from '@/lib/apiClient';
import { err, mockApi, ok, resetAll } from '@/test/helpers';
import {
  catalogueRaw,
  definitionRaw,
  doneJobRaw,
  exportJobRaw,
  kpiRaw,
  pageOf,
  platformTrendRaw,
  reconciliationRaw,
  runRaw,
  savedReportRaw,
  scheduleRaw,
  todayRaw,
  trendRaw,
} from '@/test/reportsFixtures';
import { committeePackService, reconciliationService } from './reports.checks';
import { dashboardsService, platformKpisService } from './reports.dashboards';
import { exportsService } from './reports.exports';
import { reportsService } from './reports.runner';
import { savedReportsService, schedulesService } from './reports.saved';
import {
  json,
  listOf,
  mapCheck,
  mapDefinition,
  mapDrill,
  mapExportJob,
  mapReconciliation,
  mapReportResult,
  mapSavedReport,
  mapSchedule,
  mapTile,
  mapToday,
  pctStr,
  strList,
  tileValue,
} from './reportsMappers';

beforeEach(() => resetAll());

type Api = ReturnType<typeof mockApi>;
const lastUrl = (api: Api) => new URL(String(api.fn.mock.calls.at(-1)?.[0]));
const lastHeaders = (api: Api) =>
  ((api.fn.mock.calls.at(-1)?.[1] as RequestInit).headers ?? {}) as Record<string, string>;
const header = (api: Api, name: string) =>
  Object.entries(lastHeaders(api)).find(([h]) => h.toLowerCase() === name)?.[1];
const hasIdem = (api: Api) => header(api, 'idempotency-key') !== undefined;

describe('reports mappers: helpers', () => {
  it('reads JSON text, lists, percent strings and tile values', () => {
    expect(json('{"a":1}')).toEqual({ a: 1 });
    expect(json('nope')).toBeNull();
    expect(strList('["CSV","PDF"]')).toEqual(['CSV', 'PDF']);
    expect(strList('a, b ,')).toEqual(['a', 'b']);
    expect(listOf({ items: [1] })).toEqual([1]);
    expect(listOf({ rows: [2] })).toEqual([2]);
    expect(listOf([3])).toEqual([3]);
    expect(pctStr(84.5)).toBe('84.5');
    expect(pctStr('85.0')).toBe('85.0');
    expect(pctStr(null)).toBeNull();
    expect(tileValue('1250000', 'PAISE')).toBe(1250000);
    expect(tileValue(85, 'PERCENT')).toBe('85.0');
    expect(tileValue(null, 'COUNT')).toBeNull();
  });

  it('maps drills: report, route, a row drill without a type, and nothing', () => {
    expect(
      mapDrill({ type: 'REPORT', reportKey: 'finance.defaulters', params: { preset: 'TODAY' } }),
    ).toEqual({
      type: 'REPORT',
      reportKey: 'finance.defaulters',
      params: { preset: 'TODAY' },
    });
    expect(mapDrill({ type: 'ROUTE', route: '/issues' })).toEqual({ type: 'ROUTE', route: '/issues' });
    expect(mapDrill({ reportKey: 'finance.ageing_by_unit', params: '{"unitId":101}' })).toEqual({
      type: 'REPORT',
      reportKey: 'finance.ageing_by_unit',
      params: { unitId: 101 },
    });
    expect(mapDrill(null)).toBeNull();
    expect(mapDrill({ type: 'REPORT' })).toBeNull();
  });
});

describe('reports mappers: Today (8.1)', () => {
  it('maps balance, OK tiles, the error tile and the layout', () => {
    const t = mapToday(todayRaw());
    expect(t.layout).toBe('TREASURER');
    expect(t.timezone).toBe('Asia/Kolkata');
    expect(t.balance).toMatchObject({ totalPaise: 123640900, cashPaise: 610000, freshness: 'LIVE' });
    expect(t.balance?.drill).toEqual({ type: 'ROUTE', route: '/money?tab=balance' });
    expect(t.tiles).toHaveLength(8);
    expect(t.tiles[1]).toMatchObject({
      key: 'collection.month',
      value: '85.0',
      unit: 'PERCENT',
      secondary: { label: 'collected of billed', value: 25500000, unit: 'PAISE', of: 30000000 },
    });
    expect(t.tiles[4].secondary).toBeNull();
    const staff = t.tiles.find(x => x.key === 'staff.present')!;
    expect(staff).toMatchObject({ state: 'ERROR', errorCode: 'REPORT_TIMEOUT', value: null, drill: null });
  });

  it('keeps a null value with state OK and falls back to ADMIN for an unknown layout', () => {
    expect(mapTile({ key: 'collection.month', state: 'OK', value: null, unit: 'PERCENT' })).toMatchObject({
      state: 'OK',
      value: null,
    });
    const t = mapToday(
      todayRaw({
        layout: 'X',
        balance: null,
        locked: [{ key: 'visitors.today', featureKey: 'visitor.gate_dashboard' }],
      }),
    );
    expect(t.layout).toBe('ADMIN');
    expect(t.balance).toBeNull();
    expect(t.locked).toEqual([{ key: 'visitors.today', featureKey: 'visitor.gate_dashboard' }]);
  });
});

describe('reports mappers: definition, run, jobs, saved, schedules, checks', () => {
  it('maps a definition with sortable whitelist columns and row limits', () => {
    const d = mapDefinition(definitionRaw());
    expect(d).toMatchObject({
      key: 'finance.defaulters',
      dateMode: 'NONE',
      maxRangeDays: null,
      runnable: true,
    });
    expect(d.filters[0]).toMatchObject({
      name: 'minDaysOverdue',
      type: 'INT',
      min: 1,
      max: 3650,
      default: 90,
    });
    expect(d.filters[1].label).toBe('Min amount');
    expect(d.filters[2].label).toBe('Building');
    expect(d.columns.find(c => c.key === 'daysOverdue')?.sortable).toBe(true);
    expect(d.columns.find(c => c.key === 'ownerMobile')?.pii).toBe(true);
    expect(d.defaultSort).toEqual({ sortBy: 'overduePaise', sortDir: 'DESC' });
    expect(d.rowLimits).toEqual({ CSV: 200000, XLSX: 100000, PDF: 5000 });
    expect(d.drill).toEqual([
      { column: null, reportKey: 'finance.ageing_by_unit', route: null, params: ['unitId'] },
    ]);
  });

  it('maps a run with row drills, totals and the inner pagination', () => {
    const r = mapReportResult(runRaw());
    expect(r.freshness).toEqual({ mode: 'CACHED', cachedAt: '2026-10-30T10:04:40.000Z', lagSeconds: null });
    expect(r.columns.map(c => c.type)).toEqual(['TEXT', 'TEXT', 'PHONE', 'MONEY', 'INT']);
    expect(r.rows[0].drill).toEqual({
      type: 'REPORT',
      reportKey: 'finance.ageing_by_unit',
      params: { unitId: 101 },
    });
    expect(r.rows[0].invoiceCount).toBe(4);
    expect(r.totals).toEqual({ flats: 3, overduePaise: 2390000 });
    expect(r).toMatchObject({ from: null, to: null, warnings: [], extras: null });
    expect(mapReportResult(runRaw({ extras: { topCategories: [{ name: 'Lift' }] } })).extras).toEqual({
      topCategories: [{ name: 'Lift' }],
    });
    expect(r.pagination).toEqual({ page: 1, limit: 20, total: 3, totalPages: 1 });
    const outer = mapReportResult(runRaw({ pagination: undefined }), {
      page: 2,
      limit: 50,
      total: 60,
      totalPages: 2,
    });
    expect(outer.pagination?.page).toBe(2);
  });

  it('maps export jobs: progress, DONE at 100, failed sections', () => {
    expect(mapExportJob(exportJobRaw())).toMatchObject({
      jobId: 'rx_01JB3K9X7QH2',
      status: 'QUEUED',
      format: 'XLSX',
      rows: 4180,
    });
    expect(mapExportJob(doneJobRaw({ progressPct: 97 })).progressPct).toBe(100);
    expect(mapExportJob(exportJobRaw({ status: 'RUNNING', progressPct: 140 })).progressPct).toBe(100);
    expect(mapExportJob(exportJobRaw({ failedSections: '["visitors"]' })).failedSections).toEqual([
      'visitors',
    ]);
  });

  it('maps saved reports and schedules in every column shape', () => {
    const s = mapSavedReport(
      savedReportRaw({
        params: '{"minDaysOverdue":30}',
        sharedRoleKeys: undefined,
        sharedRoleKeysJson: '["auditor"]',
      }),
    );
    expect(s).toMatchObject({ id: 31, visibility: 'SHARED', isMine: true, version: 2, sortDir: 'DESC' });
    expect(s.params).toEqual({ minDaysOverdue: 30 });
    expect(s.sharedRoleKeys).toEqual(['auditor']);
    expect(
      mapSavedReport(
        savedReportRaw({
          columns: null,
          owner: { id: 9, name: 'Arun' },
          ownerUserId: undefined,
          ownerName: undefined,
        }),
      ),
    ).toMatchObject({
      columns: null,
      ownerUserId: 9,
      ownerName: 'Arun',
    });
    const sc = mapSchedule(
      scheduleRaw({ recipientsJson: '[{"type":"ROLE","roleKey":"chairman"}]', recipients: undefined }),
    );
    expect(sc.recipients).toEqual([{ type: 'ROLE', roleKey: 'chairman', name: null }]);
    expect(mapSchedule(scheduleRaw()).recipients).toEqual([
      { type: 'ROLE', roleKey: 'treasurer', name: null },
      { type: 'USER', userId: 12, name: 'Arun Iyer' },
    ]);
    expect(mapSchedule(scheduleRaw({ timeOfDay: '09:00:00' })).timeOfDay).toBe('09:00');
    expect(mapSchedule(scheduleRaw())).toMatchObject({
      reportName: 'Defaulters',
      isMine: true,
      ownerName: 'Meera Shah',
    });
    expect(mapSchedule(scheduleRaw()).nextRuns).toHaveLength(3);
    expect(mapSavedReport(savedReportRaw({ sharedRoleKeys: null })).sharedRoleKeys).toEqual([]);
  });

  it('maps checks: signed difference, details labels, SKIPPED reason, overall from checks', () => {
    const r = mapReconciliation(reconciliationRaw());
    expect(r.overall).toBe('PASS');
    expect(r.checks[1].details[0]).toMatchObject({ label: '1_30', leftPaise: 4210000 });
    expect(r.checks[2]).toMatchObject({ status: 'SKIPPED', reason: 'FEATURE_NOT_IN_PLAN', leftPaise: null });
    expect(r.checks[0]).toMatchObject({
      owners: { left: 'Module 13 balance', right: 'Module 13 money ledgers' },
      reportKey: 'finance.trial_balance',
    });
    expect(r.checks[1].owners).toBeNull();
    expect(mapCheck({ id: 'R2', status: 'FAIL', leftPaise: 100, rightPaise: 250 }).differencePaise).toBe(
      -150,
    );
    expect(mapReconciliation({ checks: [{ id: 'R3', status: 'ERROR' }] }).overall).toBe('FAIL');
  });
});

describe('reports services: dashboards (8.1, 8.2, 8.10)', () => {
  it('reads Today and marks polling calls as background', async () => {
    const api = mockApi({ 'GET /dashboards/today': ok(todayRaw()) });
    expect((await dashboardsService.today()).tiles).toHaveLength(8);
    expect(header(api, 'x-user-activity')).toBeUndefined();
    await dashboardsService.today(true);
    expect(header(api, 'x-user-activity')).toBe('0');
  });

  it('reads the KPI registry, a trend with days and dimension, and the platform trend', async () => {
    const api = mockApi({
      'GET /dashboards/kpis': ok([kpiRaw()]),
      'GET /dashboards/kpis/dues.outstanding_paise/trend': ok(trendRaw()),
      'GET /platform/kpis/trend': ok(platformTrendRaw()),
    });
    const kpis = await dashboardsService.kpis();
    expect(kpis[0]).toMatchObject({
      key: 'dues.outstanding_paise',
      unit: 'PAISE',
      anomaly: true,
      value: 18450000,
    });
    const t = await dashboardsService.trend('dues.outstanding_paise', {
      days: 30,
      dimensionKey: 'building:3',
    });
    expect(lastUrl(api).searchParams.get('days')).toBe('30');
    expect(lastUrl(api).searchParams.get('dimensionKey')).toBe('building:3');
    expect(t.points.map(p => p.date)).toEqual(['2026-10-28', '2026-10-29']);
    expect(t.anomaly).toMatchObject({ flagged: true, zScore: '2.31' });
    const p = await platformKpisService.trend('platform.mrr_paise', 365);
    expect(lastUrl(api).searchParams.get('kpiKey')).toBe('platform.mrr_paise');
    expect(lastUrl(api).searchParams.get('days')).toBe('365');
    expect(p.points).toHaveLength(2);
  });
});

describe('reports services: catalogue and runner (8.3, 8.4)', () => {
  it('reads the catalogue and a definition', async () => {
    mockApi({
      'GET /reports/catalogue': ok(catalogueRaw()),
      'GET /reports/finance.defaulters': ok(definitionRaw()),
    });
    const groups = await reportsService.catalogue();
    expect(groups.map(g => g.group)).toEqual(['finance', 'operations', 'security', 'advanced']);
    expect(groups[2].reports[0]).toMatchObject({ available: false, lockedReason: 'FEATURE_NOT_IN_PLAN' });
    expect(groups[3].reports[0]).toMatchObject({ runnable: false, exportFormats: ['PDF'] });
    expect(groups[0].reports[2].delegated).toBe(true);
    expect((await reportsService.definition('finance.defaulters')).sortWhitelist).toContain('unitLabel');
  });

  it('runs with filters, sort, columns as a comma list and drops empty filters', async () => {
    const api = mockApi({ 'GET /reports/finance.defaulters/run': ok(runRaw()) });
    const r = await reportsService.run('finance.defaulters', {
      minDaysOverdue: 90,
      minAmountPaise: 500000,
      buildingId: undefined,
      sortBy: 'overduePaise',
      sortDir: 'DESC',
      columns: ['unitLabel', 'overduePaise'],
      page: 1,
      fresh: true,
    });
    const q = lastUrl(api).searchParams;
    expect(q.get('minDaysOverdue')).toBe('90');
    expect(q.get('columns')).toBe('unitLabel,overduePaise');
    expect(q.get('fresh')).toBe('true');
    expect(q.has('buildingId')).toBe(false);
    expect(r.rows).toHaveLength(3);
  });

  it('passes run errors through (timeout, plan) without the global upgrade prompt', async () => {
    mockApi({ 'GET /reports/finance.defaulters/run': err(504, 'REPORT_TIMEOUT') });
    await expect(reportsService.run('finance.defaulters')).rejects.toMatchObject({ code: 'REPORT_TIMEOUT' });
    mockApi({ 'GET /reports/security.visitor_log/run': err(402, 'FEATURE_NOT_IN_PLAN') });
    await expect(reportsService.run('security.visitor_log')).rejects.toBeInstanceOf(ApiError);
  });
});

describe('reports services: exports (8.5, 8.6)', () => {
  it('starts an export with an Idempotency-Key and reads, downloads and cancels jobs', async () => {
    const api = mockApi({
      'POST /reports/finance.payments_register/export': ok(exportJobRaw(), 'Export started', {}),
      'GET /reports/exports': ok([doneJobRaw()], 'OK', pageOf(1)),
      'GET /reports/exports/rx_01JB3K9X7QH2': ok(doneJobRaw()),
      'GET /reports/exports/rx_01JB3K9X7QH2/download-url': ok({
        url: 'https://files.test/x.xlsx',
        expiresAt: '2026-10-30T10:11:00.000Z',
      }),
      'POST /reports/exports/rx_01JB3K9X7QH2/cancel': ok(exportJobRaw({ status: 'CANCELLED' })),
    });
    const job = await exportsService.start('finance.payments_register', {
      format: 'XLSX',
      params: { preset: 'THIS_MONTH' },
      unmasked: false,
    });
    expect(hasIdem(api)).toBe(true);
    expect(api.last('POST', '/reports/finance.payments_register/export')?.body).toEqual({
      format: 'XLSX',
      params: { preset: 'THIS_MONTH' },
      unmasked: false,
    });
    expect(job.status).toBe('QUEUED');
    const list = await exportsService.list({ status: 'DONE' });
    expect(lastUrl(api).searchParams.get('status')).toBe('DONE');
    expect(list.items[0].fileName).toContain('sky-heights');
    expect(list.pagination?.total).toBe(1);
    expect((await exportsService.get('rx_01JB3K9X7QH2', true)).status).toBe('DONE');
    expect(header(api, 'x-user-activity')).toBe('0');
    expect((await exportsService.downloadUrl('rx_01JB3K9X7QH2')).url).toBe('https://files.test/x.xlsx');
    expect((await exportsService.cancel('rx_01JB3K9X7QH2')).status).toBe('CANCELLED');
  });

  it('starts the committee pack as a PDF export of advanced.committee_pack', async () => {
    const api = mockApi({
      'POST /reports/advanced.committee_pack/export': ok(
        exportJobRaw({ reportKey: 'advanced.committee_pack', format: 'PDF' }),
      ),
    });
    await committeePackService.generate('2026-09', ['balance', 'collection']);
    expect(api.last('POST', '/reports/advanced.committee_pack/export')?.body).toEqual({
      format: 'PDF',
      params: { month: '2026-09', sections: ['balance', 'collection'] },
    });
    expect(hasIdem(api)).toBe(true);
  });
});

describe('reports services: saved reports and schedules (8.7, 8.8)', () => {
  it('lists, creates (Idem), reads, updates and deletes saved reports', async () => {
    const api = mockApi({
      'GET /reports/saved': ok([savedReportRaw()], 'OK', pageOf(1)),
      'POST /reports/saved': ok(savedReportRaw()),
      'GET /reports/saved/31': ok(savedReportRaw()),
      'PATCH /reports/saved/31': ok(savedReportRaw({ name: 'Renamed', version: 3 })),
      'DELETE /reports/saved/31': ok(null),
    });
    const l = await savedReportsService.list({ scope: 'mine', q: 'big' });
    expect(lastUrl(api).searchParams.get('scope')).toBe('mine');
    expect(l.items[0].name).toBe('Big defaulters');
    await savedReportsService.create({ name: 'Big defaulters', reportKey: 'finance.defaulters', params: {} });
    expect(hasIdem(api)).toBe(true);
    expect((await savedReportsService.get(31)).id).toBe(31);
    const u = await savedReportsService.update(31, { name: 'Renamed', version: 2 });
    expect(api.last('PATCH', '/reports/saved/31')?.body).toEqual({ name: 'Renamed', version: 2 });
    expect(u.version).toBe(3);
    await savedReportsService.remove(31);
    expect(api.last('DELETE', '/reports/saved/31')).toBeTruthy();
  });

  it('covers every schedule route; create and run-now send an Idempotency-Key', async () => {
    const api = mockApi({
      'GET /reports/schedules': ok([scheduleRaw()], 'OK', pageOf(1)),
      'POST /reports/schedules': ok(scheduleRaw()),
      'GET /reports/schedules/41': ok(scheduleRaw()),
      'PATCH /reports/schedules/41': ok(scheduleRaw({ timeOfDay: '07:30', version: 2 })),
      'POST /reports/schedules/41/pause': ok(scheduleRaw({ status: 'PAUSED' })),
      'POST /reports/schedules/41/resume': ok(scheduleRaw()),
      'POST /reports/schedules/41/run-now': ok(scheduleRaw()),
      'DELETE /reports/schedules/41': ok(null),
    });
    expect((await schedulesService.list({ status: 'ACTIVE' })).items).toHaveLength(1);
    await schedulesService.create({
      name: 'Monday defaulters',
      reportKey: 'finance.defaulters',
      params: { minDaysOverdue: 90 },
      format: 'PDF',
      frequency: 'WEEKLY',
      dayOfWeek: 1,
      timeOfDay: '09:00',
      recipients: [{ type: 'ROLE', roleKey: 'treasurer' }],
    });
    expect(hasIdem(api)).toBe(true);
    expect((await schedulesService.get(41)).nextRunAt).toBe('2026-11-02T03:30:00.000Z');
    expect((await schedulesService.update(41, { timeOfDay: '07:30', version: 1 })).timeOfDay).toBe('07:30');
    expect((await schedulesService.pause(41)).status).toBe('PAUSED');
    expect(hasIdem(api)).toBe(false);
    expect((await schedulesService.resume(41)).status).toBe('ACTIVE');
    await schedulesService.runNow(41);
    expect(hasIdem(api)).toBe(true);
    await schedulesService.remove(41);
    expect(api.last('DELETE', '/reports/schedules/41')).toBeTruthy();
  });
});

describe('reports services: reconciliation (8.9)', () => {
  it('runs all checks or the ones asked for', async () => {
    const api = mockApi({ 'GET /reports/reconciliation': ok(reconciliationRaw()) });
    expect((await reconciliationService.run()).checks).toHaveLength(3);
    expect(lastUrl(api).searchParams.has('check')).toBe(false);
    await reconciliationService.run(['R1', 'R6']);
    expect(lastUrl(api).searchParams.getAll('check')).toEqual(['R1', 'R6']);
  });
});
