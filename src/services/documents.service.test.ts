import { beforeEach, describe, expect, it } from 'vitest';
import { ApiError } from '@/lib/apiClient';
import { err, mockApi, ok, resetAll } from '@/test/helpers';
import {
  certificateDetailRaw,
  certificateRequestRaw,
  certificateTypeRaw,
  complianceItemDetailRaw,
  complianceItemRaw,
  complianceSummaryRaw,
  complianceTemplateRaw,
  documentDetailRaw,
  documentRaw,
  folderTreeRaw,
  issuedCertificateRaw,
  memberDetailRaw,
  memberEntryRaw,
  myMembershipRaw,
  myRuleBookRaw,
  myViolationRaw,
  nominationSetRaw,
  occurrenceRaw,
  packRaw,
  pageOf,
  registerExportRaw,
  residentCertificateTypeRaw,
  residentDocumentRaw,
  ruleRaw,
  ruleSummaryRaw,
  shareCertificateRaw,
  shareDetailRaw,
  storageRaw,
  verifyRaw,
  versionRaw,
  violationRaw,
} from '@/test/documentsFixtures';
import {
  certificateRequestsService as requests,
  certificateTypesService as certTypes,
  meCertificatesService as meCerts,
  publicVerifyService as verify,
} from './documents.certificates';
import { complianceService as compliance } from './documents.compliance';
import {
  documentsService as docs,
  foldersService as folders,
  meDocumentsService as meDocs,
  packsService as packs,
} from './documents.library';
import {
  meMembershipService as meMembership,
  memberRegisterService as members,
  nominationsService as nominations,
  registerExportsService as exportsSvc,
  shareCertificatesService as shares,
} from './documents.registers';
import {
  meRuleBookService as meRules,
  meViolationsService as meViolations,
  rulesService as rules,
  violationsService as violations,
} from './documents.rulebook';
import { certificatesConfigOf, documentsSettingsService as settings } from './documents.settings';
import {
  dateOnly,
  daysBetween,
  flattenFolders,
  folderPath,
  groupByFolder,
  json,
  mapCertificatesConfig,
  mapComplianceItemDetail,
  mapDocumentDetail,
  mapFolderTree,
  mapImportResult,
  mapMemberEntryDetail,
  mapOccurrence,
  mapPack,
  mapResidentViolation,
  mapRule,
  mapShareCertificate,
  mapStorage,
  mapVerify,
  mapViolation,
  numList,
  pct,
  person,
  strList,
} from './documentsMappers';

beforeEach(() => resetAll());

type Api = ReturnType<typeof mockApi>;
const lastUrl = (api: Api) => new URL(String(api.fn.mock.calls.at(-1)?.[0]));
const lastHeaders = (api: Api) =>
  ((api.fn.mock.calls.at(-1)?.[1] as RequestInit).headers ?? {}) as Record<string, string>;
const hasIdem = (api: Api) => Object.keys(lastHeaders(api)).some(h => h.toLowerCase() === 'idempotency-key');

describe('documents mappers: helpers', () => {
  it('reads JSON columns, lists, percentages, dates and people in every shape', () => {
    expect(json('{"a":1}')).toEqual({ a: 1 });
    expect(json('nope')).toBeNull();
    expect(strList('["treasurer","auditor"]')).toEqual(['treasurer', 'auditor']);
    expect(strList('fire, insurance ,')).toEqual(['fire', 'insurance']);
    expect(numList('[30,7,1]')).toEqual([30, 7, 1]);
    expect(numList('30,7')).toEqual([30, 7]);
    expect(pct(60)).toBe('60.00');
    expect(pct('33.3')).toBe('33.30');
    expect(pct(null)).toBeNull();
    expect(dateOnly('2026-12-07T18:30:00.000Z')).toBe('2026-12-07');
    expect(person({ id: 3, name: 'Arun' })).toEqual({ id: 3, name: 'Arun' });
    expect(person(null, 4, 'Meera')).toEqual({ id: 4, name: 'Meera' });
    expect(person(null, null, 'x')).toBeNull();
    expect(daysBetween('2026-12-07', '2026-12-20')).toBe(13);
    expect(daysBetween('2026-12-07', '2026-12-01')).toBe(-6);
  });
});

