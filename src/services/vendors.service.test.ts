import { beforeEach, describe, expect, it } from 'vitest';
import { err, mockApi, ok, resetAll } from '@/test/helpers';
import {
  assetDetailRaw,
  assetRaw,
  billDetailRaw,
  billRaw,
  consumptionRaw,
  contractDetailRaw,
  contractRaw,
  meterRaw,
  pageOf,
  poDetailRaw,
  poRaw,
  readingRaw,
  routeRowRaw,
  scheduleRaw,
  tdsPreviewRaw,
  vendorDetailRaw,
  vendorOptionRaw,
  vendorRaw,
  vendorsMetaRaw,
  vendorSavedRaw,
  workOrderDetailRaw,
  workOrderRaw,
} from '@/test/vendorsFixtures';
import { ApiError } from '@/lib/apiClient';
import {
  assetsService as assets,
  schedulesService as sched,
  workOrdersService as wo,
} from './vendors.assets';
import { vendorBillsService as bills } from './vendors.bills';
import { meConsumptionService as me } from './vendors.me';
import { metersService as meters, readingsService as readings } from './vendors.meters';
import { purchaseOrdersService as po } from './vendors.purchaseOrders';
import { contractsService as contracts, vendorsService as vendors } from './vendors.vendors';
import {
  mapAsset,
  mapAssetDetail,
  mapBillCancel,
  mapBillSubmit,
  mapConsumption,
  mapContractDetail,
  mapPoSubmit,
  mapPurchaseOrderDetail,
  mapReading,
  mapRouteRow,
  mapStatusResult,
  mapVendor,
  mapVendorBill,
  mapVendorBillDetail,
  mapVendorDetail,
  mapWorkOrder,
  mapWorkOrderDetail,
} from './vendorsMappers';

beforeEach(() => resetAll());

type Api = ReturnType<typeof mockApi>;
const lastUrl = (api: Api) => new URL(String(api.fn.mock.calls.at(-1)?.[0]));
const lastHeaders = (api: Api) =>
  ((api.fn.mock.calls.at(-1)?.[1] as RequestInit).headers ?? {}) as Record<string, string>;
const hasIdem = (api: Api) => Object.keys(lastHeaders(api)).some(h => h.toLowerCase() === 'idempotency-key');