describe('documents mappers: library (3.1)', () => {
  it('maps the folder tree with nested children and text role keys', () => {
    const tree = mapFolderTree(folderTreeRaw());
    expect(tree.map(f => f.name)).toEqual(['Bye-laws', 'Finance', 'Insurance']);
    const fy = tree[1].children[0];
    expect(fy).toMatchObject({ id: 21, parentId: 11, depth: 1, accessMode: 'ROLES', documentCount: 3 });
    expect(fy.roleKeys).toEqual(['treasurer', 'auditor']);
    expect(tree[0].roleKeys).toBeNull();
    expect(flattenFolders(tree).map(f => f.id)).toEqual([10, 11, 21, 12]);
    expect(folderPath(tree, 21).map(f => f.name)).toEqual(['Finance', 'FY 2025-26']);
    expect(folderPath(tree, 999)).toEqual([]);
  });

  it('maps a document detail with versions newest first', () => {
    const d = mapDocumentDetail(documentDetailRaw());
    expect(d).toMatchObject({
      id: 412,
      category: 'INSURANCE',
      tags: ['insurance', 'fire'],
      validUntil: '2027-03-31',
      retentionClass: 'YEARS_8',
      retainUntil: '2035-03-31',
      sourceManaged: false,
      heldByFolder: null,
      version: 3,
    });
    expect(d.currentVersion).toMatchObject({ versionNo: 2, sizeBytes: 1_572_864 });
    expect(d.versions.map(v => v.versionNo)).toEqual([2, 1]);
    expect(d.versions[0].createdBy).toEqual({ id: 7, name: 'Meera Shah' });
    const src = mapDocumentDetail(
      documentDetailRaw({
        sourceManaged: undefined,
        source: { module: 'governance', type: 'meeting', id: 41 },
      }),
    );
    expect(src.sourceManaged).toBe(true);
    expect(src.source).toEqual({ module: 'governance', type: 'meeting', id: 41 });
  });

  it('computes storage percent and hides a pack link until READY', () => {
    expect(mapStorage(storageRaw({ percent: undefined })).percent).toBe(80);
    expect(mapStorage(storageRaw({ limitBytes: null, percent: null })).percent).toBeNull();
    expect(mapPack(packRaw()).url).toBe('https://files.test/pack-31.zip');
    expect(mapPack(packRaw({ status: 'RUNNING', url: 'x' })).url).toBeNull();
  });

  it('groups resident documents by folder', () => {
    const g = groupByFolder([
      { ...residentDocumentRaw(), versionNo: 1 },
      { ...residentDocumentRaw({ id: 402, folderId: 13, folderName: 'Notices', category: 'NOTICE' }) },
      { ...residentDocumentRaw({ id: 403, title: 'Parking policy' }) },
    ] as never);
    expect(g.map(x => [x.folderName, x.documents.length])).toEqual([
      ['Bye-laws', 2],
      ['Notices', 1],
    ]);
  });
});

describe('documents mappers: certificates, registers, rules, compliance', () => {
  it('maps the public verification answer of both kinds', () => {
    const c = mapVerify(verifyRaw());
    expect(c).toMatchObject({ kind: 'CERTIFICATE', status: 'VALID', holderNameMasked: 'R**** M****' });
    const s = mapVerify({ ...verifyRaw(), kind: 'SHARE', shareCount: 5, status: 'SUPERSEDED' });
    expect(s).toMatchObject({ kind: 'SHARE', shareCount: 5, status: 'SUPERSEDED' });
  });

  it('fills certificates.config per type with the defaults', () => {
    const fallback = mapCertificatesConfig({
      NO_DUES: {
        enabled: true,
        feePaise: 0,
        duesPolicy: 'REQUIRE_CLEAR',
        requesters: 'OWNER',
        validityDays: 30,
      },
    });
    const cfg = mapCertificatesConfig(
      '{"NO_DUES":{"enabled":false,"feePaise":20000,"duesPolicy":"MENTION","requesters":"OWNER","validityDays":15}}',
      fallback,
    );
    expect(cfg.NO_DUES).toEqual({
      enabled: false,
      feePaise: 20000,
      duesPolicy: 'MENTION',
      requesters: 'OWNER',
      validityDays: 15,
    });
    expect(Object.keys(cfg)).toHaveLength(7);
    expect(cfg.MEMBERSHIP.enabled).toBe(true);
  });

  it('maps register entries, nominations, imports and share certificates', () => {
    const e = mapMemberEntryDetail(memberDetailRaw());
    expect(e).toMatchObject({ registerNo: 14, memberClass: 'ORDINARY', shareNoFrom: 66, shareNoTo: 70 });
    expect(e.shareCertificate).toEqual({ id: 71, certificateNo: 'SHR/000014', status: 'ISSUED' });
    expect(e.nominationSets[0].nominees[0]).toMatchObject({
      sharePercent: '100.00',
      nomineeMobile: '******3210',
    });
    expect(
      mapImportResult({
        valid: 3,
        invalid: 1,
        errors: [{ row: 2, field: 'admissionDate', code: 'X', message: 'm' }],
      }),
    ).toMatchObject({
      dryRun: true,
      invalid: 1,
    });
    expect(mapImportResult({ imported: 3, entryIds: [1, 2, 3] })).toEqual({
      dryRun: false,
      imported: 3,
      entryIds: [1, 2, 3],
    });
    const sc = mapShareCertificate(
      shareCertificateRaw({
        holders: undefined,
        holdersJson: '[{"registerEntryId":61,"residentId":88,"name":"Rohan Mehta","memberClass":"ORDINARY"}]',
        holderNames: '',
        totalValuePaise: undefined,
      }),
    );
    expect(sc.holders[0].registerEntryId).toBe(61);
    expect(sc.holderNames).toBe('Rohan Mehta');
    expect(sc.totalValuePaise).toBe(25000);
  });

  it('sorts rule escalation and history, and keeps the reporter out of resident violations', () => {
    const r = mapRule(ruleRaw());
    expect(r.escalation.map(s => s.offenceNo)).toEqual([2, 3]);
    expect(r.history.map(h => h.versionNo)).toEqual([2, 1]);
    const admin = mapViolation(violationRaw());
    expect(admin.reportedBy).toEqual({ id: 15, name: 'Guard Ramesh' });
    expect(admin.suggestedFinePaise).toBe(75000);
    // even if the API leaked them, the resident mapper drops reporter, decider and the suggested fine (BR-23-60)
    const leak = mapResidentViolation({
      ...myViolationRaw(),
      reportedBy: { id: 15, name: 'Guard Ramesh' },
      suggestedFinePaise: 1,
    });
    expect(JSON.stringify(leak)).not.toContain('Guard Ramesh');
    expect(leak).not.toHaveProperty('reportedBy');
    expect(leak).not.toHaveProperty('suggestedFinePaise');
    expect(leak).toMatchObject({ canRespond: true, canAppeal: false });
  });

  it('maps compliance items with text reminder days and occurrences by due date', () => {
    const d = mapComplianceItemDetail(complianceItemDetailRaw());
    expect(d.reminderDays).toEqual([30, 7, 1]);
    expect(d.evidenceRequired).toBe(true);
    expect(d.occurrences.map(o => o.dueDate)).toEqual(['2026-12-20', '2027-12-20']);
    expect(mapOccurrence({ ...occurrenceRaw(), daysLeft: undefined }, '2026-12-10').daysLeft).toBe(10);
  });
});

describe('library services (FE-a)', () => {
  it('reads the tree and writes folders with Idem on create only', async () => {
    const api = mockApi({
      'GET /document-folders': ok(folderTreeRaw()),
      'POST /document-folders': ok(folderTreeRaw()[2]),
      'PATCH /document-folders/12': ok(folderTreeRaw()[2]),
      'POST /document-folders/12/legal-hold': ok({ ...folderTreeRaw()[2], legalHold: true }),
      'DELETE /document-folders/12/legal-hold': ok(folderTreeRaw()[2]),
      'DELETE /document-folders/12': ok(null),
    });
    expect((await folders.tree()).length).toBe(3);
    await folders.create({ name: 'Insurance', parentId: null });
    expect(hasIdem(api)).toBe(true);
    await folders.update(12, { version: 1, name: 'Insurance policies' });
    expect(hasIdem(api)).toBe(false);
    expect((await folders.hold(12, { reason: 'Court matter 2026' })).legalHold).toBe(true);
    await folders.release(12, { reason: 'Matter settled in court' });
    expect(api.last('DELETE', '/document-folders/12/legal-hold')?.body).toEqual({
      reason: 'Matter settled in court',
    });
    await folders.remove(12, { version: 1 });
    expect(api.last('DELETE', '/document-folders/12')?.body).toEqual({ version: 1 });
  });

  it('lists, creates, versions, downloads and archives documents', async () => {
    const api = mockApi({
      'GET /documents': ok([documentRaw()], 'OK', pageOf(1)),
      'POST /documents': ok(documentDetailRaw()),
      'GET /documents/412': ok(documentDetailRaw()),
      'POST /documents/412/versions': ok(documentDetailRaw()),
      'GET /documents/412/versions': ok([versionRaw({ versionNo: 1 }), versionRaw()]),
      'POST /documents/412/versions/1/restore': ok(documentDetailRaw()),
      'GET /documents/412/download-url': ok({
        url: 'https://f/x',
        expiresAt: 'z',
        fileName: 'policy.pdf',
        versionNo: 1,
      }),
      'POST /documents/412/archive': ok(documentDetailRaw({ status: 'ARCHIVED' })),
      'GET /documents/412/access-log': ok(
        [{ at: 'a', userId: 7, userName: 'Meera', viewerClass: 'STAFF', versionNo: 2 }],
        'OK',
        pageOf(1),
      ),
      'GET /documents/storage': ok(storageRaw()),
      'GET /documents/expiring': ok([{ ...documentRaw(), daysLeft: 12 }], 'OK', pageOf(1)),
    });
    const l = await docs.list({ folderId: 12, q: 'policy', status: 'ACTIVE', sortBy: 'validUntil' });
    expect(l.items[0].title).toBe('Building insurance policy 2026-27');
    expect(l.pagination?.total).toBe(1);
    expect(lastUrl(api).searchParams.get('folderId')).toBe('12');
    expect(lastUrl(api).searchParams.get('sortBy')).toBe('validUntil');
    await docs.create({
      folderId: 12,
      title: 'Policy',
      category: 'INSURANCE',
      fileId: 9001,
      validFrom: '2026-04-01',
      validUntil: '2027-03-31',
    });
    expect(hasIdem(api)).toBe(true);
    await docs.addVersion(412, { version: 3, fileId: 9003 });
    expect(hasIdem(api)).toBe(true);
    expect((await docs.versions(412)).map(v => v.versionNo)).toEqual([2, 1]);
    await docs.restore(412, 1, { version: 3 });
    const url = await docs.downloadUrl(412, { versionNo: 1, disposition: 'inline' });
    expect(url).toMatchObject({ url: 'https://f/x', fileName: 'policy.pdf', versionNo: 1 });
    expect(lastUrl(api).searchParams.get('disposition')).toBe('inline');
    expect((await docs.archive(412, { version: 3, reason: 'Superseded policy' })).status).toBe('ARCHIVED');
    expect((await docs.accessLog(412)).items[0].viewerClass).toBe('STAFF');
    expect((await docs.storage()).warnPercent).toBe(80);
    expect((await docs.expiring({ days: 30 })).items[0].daysLeft).toBe(12);
    expect(lastUrl(api).searchParams.get('days')).toBe('30');
  });

  it('starts a pack with Idem and reads the resident documents', async () => {
    const api = mockApi({
      'POST /documents/packs': ok(packRaw({ status: 'QUEUED', url: null })),
      'GET /documents/packs/31': ok(packRaw()),
      'GET /me/society-documents': ok([residentDocumentRaw()], 'OK', pageOf(1)),
      'GET /me/society-documents/401/download-url': ok({
        url: 'https://f/b',
        expiresAt: 'z',
        fileName: 'bylaws.pdf',
        versionNo: 1,
      }),
    });
    expect((await packs.start({ kind: 'AUDIT', financialYears: ['2025-26'] })).status).toBe('QUEUED');
    expect(hasIdem(api)).toBe(true);
    expect((await packs.get(31)).url).toContain('pack-31');
    expect((await meDocs.list({ folderId: 10 })).items[0].versionDate).toBe('2026-04-02');
    expect((await meDocs.downloadUrl(401)).fileName).toBe('bylaws.pdf');
  });

  it('passes the module errors through', async () => {
    mockApi({ 'POST /document-folders/12/legal-hold': err(409, 'INVALID_STATE') });
    await expect(folders.hold(12, { reason: 'held twice over' })).rejects.toMatchObject({
      code: 'INVALID_STATE',
    });
  });
});