describe('vendors mappers', () => {
  it('maps the 8.1.1 list item: rating stays a string, 0/1 becomes boolean', () => {
    const v = mapVendor(vendorRaw({ kycHasExpired: 1 }));
    expect(v).toMatchObject({
      id: 31,
      vendorCode: 'VEN-0001',
      bankMasked: 'XXXXXX4821',
      ratingAvg: '4.50',
      kycHasExpired: true,
      portalStatus: 'ENABLED',
    });
    expect(mapVendor(vendorRaw({ ratingAvg: null, bankMasked: null })).ratingAvg).toBeNull();
  });

  it('maps the 8.1.1 detail with pending bank, KYC files and counts', () => {
    const d = mapVendorDetail(vendorDetailRaw());
    expect(d.pendingBank).toEqual({
      holder: 'Shree Ganesh Lift Services Pvt Ltd',
      ifsc: 'ICIC0000456',
      masked: 'XXXXXX9930',
      requestedBy: { id: 12, name: 'Anil Rao' },
      requestedAt: '2026-11-01T09:00:00.000Z',
      sharedWithVendorCode: 'VEN-0007',
    });
    expect(d.kycDocuments[0]!.file?.name).toBe('gst.pdf');
    expect(d.kycDocuments[1]).toMatchObject({ docType: 'INSURANCE', fileId: 9102, file: null });
    expect(d.counts.outstandingPaise).toBe(1664000);
    expect(d.otherCategories).toEqual(['ELECTRICAL']);
    expect(mapVendorDetail(vendorDetailRaw({ pendingBank: null })).pendingBank).toBeNull();
  });

  it('maps a contract detail: reminder days from a comma string, covered assets, renewal chain', () => {
    const c = mapContractDetail(contractDetailRaw());
    expect(c.reminderDays).toEqual([60, 30, 7]);
    expect(c.gstIncluded).toBe(false);
    expect(c.coveredAssets.map(a => a.assetCode)).toEqual(['LIFT-001', 'LIFT-002', 'LIFT-003']);
    expect(c.previous).toMatchObject({ id: 4, status: 'RENEWED' });
    expect(c.renewal).toBeNull();
    expect(mapContractDetail(contractDetailRaw({ reminderDays: [30, 7] })).reminderDays).toEqual([30, 7]);
  });

  it('maps a PO detail: lines, location, lowest quotation flag and approval', () => {
    const p = mapPurchaseOrderDetail(poDetailRaw());
    expect(p.lines).toHaveLength(2);
    expect(p.lines[1]).toMatchObject({
      lineNo: 2,
      uom: 'JOB',
      gstRatePct: '18.0000',
      lineTotalPaise: 295000,
    });
    expect(p.deliveryLocationLabel).toBe('Tower B › Sump room');
    expect(p.quotations.map(q => q.isLowest)).toEqual([true, false, false]);
    expect(p.quotationSummary).toEqual({ count: 3, lowestNo: 1, selectedIsLowest: true });
    expect(p.approval?.status).toBe('APPROVED');
    expect(p.pdfReady).toBe(true);
  });

  it('maps a bill; outstanding falls back to net minus paid', () => {
    const b = mapVendorBill(billRaw({ outstandingPaise: undefined, paidPaise: 664000 }));
    expect(b.outstandingPaise).toBe(1000000);
    expect(b.tdsRatePct).toBe('2.0000');
  });

  it('maps assets: list counts, flat statutory columns on a detail, book value', () => {
    expect(mapAsset(assetRaw()).statutory).toMatchObject({ type: 'LIFT_LICENCE', daysLeft: 26 });
    expect(mapAsset(assetRaw({ openWorkOrders: [{ id: 1 }, { id: 2 }] })).openWorkOrders).toBe(2);
    const d = mapAssetDetail(assetDetailRaw({ statutory: undefined }));
    expect(d.statutory).toEqual({
      type: 'LIFT_LICENCE',
      validUntil: '2026-12-31',
      daysLeft: null,
      complianceItemId: 77,
    });
    expect(d.isCritical).toBe(true);
    expect(d.bookValuePaise).toBe(138600000);
    expect(d.schedules[0]!.assignee).toEqual({
      type: 'VENDOR',
      id: 31,
      name: 'Shree Ganesh Lift Services Pvt Ltd',
    });
    expect(d.recentWorkOrders[0]!.workOrderNo).toBe('WO/2026-27/000120');
    expect(mapAsset(assetRaw({ statutory: null, amc: null })).statutory).toBeNull();
  });

  it('keeps README 3.x additions: flat complianceItemId, status warnings, route row, WO meter reading', () => {
    const a = mapAssetDetail(
      assetDetailRaw({ statutory: { type: 'LIFT_LICENCE', validUntil: '2026-12-31' }, complianceItemId: 88 }),
    );
    expect(a.statutory?.complianceItemId).toBe(88);
    expect(mapStatusResult({ id: 5, status: 'ACTIVE', version: 2 }).warnings).toEqual([]);
    expect(
      mapStatusResult({
        id: 5,
        status: 'ACTIVE',
        version: 2,
        warnings: [{ code: 'VENDOR_KYC_EXPIRED', message: 'KYC expired' }],
      }).warnings,
    ).toEqual([{ code: 'VENDOR_KYC_EXPIRED', message: 'KYC expired' }]);
    const row = mapRouteRow({
      meter: {
        id: 1,
        meterCode: 'M1',
        uom: 'KL',
        multiplier: '2.5000',
        isBillable: 1,
        unit: { id: 4, label: 'A-1' },
      },
      lastReading: null,
      averageConsumptionMilli: 12000,
      photoRequired: true,
    });
    expect(row.meter).toMatchObject({ multiplier: '2.5000', isBillable: true, unitLabel: 'A-1' });
    expect(row).toMatchObject({ averageConsumptionMilli: 12000, photoRequired: true });
    expect(mapWorkOrderDetail(workOrderDetailRaw({ meterReadingRequired: true })).meterReadingRequired).toBe(
      true,
    );
    expect(
      mapWorkOrderDetail(workOrderDetailRaw({ schedule: { id: 1, title: 'DG', triggerType: 'METER' } }))
        .meterReadingRequired,
    ).toBe(true);
    expect(mapConsumption(consumptionRaw({ hasBillableMeter: false })).hasBillableMeter).toBe(false);
    expect(mapConsumption(consumptionRaw({ hasBillableMeter: undefined })).hasBillableMeter).toBe(true);
    expect(mapVendor(vendorRaw({ stateCode: '27', gstRegistrationType: 'REGULAR' }))).toMatchObject({
      stateCode: '27',
      gstRegistrationType: 'REGULAR',
    });
  });

  it('keeps the 21.1-21.5 response additions (bill match, versions, refs, asset rows)', () => {
    const b = mapVendorBillDetail(
      billDetailRaw({
        contract: { id: 3, title: 'Lift AMC 2026-27', status: 'ACTIVE' },
        match: { billableTaxablePaise: 2050000, variancePaise: 20000, tolerancePaise: 41000 },
        warnings: [],
      }),
    );
    expect(b.match).toEqual({ billableTaxablePaise: 2050000, variancePaise: 20000, tolerancePaise: 41000 });
    expect(b.contract).toEqual({ id: 3, title: 'Lift AMC 2026-27', status: 'ACTIVE' });
    expect(mapVendorBillDetail(billDetailRaw({ match: null })).match).toBeNull();
    expect(mapBillSubmit({ id: 1, status: 'PENDING_APPROVAL', version: 4 }).version).toBe(4);
    expect(mapBillCancel({ id: 1, status: 'CANCELLED', reversalVoucherNo: 'JV-9', version: 6 }).version).toBe(
      6,
    );
    expect(mapPoSubmit({ id: 2, status: 'APPROVED', poNumber: 'PO-1', version: 3 }).version).toBe(3);
    const v = mapVendorDetail(
      vendorDetailRaw({ portalUserId: 77, createdBy: { id: 14, name: 'Kavita Shah' }, statusReason: 'Late' }),
    );
    expect(v).toMatchObject({
      portalUserId: 77,
      createdBy: { id: 14, name: 'Kavita Shah' },
      statusReason: 'Late',
    });
    const c = mapContractDetail(
      contractDetailRaw({
        reminderDays: [60, 30, 7],
        daysToExpiry: -4,
        activatedBy: { id: 9, name: 'Asha' },
      }),
    );
    expect(c).toMatchObject({
      reminderDays: [60, 30, 7],
      daysToExpiry: -4,
      activatedBy: { id: 9, name: 'Asha' },
    });
    expect(
      mapWorkOrder(workOrderRaw({ assignee: { type: 'VENDOR', id: 31, name: 'SG Lifts' } })).assignee,
    ).toEqual({ type: 'VENDOR', id: 31, name: 'SG Lifts' });
    const a = mapAssetDetail(
      assetDetailRaw({
        recentWorkOrders: [
          {
            id: 5,
            workOrderNo: 'WO-2026-0005',
            title: 'Service',
            status: 'VERIFIED',
            completedAt: '2026-11-02T06:00:00Z',
          },
        ],
        meters: [{ id: 8, meterCode: 'DG-HRS-001', meterType: 'DG_RUN_HOURS' }],
      }),
    );
    expect(a.recentWorkOrders[0]).toMatchObject({
      completedAt: '2026-11-02T06:00:00Z',
      dueAt: null,
      priority: null,
    });
    expect(a.meters[0]).toEqual({
      id: 8,
      meterCode: 'DG-HRS-001',
      meterType: 'DG_RUN_HOURS',
      status: null,
      uom: null,
      lastReadingMilli: null,
      lastReadingDate: null,
    });
    expect(mapReading(readingRaw({ version: 3 })).version).toBe(3);
  });

  it('maps a work order detail: checklist from flat columns, ticket, timeline', () => {
    const w = mapWorkOrderDetail(
      workOrderDetailRaw({ checklistTemplateId: 12, checklistRunId: 40, checklistResult: 'PASS' }),
    );
    expect(w.checklist).toEqual({ templateId: 12, runId: 40, result: 'PASS' });
    expect(w.ticket).toEqual({ id: 9001, title: 'Lift 2 stopped between floors' });
    expect(w.slaBreached).toBe(true);
    expect(w.timeline[1]!.actor?.name).toBe('SG Lifts technician');
    expect(w.photoRequired).toBe(true);
  });
});

describe('vendorsService and contractsService (8.1, 8.2)', () => {
  it('lists vendors with comma-list status and drops empty filters', async () => {
    const api = mockApi({ 'GET /vendors': ok([vendorRaw()], 'OK', pageOf(1)) });
    const r = await vendors.list({ status: ['ACTIVE', 'SUSPENDED'], q: '', kycExpiring: true });
    expect(r.items[0]!.legalName).toMatch(/Shree Ganesh/);
    expect(r.pagination?.total).toBe(1);
    const u = lastUrl(api);
    expect(u.searchParams.get('status')).toBe('ACTIVE,SUSPENDED');
    expect(u.searchParams.get('kycExpiring')).toBe('true');
    expect(u.searchParams.has('q')).toBe(false);
  });

  it('creates with an Idempotency-Key and keeps warnings', async () => {
    const api = mockApi({
      'POST /vendors': ok(vendorSavedRaw({ warnings: [{ code: 'VENDOR_KYC_EXPIRED' }] })),
    });
    const s = await vendors.create({
      legalName: 'Shree Ganesh Lift Services Pvt Ltd',
      entityType: 'PRIVATE_LIMITED',
      primaryCategory: 'LIFT',
      gstRegistrationType: 'REGULAR',
      gstin: '27AABCS1234F1ZR',
      contactName: 'Prakash',
      mobile: '9820012345',
    });
    expect(hasIdem(api)).toBe(true);
    expect(s.warnings).toEqual([{ code: 'VENDOR_KYC_EXPIRED' }]);
  });

  it('passes VENDOR_GSTIN_EXISTS with the existing vendor id', async () => {
    mockApi({
      'POST /vendors': err(409, 'VENDOR_GSTIN_EXISTS', [{ field: 'gstin', message: 'x', vendorId: 12 }]),
    });
    await expect(
      vendors.create({
        legalName: 'X',
        entityType: 'OTHER',
        primaryCategory: 'OTHER',
        gstRegistrationType: 'UNREGISTERED',
        contactName: 'X',
        mobile: '9820012345',
      }),
    ).rejects.toBeInstanceOf(ApiError);
  });

  it('proposes bank details with PUT and verifies with Idem', async () => {
    const api = mockApi({
      'PUT /vendors/31/bank-details': ok({
        id: 31,
        bankStatus: 'PENDING_VERIFICATION',
        pendingBank: { masked: 'XXXXXX9930', ifsc: 'ICIC0000456', holder: 'SG' },
        warnings: [{ code: 'BANK_ACCOUNT_SHARED', vendorCode: 'VEN-0007' }],
        version: 6,
      }),
      'POST /vendors/31/bank-details/verify': ok({ id: 31, bankStatus: 'VERIFIED', version: 7 }),
      'POST /vendors/31/bank-details/reveal': ok({
        accountNumber: '50100234564821',
        ifsc: 'HDFC0001234',
        accountHolder: 'SG',
      }),
    });
    const b = await vendors.proposeBank(31, {
      accountHolder: 'SG',
      ifsc: 'ICIC0000456',
      accountNumber: '123456789930',
      confirmAccountNumber: '123456789930',
      version: 5,
    });
    expect(api.last('PUT', '/vendors/31/bank-details')).toBeTruthy();
    expect(b.pendingBank?.masked).toBe('XXXXXX9930');
    expect(b.warnings[0]).toEqual({ code: 'BANK_ACCOUNT_SHARED', vendorCode: 'VEN-0007' });
    const v = await vendors.verifyBank(31, { decision: 'APPROVE', version: 6 });
    expect(hasIdem(api)).toBe(true);
    expect(v).toMatchObject({ bankStatus: 'VERIFIED', pendingBank: null, version: 7 });
    expect((await vendors.revealBank(31)).accountNumber).toBe('50100234564821');
  });

  it('changes status and reads the open items', async () => {
    mockApi({
      'POST /vendors/31/status': ok({
        id: 31,
        status: 'SUSPENDED',
        version: 6,
        openItems: {
          purchaseOrders: [{ id: 418, poNumber: 'PO/2026-27/000042', status: 'ISSUED' }],
          workOrders: [{ id: 9121, workOrderNo: 'WO/2026-27/000120', status: 'ASSIGNED' }],
          contracts: [],
        },
      }),
    });
    const r = await vendors.setStatus(31, { status: 'SUSPENDED', reason: 'Late on three jobs', version: 5 });
    expect(r.openItems.purchaseOrders[0]).toEqual({ id: 418, label: 'PO/2026-27/000042', status: 'ISSUED' });
    expect(r.openItems.workOrders[0]!.label).toBe('WO/2026-27/000120');
  });

  it('deletes with the version in the body; invites and revokes the portal', async () => {
    const api = mockApi({
      'DELETE /vendors/31': { status: 204 },
      'POST /vendors/31/portal-invite': ok({ vendorId: 31, invitationId: 500, portalStatus: 'ENABLED' }),
      'POST /vendors/31/portal-revoke': ok({ vendorId: 31, portalStatus: 'REVOKED' }),
    });
    await vendors.remove(31, { version: 5 });
    expect(api.last('DELETE', '/vendors/31')?.body).toEqual({ version: 5 });
    expect((await vendors.invitePortal(31, { version: 5 })).invitationId).toBe(500);
    expect(hasIdem(api)).toBe(true);
    expect((await vendors.revokePortal(31, { reason: 'Left', version: 6 })).portalStatus).toBe('REVOKED');
  });

  it('lists, renews and terminates contracts', async () => {
    const api = mockApi({
      'GET /vendor-contracts': ok([contractRaw()], 'OK', pageOf(1)),
      'POST /vendor-contracts/9/renew': ok(contractDetailRaw({ id: 15, status: 'DRAFT', previous: null })),
      'POST /vendor-contracts/9/terminate': ok({ id: 9, status: 'TERMINATED', version: 3 }),
    });
    const r = await contracts.list({ expiringWithinDays: 60, status: ['ACTIVE'] });
    expect(r.items[0]!.daysToExpiry).toBe(116);
    expect(lastUrl(api).searchParams.get('expiringWithinDays')).toBe('60');
    const n = await contracts.renew(9, {
      startDate: '2027-04-01',
      endDate: '2028-03-31',
      valuePaise: 6800000,
      version: 2,
    });
    expect(hasIdem(api)).toBe(true);
    expect(n).toMatchObject({ id: 15, status: 'DRAFT' });
    const t = await contracts.terminate(9, {
      terminatedOn: '2026-12-31',
      reason: 'Poor service levels',
      version: 2,
    });
    expect(t.status).toBe('TERMINATED');
  });
});