describe('compliance services (FE-a)', () => {
  it('reads templates, items, occurrences and the summary', async () => {
    const api = mockApi({
      'GET /compliance/templates': ok([complianceTemplateRaw()]),
      'GET /compliance/items': ok([complianceItemRaw()], 'OK', pageOf(1)),
      'GET /compliance/items/201': ok(complianceItemDetailRaw()),
      'GET /compliance/occurrences': ok([occurrenceRaw()], 'OK', pageOf(1)),
      'GET /compliance/occurrences/3001': ok(occurrenceRaw()),
      'GET /compliance/summary': ok(complianceSummaryRaw()),
    });
    expect((await compliance.templates())[0]).toMatchObject({
      templateKey: 'AGM_ANNUAL',
      reminderDays: [30, 7, 1],
    });
    expect((await compliance.items({ status: 'ACTIVE' })).items[0].nextOccurrence?.id).toBe(3001);
    expect((await compliance.item(201)).occurrences).toHaveLength(2);
    await compliance.occurrences({ status: ['DUE', 'OVERDUE'], from: '2026-12-01', to: '2026-12-31' });
    expect(lastUrl(api).searchParams.get('status')).toBe('DUE,OVERDUE');
    expect((await compliance.occurrence(3001)).canComplete).toBe(true);
    const s = await compliance.summary();
    expect(s).toMatchObject({ overdue: 1, score: 82, scoreBreakdown: { onTime: 9 } });
  });

  it('creates and completes with Idem; state actions without', async () => {
    const api = mockApi({
      'POST /compliance/items': ok(complianceItemDetailRaw()),
      'PATCH /compliance/items/201': ok(complianceItemDetailRaw()),
      'POST /compliance/items/201/pause': ok(complianceItemDetailRaw({ status: 'PAUSED' })),
      'POST /compliance/items/201/resume': ok(complianceItemDetailRaw()),
      'POST /compliance/items/201/close': ok(complianceItemDetailRaw({ status: 'CLOSED' })),
      'POST /compliance/occurrences/3001/complete': ok(
        occurrenceRaw({ status: 'COMPLETED', completedOn: '2026-12-05' }),
      ),
      'POST /compliance/occurrences/3001/not-applicable': ok(occurrenceRaw({ status: 'NOT_APPLICABLE' })),
    });
    await compliance.createItem({
      title: 'Fire NOC renewal',
      category: 'SAFETY',
      itemType: 'FIRE_NOC',
      recurrence: 'YEARLY',
      anchorDate: '2026-12-20',
    });
    expect(hasIdem(api)).toBe(true);
    await compliance.updateItem(201, { version: 1, leadDays: 45 });
    expect((await compliance.pause(201, { version: 1 })).status).toBe('PAUSED');
    expect(hasIdem(api)).toBe(false);
    await compliance.resume(201, { version: 2 });
    expect((await compliance.close(201, { version: 3, reason: 'Lift removed' })).status).toBe('CLOSED');
    const done = await compliance.complete(3001, {
      version: 1,
      completedOn: '2026-12-05',
      evidenceFileIds: [55],
    });
    expect(done.status).toBe('COMPLETED');
    expect(hasIdem(api)).toBe(true);
    expect(
      (await compliance.notApplicable(3001, { version: 1, reason: 'No lift in this building' })).status,
    ).toBe('NOT_APPLICABLE');
  });
});