describe('purchaseOrdersService and vendorBillsService (8.3, 8.4)', () => {
  it('creates, submits and receives with Idem; issues without', async () => {
    const api = mockApi({
      'POST /purchase-orders': ok(poDetailRaw({ poNumber: null, status: 'DRAFT', version: 1 })),
      'POST /purchase-orders/418/submit': ok({
        id: 418,
        status: 'PENDING_APPROVAL',
        poNumber: null,
        approvalRequestId: 3301,
        warnings: [],
      }),
      'POST /purchase-orders/418/issue': ok({ id: 418, status: 'ISSUED', version: 4 }),
      'POST /purchase-orders/418/receipts': ok({
        id: 418,
        status: 'PARTIALLY_RECEIVED',
        receivedValuePaise: 1350000,
        lines: [{ lineId: 8801, receivedQtyMilli: 3000 }],
        version: 5,
      }),
    });
    const d = await po.create({
      vendorId: 32,
      title: 'Pump seal replacement, Tower B sump',
      orderType: 'GOODS',
      lines: [
        {
          itemType: 'GOODS',
          description: 'Mechanical seal',
          uom: 'NOS',
          quantityMilli: 4000,
          ratePaise: 450000,
          gstRatePct: '18.0000',
        },
      ],
    });
    expect(hasIdem(api)).toBe(true);
    expect(d).toMatchObject({ status: 'DRAFT', poNumber: null, totalPaise: 2419000 });
    expect((await po.submit(418, { version: 1 })).approvalRequestId).toBe(3301);
    expect(hasIdem(api)).toBe(true);
    expect((await po.issue(418, { version: 3 })).status).toBe('ISSUED');
    expect(hasIdem(api)).toBe(false);
    const r = await po.receive(418, {
      receivedOn: '2026-10-28',
      lines: [{ lineId: 8801, receivedQtyMilli: 3000 }],
      version: 4,
    });
    expect(hasIdem(api)).toBe(true);
    expect(r).toMatchObject({
      receivedValuePaise: 1350000,
      lines: [{ lineId: 8801, receivedQtyMilli: 3000 }],
    });
  });

  it('lists POs awaiting a bill and reads the PDF url (409 PDF_NOT_READY passes through)', async () => {
    const api = mockApi({
      'GET /purchase-orders': ok([poRaw()], 'OK', pageOf(1)),
      'GET /purchase-orders/418/pdf-url': [
        err(409, 'PDF_NOT_READY'),
        ok({ url: 'https://files.example/po.pdf', expiresAt: '2026-11-01T10:05:00Z' }),
      ],
    });
    await po.list({ awaitingBill: true, vendorId: 32 });
    expect(lastUrl(api).searchParams.get('awaitingBill')).toBe('true');
    await expect(po.pdfUrl(418)).rejects.toMatchObject({ code: 'PDF_NOT_READY' });
    expect((await po.pdfUrl(418)).url).toBe('https://files.example/po.pdf');
  });

  it('reads the TDS preview with its query and the bill detail', async () => {
    const api = mockApi({
      'GET /vendor-bills/tds-preview': ok(tdsPreviewRaw()),
      'GET /vendor-bills/207': ok(billDetailRaw()),
    });
    const t = await bills.tdsPreview({ vendorId: 31, taxableValuePaise: 1600000, billDate: '2026-10-12' });
    expect(t).toMatchObject({ thresholdCrossed: 'AGGREGATE', suggestedTdsPaise: 224000, ratePct: '2.0000' });
    expect(lastUrl(api).searchParams.get('taxableValuePaise')).toBe('1600000');
    const d = await bills.detail(207);
    expect(d.journal).toEqual({ voucherNo: 'JV/2026-27/000311' });
    expect(d.tdsBreakdown?.priorTaxablePaise).toBe(9600000);
    expect(d.itcEligible).toBe(true);
    expect(d.files[0]!.name).toBe('SGL-1187.pdf');
  });

  it('submits and cancels bills with Idem', async () => {
    const api = mockApi({
      'POST /vendor-bills/207/submit': ok({
        id: 207,
        status: 'APPROVED',
        billNo: 'VB/2026-27/000017',
        matchStatus: 'MATCHED',
        approvalRequestId: null,
      }),
      'POST /vendor-bills/207/cancel': ok({
        id: 207,
        status: 'CANCELLED',
        reversalVoucherNo: 'JV/2026-27/000400',
      }),
      'GET /vendor-bills': ok([billRaw()], 'OK', pageOf(1)),
    });
    expect((await bills.submit(207, { version: 1 })).billNo).toBe('VB/2026-27/000017');
    expect(hasIdem(api)).toBe(true);
    expect(
      (await bills.cancel(207, { reason: 'Duplicate bill entered', version: 3 })).reversalVoucherNo,
    ).toBe('JV/2026-27/000400');
    expect(hasIdem(api)).toBe(true);
    await bills.list({ dueBefore: '2026-11-15', status: ['APPROVED', 'PARTIALLY_PAID'] });
    expect(lastUrl(api).searchParams.get('status')).toBe('APPROVED,PARTIALLY_PAID');
  });
});

describe('assets, schedules and work orders (8.5-8.7)', () => {
  it('creates an asset, queues QR tags, rotates and scans', async () => {
    const api = mockApi({
      'POST /assets': ok({
        id: 502,
        assetCode: 'LIFT-002',
        name: 'Lift 2, Tower A',
        category: 'LIFT',
        status: 'ACTIVE',
        locationLabel: 'Tower A › Ground floor › Lift lobby',
        isCritical: true,
        qrUrl: 'https://work.societyapp.in/a/k3T9xQ2mLp7Wc4Rz',
        statutory: { type: 'LIFT_LICENCE', validUntil: '2026-12-31', complianceItemId: 77 },
        version: 1,
      }),
      'POST /assets/qr-tags': { status: 202, data: { jobId: 'job_1' } },
      'POST /assets/502/qr-token/rotate': ok({
        qrUrl: 'https://work.societyapp.in/a/NEWtoken12345678',
        version: 8,
      }),
      'GET /assets/scan/k3T9xQ2mLp7Wc4Rz': ok({
        ...assetRaw(),
        openWorkOrders: [workOrderRaw()],
        lastService: { workOrderNo: 'WO/2026-27/000101', completedAt: '2026-10-05T10:00:00Z' },
      }),
    });
    const a = await assets.create({ category: 'LIFT', name: 'Lift 2, Tower A', locationNodeId: 40 });
    expect(hasIdem(api)).toBe(true);
    expect(a.statutory?.complianceItemId).toBe(77);
    expect(await assets.qrTags({ assetIds: [501, 502], layout: 'A4_24' })).toEqual({ jobId: 'job_1' });
    expect((await assets.rotateQr(502, { version: 7 })).version).toBe(8);
    const s = await assets.scan('k3T9xQ2mLp7Wc4Rz');
    expect(s.openWorkOrders[0]!.priority).toBe('P1');
    expect(s.lastService?.workOrderNo).toBe('WO/2026-27/000101');
  });

  it('lists assets with filters and saves schedules', async () => {
    const api = mockApi({
      'GET /assets': ok([assetRaw()], 'OK', pageOf(1)),
      'POST /maintenance-schedules': ok({
        id: 61,
        title: 'Monthly lift servicing',
        nextDueDate: '2026-11-05',
        preview: ['2026-11-05', '2026-12-05', '2027-01-05'],
        version: 1,
      }),
      'GET /maintenance-schedules/61/preview': ok({
        occurrences: ['2026-12-05'],
        meterTarget: { targetMilli: 5070000, warnAtMilli: 5050000, lastReadingMilli: 5060000 },
      }),
      'GET /maintenance-schedules': ok([scheduleRaw()], 'OK', pageOf(1)),
    });
    await assets.list({ category: 'LIFT', amcStatus: 'ACTIVE', statutoryDueWithinDays: 30 });
    expect(lastUrl(api).searchParams.get('statutoryDueWithinDays')).toBe('30');
    const s = await sched.create({
      title: 'Monthly lift servicing',
      assetId: 502,
      triggerType: 'CALENDAR',
      frequency: 'MONTHLY',
      dayOfMonth: 5,
      startDate: '2026-11-01',
    });
    expect(hasIdem(api)).toBe(true);
    expect(s.preview).toHaveLength(3);
    expect((await sched.preview(61)).meterTarget?.targetMilli).toBe(5070000);
    expect((await sched.list({ dueWithinDays: 30 })).items[0]!.dayOfMonth).toBe(5);
  });

  it('creates, acts on, verifies and cancels work orders', async () => {
    const api = mockApi({
      'POST /work-orders': ok({
        id: 9121,
        workOrderNo: 'WO/2026-27/000120',
        status: 'ASSIGNED',
        source: 'ADHOC',
        assetId: 503,
        priority: 'P2',
        dueAt: '2026-11-02T12:30:00.000Z',
        responseDueAt: null,
        assignee: { type: 'STAFF', name: 'Imran Shaikh' },
        version: 1,
      }),
      'POST /work-orders/9121/status': ok({
        id: 9121,
        status: 'COMPLETED',
        startedAt: '2026-11-02T08:00:00Z',
        completedAt: '2026-11-02T10:00:00Z',
        slaBreached: 0,
        version: 3,
      }),
      'POST /work-orders/9121/verify': err(409, 'MAKER_CHECKER_VIOLATION'),
      'POST /work-orders/9121/cancel': ok({ id: 9121, status: 'CANCELLED', version: 4 }),
      'GET /work-orders': ok([workOrderRaw()], 'OK', pageOf(1)),
    });
    const w = await wo.create({
      title: 'Pump leaking',
      workType: 'CORRECTIVE',
      assetId: 503,
      dueAt: '2026-11-02T12:30:00.000Z',
      assigneeType: 'STAFF',
      assigneeStaffId: 40,
    });
    expect(hasIdem(api)).toBe(true);
    expect(w.assignee).toEqual({ type: 'STAFF', name: 'Imran Shaikh' });
    const r = await wo.act(9121, { action: 'COMPLETE', fileIds: [55], version: 2 });
    expect(r).toMatchObject({ status: 'COMPLETED', slaBreached: false });
    await expect(wo.verify(9121, { decision: 'APPROVE', version: 3 })).rejects.toMatchObject({
      code: 'MAKER_CHECKER_VIOLATION',
    });
    expect((await wo.cancel(9121, { reason: 'Raised twice by mistake', version: 3 })).status).toBe(
      'CANCELLED',
    );
    await wo.list({ status: ['OPEN', 'ASSIGNED'], overdue: true });
    expect(lastUrl(api).searchParams.get('status')).toBe('OPEN,ASSIGNED');
  });
});