describe('certificate services (FE-b)', () => {
  it('runs the admin desk calls', async () => {
    const api = mockApi({
      'GET /certificate-types': ok([certificateTypeRaw()]),
      'GET /certificate-requests': ok([certificateRequestRaw()], 'OK', pageOf(1)),
      'GET /certificate-requests/530': ok(certificateDetailRaw()),
      'POST /certificate-requests': ok(certificateDetailRaw({ raisedBy: 'ADMIN' })),
      'POST /certificate-requests/bulk': ok({
        created: [{ unitId: 412, id: 531 }],
        failed: [{ unitId: 413, code: 'CERTIFICATE_BLOCKED_DUES', message: 'dues' }],
      }),
      'POST /certificate-requests/530/cancel': ok(certificateDetailRaw({ status: 'CANCELLED' })),
      'POST /certificate-requests/530/waive-fee': ok(
        certificateDetailRaw({ status: 'PENDING_APPROVAL', feeWaiveReason: 'Senior citizen' }),
      ),
      'POST /certificate-requests/530/revoke': ok(issuedCertificateRaw({ status: 'REVOKED' })),
      'POST /certificate-requests/530/regenerate-pdf': ok({ id: 530, pdfStatus: 'PENDING' }),
      'GET /certificate-requests/530/download-url': ok({
        url: 'https://f/c',
        expiresAt: 'z',
        fileName: 'CRT.pdf',
      }),
    });
    expect((await certTypes.list())[0]).toMatchObject({ certificateType: 'NO_DUES', feePaise: 20000 });
    await requests.list({ status: ['AWAITING_FEE', 'PENDING_APPROVAL'], q: 'A-12' });
    expect(lastUrl(api).searchParams.get('status')).toBe('AWAITING_FEE,PENDING_APPROVAL');
    expect((await requests.detail(530)).timeline).toHaveLength(1);
    await requests.create({ unitId: 412, certificateType: 'NO_DUES', requesterResidentId: 88, details: {} });
    expect(hasIdem(api)).toBe(true);
    const bulk = await requests.bulk({ certificateType: 'NO_DUES', unitIds: [412, 413] });
    expect(hasIdem(api)).toBe(true);
    expect(bulk.failed[0].code).toBe('CERTIFICATE_BLOCKED_DUES');
    expect((await requests.cancel(530, { version: 1 })).status).toBe('CANCELLED');
    expect((await requests.waiveFee(530, { reason: 'Senior citizen' })).feeWaiveReason).toBe(
      'Senior citizen',
    );
    expect((await requests.revoke(530, { reason: 'Issued on a wrong flat' })).status).toBe('REVOKED');
    expect(await requests.regeneratePdf(530)).toEqual({ id: 530, pdfStatus: 'PENDING' });
    expect((await requests.downloadUrl(530)).fileName).toBe('CRT.pdf');
  });

  it('runs the resident calls without admin-only fields', async () => {
    const mine = { ...certificateDetailRaw() } as Record<string, unknown>;
    delete mine.duesBalancePaise;
    delete mine.verifyCode;
    delete mine.requesterResidentId;
    const api = mockApi({
      'GET /me/certificate-types': ok([residentCertificateTypeRaw()]),
      'GET /me/certificate-requests': ok([mine], 'OK', pageOf(1)),
      'GET /me/certificate-requests/530': ok(mine),
      'POST /me/certificate-requests': ok(mine),
      'POST /me/certificate-requests/530/cancel': ok({ ...mine, status: 'CANCELLED' }),
      'GET /me/certificate-requests/530/download-url': ok({
        url: 'https://f/c',
        expiresAt: 'z',
        fileName: 'CRT.pdf',
      }),
    });
    const t = (await meCerts.types())[0];
    expect(t.units[1]).toMatchObject({ allowed: false, reasonCode: 'CERTIFICATE_REQUEST_OPEN' });
    const d = await meCerts.detail(530);
    expect(d).toMatchObject({
      duesBalancePaise: null,
      verifyCode: null,
      requesterResidentId: null,
      canCancel: true,
    });
    expect((await meCerts.list()).items).toHaveLength(1);
    await meCerts.create({ unitId: 412, certificateType: 'NO_DUES', details: { asOnDate: '2026-12-07' } });
    expect(hasIdem(api)).toBe(true);
    expect(api.last('POST', '/me/certificate-requests')?.body).not.toHaveProperty('requesterResidentId');
    expect((await meCerts.cancel(530)).status).toBe('CANCELLED');
    expect((await meCerts.downloadUrl(530)).url).toBe('https://f/c');
  });

  it('verifies a code without a session and keeps the 404', async () => {
    const api = mockApi({ 'GET /public/certificates/AB12CD34EF56GH78/verify': ok(verifyRaw()) });
    expect((await verify.verify('AB12CD34EF56GH78')).status).toBe('VALID');
    mockApi({ 'GET /public/certificates/bad%2Fcode/verify': err(404, 'CERTIFICATE_NOT_FOUND') });
    await expect(verify.verify('bad/code')).rejects.toMatchObject({
      status: 404,
      code: 'CERTIFICATE_NOT_FOUND',
    });
    expect(api.calls).toHaveLength(1);
  });
});