describe('meters, readings and resident consumption (8.8, 8.9)', () => {
  it('lists meters and replaces one with Idem', async () => {
    const api = mockApi({
      'GET /utility-meters': ok([meterRaw()], 'OK', pageOf(1)),
      'POST /utility-meters/3302/replace': ok({ oldMeterId: 3302, newMeterId: 3400 }),
    });
    const r = await meters.list({ buildingId: 1, isBillable: true });
    expect(r.items[0]).toMatchObject({ unit: { id: 302, label: 'A-302' }, isBillable: true, uom: 'KL' });
    expect(
      await meters.replace(3302, {
        replacedOn: '2026-11-03',
        newMeterCode: 'WM-A-302B',
        newInitialReadingMilli: 0,
        version: 2,
      }),
    ).toEqual({ oldMeterId: 3302, newMeterId: 3400 });
    expect(hasIdem(api)).toBe(true);
  });

  it('reads the route sheet with route=true and records readings in one call', async () => {
    const api = mockApi({
      'GET /utility-readings': ok([routeRowRaw()], 'OK', pageOf(1)),
      'POST /utility-readings': ok({
        readings: [
          {
            id: 77012,
            meterId: 3302,
            readingDate: '2026-10-31',
            readingMilli: 1252960,
            previousReadingMilli: 1234560,
            consumptionMilli: 18400,
            flag: 'NONE',
            status: 'RECORDED',
            version: 1,
          },
        ],
      }),
    });
    const r = await readings.route({ meterType: 'WATER', buildingId: 1 });
    expect(lastUrl(api).searchParams.get('route')).toBe('true');
    expect(r.items[0]).toEqual({
      meter: expect.objectContaining({
        id: 3302,
        meterCode: 'WM-A-302',
        unitLabel: 'A-302',
        uom: 'KL',
        meterType: 'WATER',
        multiplier: '1.0000',
      }),
      lastReadingMilli: 1234560,
      lastReadingDate: '2026-09-30',
      averageConsumptionMilli: null,
      photoRequired: false,
    });
    const saved = await readings.record([
      { meterId: 3302, readingDate: '2026-10-31', readingMilli: 1252960 },
    ]);
    expect(hasIdem(api)).toBe(true);
    expect(api.last('POST', '/utility-readings')?.body).toEqual({
      readings: [{ meterId: 3302, readingDate: '2026-10-31', readingMilli: 1252960 }],
    });
    expect(saved[0]!.consumptionMilli).toBe(18400);
  });

  it('lists readings, approves by filter and runs an import dry run', async () => {
    const api = mockApi({
      'GET /utility-readings': ok([readingRaw({ flag: 'HIGH' })], 'OK', pageOf(1)),
      'POST /utility-readings/approve': ok({
        approved: 118,
        skippedFlagged: 3,
        skippedPreviousPending: 1,
        failed: [{ id: 9, code: 'PREVIOUS_READING_NOT_APPROVED' }],
      }),
      'POST /utility-readings/import': ok({
        rows: 240,
        valid: 238,
        errors: [{ row: 17, code: 'READING_DECREASED', message: 'Below previous' }],
        saved: 0,
      }),
      'POST /utility-readings/77012/void': ok({ id: 77012, status: 'VOID', version: 3 }),
    });
    const l = await readings.list({ status: ['RECORDED'], flag: 'HIGH' });
    expect(l.items[0]).toMatchObject({
      flag: 'HIGH',
      hasPhoto: true,
      recordedBy: { id: 40, name: 'Imran Shaikh' },
    });
    const a = await readings.approve({ filter: { from: '2026-10-01', to: '2026-10-31' } });
    expect(a).toMatchObject({ approved: 118, skippedFlagged: 3, failed: [{ id: 9 }] });
    const i = await readings.import({ fileId: 77, dryRun: true });
    expect(hasIdem(api)).toBe(true);
    expect(i.errors[0]).toEqual({ row: 17, code: 'READING_DECREASED', message: 'Below previous' });
    expect((await readings.void(77012, { reason: 'Wrong meter photographed', version: 2 })).status).toBe(
      'VOID',
    );
  });

  it('reads own flat consumption with its query', async () => {
    const api = mockApi({ 'GET /me/utility-readings': ok(consumptionRaw()) });
    const c = await me.get({ unitId: 302, months: 6 });
    expect(lastUrl(api).searchParams.get('unitId')).toBe('302');
    expect(c.months[1]).toEqual({ month: '2026-09', consumptionMilli: 17250, isEstimated: true });
    expect(c.societyMedianMilli).toBe(15200);
  });
});