describe('register services (FE-c)', () => {
  it('runs the member register, nominations and exports', async () => {
    const api = mockApi({
      'GET /registers/members': ok([memberEntryRaw()], 'OK', pageOf(1)),
      'GET /registers/members/61': ok(memberDetailRaw()),
      'POST /registers/members': ok(memberDetailRaw()),
      'PATCH /registers/members/61': ok(memberDetailRaw({ occupation: 'Doctor' })),
      'POST /registers/members/61/cease': ok({
        ceased: memberEntryRaw({ status: 'CEASED' }),
        promoted: memberEntryRaw({ id: 62, memberClass: 'ORDINARY' }),
      }),
      'POST /registers/members/import': ok({ valid: 2, invalid: 0, errors: [] }),
      'GET /registers/members/61/nominations': ok([nominationSetRaw(), nominationSetRaw({ setNo: 2 })]),
      'POST /registers/members/61/nominations': ok(nominationSetRaw({ setNo: 2 })),
      'POST /registers/members/61/nominations/revoke': ok(nominationSetRaw({ status: 'REVOKED' })),
      'POST /registers/exports': ok(registerExportRaw()),
      'GET /registers/exports/44': ok(registerExportRaw({ status: 'READY', url: 'https://f/e.xlsx' })),
    });
    await members.list({ asOn: '2026-03-31', status: 'ACTIVE' });
    expect(lastUrl(api).searchParams.get('asOn')).toBe('2026-03-31');
    expect((await members.detail(61)).nominationSets).toHaveLength(1);
    await members.admit({
      unitId: 412,
      residentId: 88,
      memberClass: 'ORDINARY',
      admissionDate: '2019-06-01',
    });
    expect(hasIdem(api)).toBe(true);
    expect((await members.update(61, { version: 2, occupation: 'Doctor' })).occupation).toBe('Doctor');
    const c = await members.cease(61, {
      version: 2,
      ceasedOn: '2026-12-07',
      cessationReason: 'SOLD',
      promoteEntryId: 62,
    });
    expect(c.ceased.status).toBe('CEASED');
    expect(c.promoted?.id).toBe(62);
    expect(await members.import({ dryRun: true, rows: [] })).toMatchObject({ dryRun: true, valid: 2 });
    expect((await nominations.list(61)).map(s => s.setNo)).toEqual([2, 1]);
    await nominations.record(61, { nominationDate: '2026-12-01', nominees: [] });
    expect(hasIdem(api)).toBe(true);
    expect((await nominations.revoke(61, { reason: 'Member asked' })).status).toBe('REVOKED');
    expect((await exportsSvc.start({ register: 'MEMBERS', format: 'XLSX' })).status).toBe('QUEUED');
    expect(hasIdem(api)).toBe(true);
    expect((await exportsSvc.get(44)).url).toBe('https://f/e.xlsx');
  });

  it('runs share certificates and the resident membership', async () => {
    const api = mockApi({
      'GET /share-certificates': ok([shareCertificateRaw()], 'OK', pageOf(1)),
      'GET /share-certificates/71': ok(shareDetailRaw()),
      'POST /share-certificates': ok(shareDetailRaw({ status: 'DRAFT', certificateNo: null })),
      'PATCH /share-certificates/71': ok(shareDetailRaw()),
      'POST /share-certificates/71/submit': ok(
        shareDetailRaw({ status: 'PENDING_APPROVAL', pendingAction: 'ISSUE' }),
      ),
      'POST /share-certificates/71/discard': ok(shareDetailRaw({ status: 'CANCELLED' })),
      'POST /share-certificates/71/duplicate': ok(
        shareDetailRaw({
          id: 72,
          certificateType: 'DUPLICATE',
          status: 'PENDING_APPROVAL',
          duplicateOf: { id: 71, certificateNo: 'SHR/000014' },
        }),
      ),
      'POST /share-certificates/71/cancel': ok(shareDetailRaw({ pendingAction: 'CANCEL' })),
      'GET /share-certificates/71/download-url': ok({
        url: 'https://f/s',
        expiresAt: 'z',
        fileName: 'SHR.pdf',
      }),
      'GET /me/membership': ok(myMembershipRaw()),
      'GET /me/membership/share-certificates/71/download-url': ok({
        url: 'https://f/m',
        expiresAt: 'z',
        fileName: 'SHR.pdf',
      }),
    });
    await shares.list({ status: 'ISSUED', sortBy: 'shareNoFrom' });
    expect(lastUrl(api).searchParams.get('sortBy')).toBe('shareNoFrom');
    expect((await shares.detail(71)).verifyCode).toBe('SH12CD34EF56GH78');
    await shares.create({ unitId: 412 });
    expect(hasIdem(api)).toBe(true);
    await shares.update(71, { version: 1, paidUpPaise: 25000 });
    expect((await shares.submit(71, { version: 1 })).pendingAction).toBe('ISSUE');
    await shares.discard(71, { version: 1 });
    const dup = await shares.duplicate(71, { reason: 'LOST', indemnityFileId: 55 });
    expect(hasIdem(api)).toBe(true);
    expect(dup).toMatchObject({ id: 72, duplicateOf: { id: 71 } });
    expect((await shares.cancel(71, { version: 1, reason: 'Issued with a wrong range' })).pendingAction).toBe(
      'CANCEL',
    );
    expect((await shares.downloadUrl(71)).url).toBe('https://f/s');
    const m = await meMembership.get();
    expect(m.units[0]).toMatchObject({
      unitLabel: 'A-1203',
      nominationsCount: 1,
      shareCertificate: { pdfReady: true },
    });
    expect((await meMembership.shareDownloadUrl(71)).url).toBe('https://f/m');
  });
});