describe('vendor options (D1) and meta (D2)', () => {
  beforeEach(resetAll);
  it('reads the picker list, with includeInactive only when asked', async () => {
    const api = mockApi({ 'GET /vendors/options': ok([vendorOptionRaw({ defaultTdsRatePct: '1.0000' })]) });
    const [v] = await vendors.options();
    expect(v).toEqual({
      id: 31,
      vendorCode: 'VEN-0001',
      legalName: 'Shree Ganesh Lift Services Pvt Ltd',
      tradeName: 'SG Lifts',
      status: 'ACTIVE',
      stateCode: '27',
      gstRegistrationType: 'REGULAR',
      defaultTdsSection: '194C',
      defaultTdsRatePct: '1.0000',
      paymentTermsDays: 30,
      bankStatus: 'VERIFIED',
    });
    expect(String(api.fn.mock.calls[0]![0])).not.toContain('includeInactive');
    await vendors.options({ includeInactive: true });
    expect(String(api.fn.mock.calls[1]![0])).toContain('includeInactive=true');
  });
  it('maps the meta and falls back to the spec defaults for missing settings', async () => {
    mockApi({ 'GET /vendors/meta': ok(vendorsMetaRaw({}, { readingPhotoRequired: true })) });
    const m = await vendors.meta();
    expect(m.societyStateCode).toBe('27');
    expect(m.settings.readingPhotoRequired).toBe(true);
    expect(m.settings.minQuotations).toBe(3);
    mockApi({ 'GET /vendors/meta': ok({ societyStateCode: null, settings: {} }) });
    const d = await vendors.meta();
    expect(d.societyStateCode).toBeNull();
    expect(d.settings).toMatchObject({
      minQuotations: 3,
      quotationsRequiredAbovePaise: 2_500_000,
      readingPhotoRequired: false,
    });
  });
});