describe('rule book services (FE-d)', () => {
  it('runs rules and the acknowledgement summary', async () => {
    const api = mockApi({
      'GET /rules': ok([ruleSummaryRaw()], 'OK', pageOf(1)),
      'GET /rules/81': ok(ruleRaw()),
      'POST /rules': ok(ruleRaw({ status: 'DRAFT' })),
      'PATCH /rules/82': ok(ruleRaw({ id: 82, status: 'DRAFT' })),
      'DELETE /rules/82': ok(null),
      'POST /rules/81/new-version': ok(ruleRaw({ id: 82, versionNo: 2, status: 'DRAFT' })),
      'POST /rules/82/publish': ok(ruleRaw({ id: 82, versionNo: 2 })),
      'POST /rules/81/retire': ok(ruleRaw({ status: 'RETIRED' })),
      'GET /rules/81/ack-summary': ok({ noticeId: 140, audience: 72, acknowledged: 18 }),
    });
    const l = await rules.list({ category: 'PARKING' });
    expect(l.items[0]).toMatchObject({ ruleKey: 'PARKING', draft: { id: 82 }, published: { id: 81 } });
    expect((await rules.detail(81)).escalation[0].offenceNo).toBe(2);
    await rules.create({
      ruleKey: 'NOISE',
      title: 'Quiet hours',
      category: 'NOISE',
      body: 'No loud music after 10 pm.',
      isFineable: false,
    });
    expect(hasIdem(api)).toBe(true);
    await rules.update(82, { version: 1, title: 'Quiet hours 10 pm to 6 am' });
    await rules.remove(82, { version: 1 });
    expect(api.last('DELETE', '/rules/82')?.body).toEqual({ version: 1 });
    expect((await rules.newVersion(81)).versionNo).toBe(2);
    await rules.publish(82, { version: 1, effectiveFrom: '2026-12-15' });
    expect((await rules.retire(81, { reason: 'Replaced by new rule' })).status).toBe('RETIRED');
    expect(await rules.ackSummary(81)).toEqual({
      noticeId: 140,
      audience: 72,
      acknowledged: 18,
      percent: '25.00',
    });
  });

  it('runs every violation step; the decision sends Idem', async () => {
    const step = (over: Record<string, unknown> = {}) => ok(violationRaw(over));
    const api = mockApi({
      'GET /rule-violations': ok([violationRaw()], 'OK', pageOf(1)),
      'GET /rule-violations/901': step(),
      'POST /rule-violations': step({ status: 'REPORTED' }),
      'PATCH /rule-violations/901': step(),
      'POST /rule-violations/901/notice': step(),
      'POST /rule-violations/901/response': step({ responseText: 'Guest car' }),
      'POST /rule-violations/901/hearing': step({ status: 'HEARING_SCHEDULED' }),
      'POST /rule-violations/901/decision': step({
        status: 'FINED',
        finePaise: 75000,
        invoiceNo: 'INV/2026-27/000140',
      }),
      'POST /rule-violations/901/appeal': step({ status: 'APPEAL_PENDING' }),
      'POST /rule-violations/901/appeal-decision': step({ status: 'CLOSED', appealOutcome: 'REJECTED' }),
      'POST /rule-violations/901/waive': step({ approval: { id: 77, status: 'PENDING' } }),
      'GET /rule-violations/901/evidence/9300/download-url': ok({
        url: 'https://f/v',
        expiresAt: 'z',
        fileName: 'v3.jpg',
      }),
    });
    await violations.list({ status: ['REPORTED', 'NOTICE_SENT'], isRepeatOffender: true });
    expect(lastUrl(api).searchParams.get('isRepeatOffender')).toBe('true');
    expect((await violations.detail(901)).evidence).toHaveLength(1);
    await violations.create({
      unitId: 412,
      ruleKey: 'PARKING',
      occurredOn: '2026-12-01',
      description: 'Car in visitor slot V-3.',
    });
    expect(hasIdem(api)).toBe(true);
    await violations.update(901, { version: 2, location: 'V-3' });
    await violations.notice(901, { message: 'Please explain the parking.' });
    expect(hasIdem(api)).toBe(false);
    expect((await violations.response(901, { text: 'Guest car' })).responseText).toBe('Guest car');
    expect((await violations.hearing(901, { hearingAt: '2026-12-12T05:30:00.000Z' })).status).toBe(
      'HEARING_SCHEDULED',
    );
    const fined = await violations.decide(901, { version: 2, decision: 'FINE', finePaise: 75000 });
    expect(hasIdem(api)).toBe(true);
    expect(fined).toMatchObject({ status: 'FINED', invoiceNo: 'INV/2026-27/000140' });
    await violations.appeal(901, { text: 'It was a guest for one night.' });
    expect((await violations.appealDecision(901, { version: 3, outcome: 'REJECT' })).appealOutcome).toBe(
      'REJECTED',
    );
    expect(
      (await violations.waive(901, { waivePercent: 50, reason: 'First fine for this flat' })).approval,
    ).toEqual({ id: 77, status: 'PENDING' });
    expect((await violations.evidenceUrl(901, 9300)).fileName).toBe('v3.jpg');
  });

  it('runs the resident rule book and violations', async () => {
    mockApi({
      'GET /me/rule-book': ok(myRuleBookRaw()),
      'GET /me/violations': ok([myViolationRaw()], 'OK', pageOf(1)),
      'GET /me/violations/901': ok(myViolationRaw()),
      'POST /me/violations/901/response': ok(
        myViolationRaw({ responseText: 'Guest car', canRespond: false }),
      ),
      'POST /me/violations/901/appeal': ok(myViolationRaw({ status: 'APPEAL_PENDING' })),
      'GET /me/violations/901/evidence/9300/download-url': ok({
        url: 'https://f/v',
        expiresAt: 'z',
        fileName: 'v3.jpg',
      }),
    });
    const book = await meRules.get();
    expect(book.rules[0]).toMatchObject({ requiresAck: true, acknowledgedAt: null });
    expect(book.bylaws?.documents[0].title).toContain('Bye-laws');
    expect((await meRules.get()).bylaws?.folderId).toBe(10);
    expect((await meViolations.list()).items[0]).not.toHaveProperty('reportedBy');
    expect((await meViolations.detail(901)).canRespond).toBe(true);
    expect((await meViolations.respond(901, { text: 'Guest car' })).canRespond).toBe(false);
    expect((await meViolations.appeal(901, { text: 'Guest parked for one night only.' })).status).toBe(
      'APPEAL_PENDING',
    );
    expect((await meViolations.evidenceUrl(901, 9300)).url).toBe('https://f/v');
  });
});

describe('settings (module 08 namespaces)', () => {
  it('reads each namespace and saves with a reason', async () => {
    const row = (key: string, value: unknown, def: unknown = value) => ({
      key,
      namespace: key.split('.')[0],
      type: 'JSON',
      value,
      default: def,
      isDefault: false,
      version: 3,
      canEdit: true,
      requiresStepUp: false,
      requiresReason: false,
      editVia: 'SETTINGS',
    });
    const api = mockApi({
      'GET /society/settings': [
        ok([row('certificates.config', { NO_DUES: certificateTypeRaw() }, {})]),
        ok([row('rules.appealDays', 15)]),
      ],
      'PATCH /society/settings': ok([row('rules.appealDays', 20)]),
    });
    const rows = await settings.get(['certificates', 'rules']);
    expect(rows.map(r => r.key)).toEqual(['certificates.config', 'rules.appealDays']);
    expect(api.calls.filter(c => c.method === 'GET')).toHaveLength(2);
    const cfg = certificatesConfigOf(rows);
    expect(cfg?.version).toBe(3);
    expect(cfg?.config.NO_DUES.feePaise).toBe(20000);
    expect(certificatesConfigOf([])).toBeNull();
    await settings.save([{ key: 'rules.appealDays', value: 20, version: 3 }], 'Committee resolution 12');
    expect(api.last('PATCH', '/society/settings')?.body).toEqual({
      changes: [{ key: 'rules.appealDays', value: 20, version: 3 }],
      reason: 'Committee resolution 12',
    });
  });

  it('keeps ApiError details for the screens', async () => {
    mockApi({
      'PATCH /society/settings': err(422, 'VALIDATION_FAILED', [
        { field: 'compliance.escalateChairmanDays', message: 'must be greater' },
      ]),
    });
    const e = await settings.save([]).catch(x => x);
    expect(e).toBeInstanceOf(ApiError);
    expect(e.errors[0].field).toBe('compliance.escalateChairmanDays');
  });
});
