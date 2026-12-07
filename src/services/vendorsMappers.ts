/**
 * Module 21 mappers: raw API shapes of vendors, contracts, purchase orders, vendor bills, assets, schedules, work
 * orders, meters, readings and the resident consumption view → the typed shapes of `@/types/vendors`.
 * Money and milli values become numbers; rates and ratings stay decimal strings; 0/1 switches become booleans.
 */
import type {
  ApprovalStatus,
  ApproveResult,
  Asset,
  AssetAmc,
  AssetDetail,
  AssetRef,
  AssetSaved,
  AssetScan,
  AssetStatusResult,
  AssetStatutory,
  Assignee,
  BankReveal,
  BankSummary,
  BillCancelResult,
  BillSubmitResult,
  Consumption,
  Contract,
  ContractDetail,
  ContractLink,
  DownloadUrl,
  FileRef,
  IdName,
  ImportResult,
  KycDocument,
  Meter,
  MeterScope,
  MeterDetail,
  OpenItem,
  PendingBank,
  PoLine,
  PoSubmitResult,
  PortalInviteResult,
  PurchaseOrder,
  PurchaseOrderDetail,
  Quotation,
  Reading,
  ReadingMeterRef,
  ReadingSaved,
  ReceiptResult,
  RouteRow,
  Schedule,
  SchedulePreview,
  ScheduleSaved,
  StatusResult,
  TdsPreview,
  TimelineRow,
  TriggerType,
  Vendor,
  VendorBill,
  VendorBillDetail,
  VendorDetail,
  VendorRef,
  VendorSaved,
  VendorOption,
  VendorsMeta,
  VendorStatusResult,
  Warning,
  WorkOrder,
  WorkOrderDetail,
  WorkOrderSaved,
  WorkStatusResult,
} from '@/types/vendors';
import { arr, bool, num, numOrNull, obj, str, strOrNull } from './visitorsMappers';

/** Decimal strings ("4.50", "18.0000") stay strings; numbers become strings; null stays null. */
export const decOrNull = (v: unknown): string | null => (v == null || v === '' ? null : String(v));
const dec = (v: unknown, d = '0.0000') => decOrNull(v) ?? d;
const as = <T extends string>(v: unknown, d: T): T => str(v, d) as T;
const asOrNull = <T extends string>(v: unknown): T | null => strOrNull(v) as T | null;
const has = (v: unknown) => v != null && typeof v === 'object';

export function idName(v: unknown): IdName | null {
  if (!has(v)) return null;
  const o = obj(v);
  return { id: num(o.id), name: str(o.name ?? o.fullName) };
}
export function mapVendorRef(v: unknown): VendorRef | null {
  if (!has(v)) return null;
  const o = obj(v);
  return {
    id: num(o.id),
    vendorCode: str(o.vendorCode),
    legalName: str(o.legalName ?? o.name),
    tradeName: strOrNull(o.tradeName),
  };
}
export function mapFileRef(v: unknown): FileRef {
  const o = obj(v);
  return {
    id: num(o.id ?? o.fileId),
    name: strOrNull(o.name ?? o.originalName ?? o.fileName),
    mimeType: strOrNull(o.mimeType ?? o.contentType),
    sizeBytes: numOrNull(o.sizeBytes ?? o.size),
    url: strOrNull(o.url),
    expiresAt: strOrNull(o.expiresAt),
  };
}
export const mapFiles = (v: unknown): FileRef[] => arr(v).map(mapFileRef);
export function mapDownloadUrl(raw: unknown): DownloadUrl {
  const r = obj(raw);
  return { url: str(r.url), expiresAt: strOrNull(r.expiresAt) };
}
export function mapWarnings(v: unknown): Warning[] {
  return arr(v).map(w => {
    const o = obj(w);
    return {
      code: str(o.code),
      ...(o.vendorCode != null ? { vendorCode: str(o.vendorCode) } : {}),
      ...(o.message != null ? { message: str(o.message) } : {}),
    };
  });
}
export function mapApproval(v: unknown): ApprovalStatus | null {
  if (!has(v)) return null;
  const o = obj(v);
  return {
    requestId: numOrNull(o.requestId ?? o.id),
    status: str(o.status),
    currentStep: strOrNull(o.currentStep ?? o.currentStepLabel),
    decidedAt: strOrNull(o.decidedAt),
  };
}
const numList = (v: unknown): number[] =>
  (Array.isArray(v) ? v : typeof v === 'string' && v ? v.split(',') : [])
    .map(x => Number(x))
    .filter(n => Number.isFinite(n));

// ---------------------------------------------------------------- vendors (8.1)

export function mapVendor(raw: unknown): Vendor {
  const r = obj(raw);
  return {
    id: num(r.id),
    vendorCode: str(r.vendorCode),
    legalName: str(r.legalName),
    tradeName: strOrNull(r.tradeName),
    primaryCategory: as(r.primaryCategory, 'OTHER'),
    status: as(r.status, 'ACTIVE'),
    gstin: strOrNull(r.gstin),
    mobile: str(r.mobile),
    bankStatus: as(r.bankStatus, 'NONE'),
    bankMasked: strOrNull(r.bankMasked),
    kycHasExpired: bool(r.kycHasExpired),
    kycNextExpiryOn: strOrNull(r.kycNextExpiryOn),
    ratingAvg: decOrNull(r.ratingAvg),
    ratingCount: num(r.ratingCount),
    portalStatus: as(r.portalStatus, 'NONE'),
    stateCode: str(r.stateCode),
    gstRegistrationType: as(r.gstRegistrationType, 'UNREGISTERED'),
  };
}

/** D1 item. */
export function mapVendorOption(raw: unknown): VendorOption {
  const r = obj(raw);
  return {
    id: num(r.id),
    vendorCode: str(r.vendorCode),
    legalName: str(r.legalName),
    tradeName: strOrNull(r.tradeName),
    status: as(r.status, 'ACTIVE'),
    stateCode: strOrNull(r.stateCode),
    gstRegistrationType: as(r.gstRegistrationType, 'UNREGISTERED'),
    defaultTdsSection: as(r.defaultTdsSection, 'NONE'),
    defaultTdsRatePct: decOrNull(r.defaultTdsRatePct),
    paymentTermsDays: num(r.paymentTermsDays),
    bankStatus: as(r.bankStatus, 'NONE'),
  };
}
/** D2. Missing settings fall back to the spec defaults (3 quotes above ₹25,000, 2 % capped at ₹500). */
export function mapVendorsMeta(raw: unknown): VendorsMeta {
  const r = obj(raw);
  const s = obj(r.settings);
  const flag = (v: unknown, d: boolean) => (v == null ? d : bool(v));
  return {
    societyStateCode: strOrNull(r.societyStateCode),
    societyGstin: strOrNull(r.societyGstin),
    settings: {
      minQuotations: num(s.minQuotations ?? 3),
      quotationsRequiredAbovePaise: num(s.quotationsRequiredAbovePaise ?? 2_500_000),
      billVarianceTolerancePct: dec(s.billVarianceTolerancePct, '2'),
      billVarianceToleranceMaxPaise: num(s.billVarianceToleranceMaxPaise ?? 50_000),
      workOrderSignOffRequired: flag(s.workOrderSignOffRequired, false),
      readingPhotoRequired: flag(s.readingPhotoRequired, false),
      highConsumptionFactor: dec(s.highConsumptionFactor, '2'),
      kycBlockOnExpiry: flag(s.kycBlockOnExpiry, false),
      gstInputClaimable: flag(s.gstInputClaimable, false),
    },
  };
}

function mapKycDocument(v: unknown): KycDocument {
  const o = obj(v);
  return {
    docType: as(o.docType, 'OTHER'),
    fileId: num(o.fileId ?? obj(o.file).id),
    validUntil: strOrNull(o.validUntil),
    file: has(o.file) ? mapFileRef(o.file) : null,
  };
}
function mapPendingBank(v: unknown): PendingBank | null {
  if (!has(v)) return null;
  const o = obj(v);
  return {
    holder: str(o.holder ?? o.accountHolder),
    ifsc: str(o.ifsc),
    masked: str(o.masked),
    requestedBy: idName(o.requestedBy),
    requestedAt: strOrNull(o.requestedAt),
    sharedWithVendorCode: strOrNull(o.sharedWithVendorCode),
  };
}

export function mapVendorDetail(raw: unknown): VendorDetail {
  const r = obj(raw);
  const c = obj(r.counts);
  return {
    ...mapVendor(r),
    entityType: as(r.entityType, 'OTHER'),
    otherCategories: arr(r.otherCategories).map(x => str(x)) as VendorDetail['otherCategories'],
    gstRegistrationType: as(r.gstRegistrationType, 'UNREGISTERED'),
    pan: strOrNull(r.pan),
    msmeUdyamNo: strOrNull(r.msmeUdyamNo),
    contactName: str(r.contactName),
    altMobile: strOrNull(r.altMobile),
    email: strOrNull(r.email),
    addressLine1: strOrNull(r.addressLine1),
    addressLine2: strOrNull(r.addressLine2),
    city: strOrNull(r.city),
    stateCode: str(r.stateCode),
    pincode: strOrNull(r.pincode),
    defaultTdsSection: as(r.defaultTdsSection, 'NONE'),
    defaultTdsRatePct: decOrNull(r.defaultTdsRatePct),
    paymentTermsDays: num(r.paymentTermsDays, 30),
    statusReason: strOrNull(r.statusReason),
    statusChangedAt: strOrNull(r.statusChangedAt),
    blacklistedUntil: strOrNull(r.blacklistedUntil),
    kycDocuments: arr(r.kycDocuments).map(mapKycDocument),
    bankAccountHolder: strOrNull(r.bankAccountHolder),
    bankIfsc: strOrNull(r.bankIfsc),
    bankVerifiedBy: idName(r.bankVerifiedBy),
    bankVerifiedAt: strOrNull(r.bankVerifiedAt),
    pendingBank: mapPendingBank(r.pendingBank),
    portalMembership: asOrNull(r.portalMembership),
    portalUserId: numOrNull(r.portalUserId),
    notes: strOrNull(r.notes),
    counts: {
      openPurchaseOrders: num(c.openPurchaseOrders),
      unpaidBills: num(c.unpaidBills),
      outstandingPaise: num(c.outstandingPaise),
      activeContracts: num(c.activeContracts),
      openWorkOrders: num(c.openWorkOrders),
      assetsSupplied: num(c.assetsSupplied),
    },
    createdBy: idName(r.createdBy),
    createdAt: strOrNull(r.createdAt),
    updatedAt: strOrNull(r.updatedAt),
    version: num(r.version, 1),
  };
}

export function mapVendorSaved(raw: unknown): VendorSaved {
  const r = obj(raw);
  return {
    id: num(r.id),
    vendorCode: str(r.vendorCode),
    legalName: str(r.legalName),
    gstin: strOrNull(r.gstin),
    pan: strOrNull(r.pan),
    stateCode: str(r.stateCode),
    status: as(r.status, 'ACTIVE'),
    bankStatus: as(r.bankStatus, 'NONE'),
    version: num(r.version, 1),
    warnings: mapWarnings(r.warnings),
  };
}

function mapOpenItem(v: unknown): OpenItem {
  const o = obj(v);
  return {
    id: num(o.id),
    label: strOrNull(o.poNumber ?? o.workOrderNo ?? o.title ?? o.label),
    status: str(o.status),
  };
}
export function mapVendorStatusResult(raw: unknown): VendorStatusResult {
  const r = obj(raw);
  const o = obj(r.openItems);
  return {
    id: num(r.id),
    status: as(r.status, 'ACTIVE'),
    statusReason: strOrNull(r.statusReason),
    blacklistedUntil: strOrNull(r.blacklistedUntil),
    portalStatus: as(r.portalStatus, 'NONE'),
    version: num(r.version, 1),
    warnings: mapWarnings(r.warnings),
    openItems: {
      purchaseOrders: arr(o.purchaseOrders).map(mapOpenItem),
      workOrders: arr(o.workOrders).map(mapOpenItem),
      contracts: arr(o.contracts).map(mapOpenItem),
    },
  };
}

export function mapBankSummary(raw: unknown): BankSummary {
  const r = obj(raw);
  const p = has(r.pendingBank) ? obj(r.pendingBank) : null;
  return {
    id: num(r.id),
    bankStatus: as(r.bankStatus, 'NONE'),
    bankMasked: strOrNull(r.bankMasked),
    bankAccountHolder: strOrNull(r.bankAccountHolder),
    bankIfsc: strOrNull(r.bankIfsc),
    pendingBank: p
      ? { masked: str(p.masked), ifsc: str(p.ifsc), holder: str(p.holder ?? p.accountHolder) }
      : null,
    warnings: mapWarnings(r.warnings),
    version: num(r.version, 1),
  };
}
export function mapBankReveal(raw: unknown): BankReveal {
  const r = obj(raw);
  return { accountNumber: str(r.accountNumber), ifsc: str(r.ifsc), accountHolder: str(r.accountHolder) };
}
export function mapPortalInvite(raw: unknown): PortalInviteResult {
  const r = obj(raw);
  return {
    vendorId: num(r.vendorId ?? r.id),
    invitationId: numOrNull(r.invitationId),
    portalStatus: as(r.portalStatus, 'ENABLED'),
    version: num(r.version, 1),
  };
}

// ---------------------------------------------------------------- contracts (8.2)

export function mapContract(raw: unknown): Contract {
  const r = obj(raw);
  return {
    id: num(r.id),
    vendor: mapVendorRef(r.vendor),
    title: str(r.title),
    contractType: as(r.contractType, 'OTHER'),
    startDate: str(r.startDate),
    endDate: str(r.endDate),
    valuePaise: num(r.valuePaise),
    billingCycle: as(r.billingCycle, 'ANNUAL'),
    status: as(r.status, 'DRAFT'),
    daysToExpiry: numOrNull(r.daysToExpiry),
    coveredAssetCount: num(r.coveredAssetCount ?? arr(r.coveredAssets).length),
  };
}
function mapContractLink(v: unknown): ContractLink | null {
  if (!has(v)) return null;
  const o = obj(v);
  return {
    id: num(o.id),
    title: str(o.title),
    status: as(o.status, 'DRAFT'),
    startDate: strOrNull(o.startDate),
    endDate: strOrNull(o.endDate),
  };
}
export function mapAssetRef(v: unknown): AssetRef | null {
  if (!has(v)) return null;
  const o = obj(v);
  return { id: num(o.id), assetCode: str(o.assetCode), name: str(o.name), status: asOrNull(o.status) };
}
export function mapContractDetail(raw: unknown): ContractDetail {
  const r = obj(raw);
  return {
    ...mapContract(r),
    contractRef: strOrNull(r.contractRef),
    scope: strOrNull(r.scope),
    gstIncluded: bool(r.gstIncluded),
    installmentPaise: numOrNull(r.installmentPaise),
    slaResponseHours: numOrNull(r.slaResponseHours),
    slaResolutionHours: numOrNull(r.slaResolutionHours),
    visitsPerYear: numOrNull(r.visitsPerYear),
    penaltyTerms: strOrNull(r.penaltyTerms),
    reminderDays: numList(r.reminderDays),
    activatedAt: strOrNull(r.activatedAt),
    activatedBy: idName(r.activatedBy),
    terminatedOn: strOrNull(r.terminatedOn),
    terminationReason: strOrNull(r.terminationReason),
    documents: mapFiles(r.documents),
    coveredAssets: arr(r.coveredAssets)
      .map(mapAssetRef)
      .filter((a): a is AssetRef => !!a),
    previous: mapContractLink(r.previous),
    renewal: mapContractLink(r.renewal),
    createdBy: idName(r.createdBy),
    createdAt: strOrNull(r.createdAt),
    updatedAt: strOrNull(r.updatedAt),
    version: num(r.version, 1),
  };
}

// ---------------------------------------------------------------- purchase orders (8.3)

export function mapPoLine(raw: unknown): PoLine {
  const r = obj(raw);
  return {
    id: numOrNull(r.id ?? r.lineId),
    lineNo: num(r.lineNo),
    itemType: as(r.itemType, 'GOODS'),
    description: str(r.description),
    hsnSac: strOrNull(r.hsnSac),
    uom: as(r.uom, 'NOS'),
    quantityMilli: num(r.quantityMilli),
    ratePaise: num(r.ratePaise),
    gstRatePct: dec(r.gstRatePct),
    taxableValuePaise: num(r.taxableValuePaise),
    cgstPaise: num(r.cgstPaise),
    sgstPaise: num(r.sgstPaise),
    igstPaise: num(r.igstPaise),
    lineTotalPaise: num(r.lineTotalPaise),
    receivedQtyMilli: num(r.receivedQtyMilli),
    assetId: numOrNull(r.assetId ?? obj(r.asset).id),
    asset: mapAssetRef(r.asset),
  };
}
function mapQuotation(raw: unknown, lowest: number | null): Quotation {
  const r = obj(raw);
  const amount = num(r.amountPaise);
  return {
    vendorId: numOrNull(r.vendorId),
    vendorName: str(r.vendorName),
    amountPaise: amount,
    validUntil: strOrNull(r.validUntil),
    fileId: numOrNull(r.fileId ?? obj(r.file).id),
    note: strOrNull(r.note),
    isLowest: r.isLowest != null ? bool(r.isLowest) : lowest != null && amount === lowest,
    no: numOrNull(r.no),
    file: has(r.file) ? mapFileRef(r.file) : null,
    isSelected: bool(r.isSelected),
  };
}
export function mapPurchaseOrder(raw: unknown): PurchaseOrder {
  const r = obj(raw);
  return {
    id: num(r.id),
    poNumber: strOrNull(r.poNumber),
    vendor: mapVendorRef(r.vendor),
    vendorContractId: numOrNull(r.vendorContractId ?? obj(r.contract).id),
    title: str(r.title),
    orderType: as(r.orderType, 'GOODS'),
    status: as(r.status, 'DRAFT'),
    isInterState: bool(r.isInterState),
    orderDate: strOrNull(r.orderDate),
    expectedDeliveryDate: strOrNull(r.expectedDeliveryDate),
    subtotalPaise: num(r.subtotalPaise),
    cgstPaise: num(r.cgstPaise),
    sgstPaise: num(r.sgstPaise),
    igstPaise: num(r.igstPaise),
    totalPaise: num(r.totalPaise),
    receivedValuePaise: num(r.receivedValuePaise),
    billedTaxablePaise: num(r.billedTaxablePaise),
    createdAt: strOrNull(r.createdAt),
    version: num(r.version, 1),
    pdfReady: bool(r.pdfReady),
  };
}
export function mapPurchaseOrderDetail(raw: unknown): PurchaseOrderDetail {
  const r = obj(raw);
  const quotes = arr(r.quotations);
  const amounts = quotes.map(q => num(obj(q).amountPaise));
  const lowest = amounts.length ? Math.min(...amounts) : null;
  const qs = has(r.quotationSummary) ? obj(r.quotationSummary) : null;
  const loc = has(r.deliveryLocation) ? obj(r.deliveryLocation) : null;
  return {
    ...mapPurchaseOrder(r),
    description: strOrNull(r.description),
    deliveryLocationNodeId: numOrNull(r.deliveryLocationNodeId ?? loc?.id),
    deliveryLocationLabel: strOrNull(r.deliveryLocationLabel ?? loc?.label ?? loc?.name),
    ledgerAccountCode: strOrNull(r.ledgerAccountCode),
    terms: strOrNull(r.terms),
    lines: arr(r.lines).map(mapPoLine),
    quotations: quotes.map(q => mapQuotation(q, lowest)),
    selectedQuotationNo: numOrNull(r.selectedQuotationNo),
    quotationJustification: strOrNull(r.quotationJustification),
    quotationSummary: qs
      ? {
          count: num(qs.count),
          lowestNo: numOrNull(qs.lowestNo),
          selectedIsLowest: bool(qs.selectedIsLowest),
        }
      : null,
    approvalRequestId: numOrNull(r.approvalRequestId),
    approval: mapApproval(r.approval),
    decisionReason: strOrNull(r.decisionReason),
    approvedAt: strOrNull(r.approvedAt),
    issuedAt: strOrNull(r.issuedAt),
    lastReceivedOn: strOrNull(r.lastReceivedOn),
    cancelledAt: strOrNull(r.cancelledAt),
    cancelReason: strOrNull(r.cancelReason),
    closedAt: strOrNull(r.closedAt),
    closeReason: strOrNull(r.closeReason),
    bills: arr(r.bills).map(b => {
      const o = obj(b);
      return {
        id: num(o.id),
        billNo: strOrNull(o.billNo),
        vendorInvoiceNo: str(o.vendorInvoiceNo),
        status: as(o.status, 'DRAFT'),
        taxableValuePaise: num(o.taxableValuePaise),
      };
    }),
    receiptFiles: mapFiles(r.receiptFiles),
    pdfReady: bool(r.pdfReady),
    warnings: mapWarnings(r.warnings),
    vendorGstin: strOrNull(obj(r.vendor).gstin),
    vendorStateCode: strOrNull(obj(r.vendor).stateCode),
    societyStateCode: strOrNull(r.societyStateCode),
    contract: has(r.contract) ? { id: num(obj(r.contract).id), title: str(obj(r.contract).title) } : null,
    createdBy: idName(r.createdBy),
  };
}
export function mapPoSubmit(raw: unknown): PoSubmitResult {
  const r = obj(raw);
  return {
    id: num(r.id),
    status: as(r.status, 'PENDING_APPROVAL'),
    poNumber: strOrNull(r.poNumber),
    approvalRequestId: numOrNull(r.approvalRequestId),
    version: num(r.version, 1),
    warnings: mapWarnings(r.warnings),
  };
}
export function mapStatusResult<S extends string>(raw: unknown): StatusResult<S> {
  const r = obj(raw);
  return {
    id: num(r.id),
    status: str(r.status) as S,
    version: num(r.version, 1),
    warnings: mapWarnings(r.warnings),
  };
}
const receiptLines = (v: unknown) =>
  arr(v).map(l => {
    const o = obj(l);
    return { lineId: num(o.lineId ?? o.id), receivedQtyMilli: num(o.receivedQtyMilli) };
  });
export function mapReceiptResult(raw: unknown): ReceiptResult {
  const r = obj(raw);
  return {
    id: num(r.id),
    status: as(r.status, 'ISSUED'),
    receivedValuePaise: num(r.receivedValuePaise),
    lines: receiptLines(r.lines),
    version: num(r.version, 1),
  };
}

// ---------------------------------------------------------------- vendor bills (8.4)

export function mapTdsPreview(raw: unknown): TdsPreview {
  const r = obj(raw);
  return {
    section: as(r.section, 'NONE'),
    ratePct: dec(r.ratePct),
    priorTaxablePaise: num(r.priorTaxablePaise),
    priorTdsPaise: num(r.priorTdsPaise),
    thresholdCrossed: as(r.thresholdCrossed, 'NONE'),
    suggestedTdsPaise: num(r.suggestedTdsPaise),
  };
}
export function mapVendorBill(raw: unknown): VendorBill {
  const r = obj(raw);
  const po = has(r.purchaseOrder) ? obj(r.purchaseOrder) : null;
  const net = num(r.netPayablePaise);
  const paid = num(r.paidPaise);
  return {
    id: num(r.id),
    billNo: strOrNull(r.billNo),
    vendor: mapVendorRef(r.vendor),
    purchaseOrderId: numOrNull(r.purchaseOrderId ?? po?.id),
    poNumber: strOrNull(r.poNumber ?? po?.poNumber),
    vendorContractId: numOrNull(r.vendorContractId ?? obj(r.contract).id),
    vendorInvoiceNo: str(r.vendorInvoiceNo),
    billDate: str(r.billDate),
    financialYear: str(r.financialYear),
    dueDate: str(r.dueDate),
    status: as(r.status, 'DRAFT'),
    matchStatus: as(r.matchStatus, 'NOT_APPLICABLE'),
    taxableValuePaise: num(r.taxableValuePaise),
    cgstPaise: num(r.cgstPaise),
    sgstPaise: num(r.sgstPaise),
    igstPaise: num(r.igstPaise),
    roundOffPaise: num(r.roundOffPaise),
    totalPaise: num(r.totalPaise),
    tdsSection: as(r.tdsSection, 'NONE'),
    tdsRatePct: dec(r.tdsRatePct),
    tdsSuggestedPaise: num(r.tdsSuggestedPaise),
    tdsPaise: num(r.tdsPaise),
    netPayablePaise: net,
    paidPaise: paid,
    outstandingPaise: r.outstandingPaise != null ? num(r.outstandingPaise) : net - paid,
    createdAt: strOrNull(r.createdAt),
    version: num(r.version, 1),
  };
}
export function mapVendorBillDetail(raw: unknown): VendorBillDetail {
  const r = obj(raw);
  const tb = has(r.tdsBreakdown) ? obj(r.tdsBreakdown) : null;
  const j = has(r.journal) ? obj(r.journal) : null;
  const c = has(r.contract) ? obj(r.contract) : null;
  const m = has(r.match) ? obj(r.match) : null;
  return {
    ...mapVendorBill(r),
    description: strOrNull(r.description),
    ledgerAccountCode: str(r.ledgerAccountCode),
    isInterState: bool(r.isInterState),
    itcEligible: r.itcEligible == null ? true : bool(r.itcEligible),
    claimedGstPaise: num(r.claimedGstPaise),
    tdsOverrideReason: strOrNull(r.tdsOverrideReason),
    billableTaxablePaise: numOrNull(r.billableTaxablePaise),
    varianceReason: strOrNull(r.varianceReason),
    approvalRequestId: numOrNull(r.approvalRequestId),
    approval: mapApproval(r.approval),
    decisionReason: strOrNull(r.decisionReason),
    postedOn: strOrNull(r.postedOn),
    journal: j ? { voucherNo: str(j.voucherNo) } : null,
    approvedAt: strOrNull(r.approvedAt),
    cancelledAt: strOrNull(r.cancelledAt),
    cancelledBy: idName(r.cancelledBy),
    cancelReason: strOrNull(r.cancelReason),
    payments: arr(r.payments).map(p => {
      const o = obj(p);
      return { expenseId: num(o.expenseId), amountPaise: num(o.amountPaise), at: str(o.at) };
    }),
    files: mapFiles(r.files),
    contract: c ? { id: num(c.id), title: str(c.title), status: as(c.status, 'ACTIVE') } : null,
    match: m
      ? {
          billableTaxablePaise: num(m.billableTaxablePaise),
          variancePaise: num(m.variancePaise),
          tolerancePaise: num(m.tolerancePaise),
        }
      : null,
    warnings: mapWarnings(r.warnings),
    tdsBreakdown: tb
      ? {
          section: as(tb.section, 'NONE'),
          ratePct: dec(tb.ratePct),
          priorTaxablePaise: num(tb.priorTaxablePaise),
          priorTdsPaise: num(tb.priorTdsPaise),
          thresholdCrossed: as(tb.thresholdCrossed, 'NONE'),
        }
      : null,
    createdBy: idName(r.createdBy),
  };
}
export function mapBillSubmit(raw: unknown): BillSubmitResult {
  const r = obj(raw);
  return {
    id: num(r.id),
    status: as(r.status, 'PENDING_APPROVAL'),
    billNo: strOrNull(r.billNo),
    matchStatus: as(r.matchStatus, 'NOT_APPLICABLE'),
    approvalRequestId: numOrNull(r.approvalRequestId),
    version: num(r.version, 1),
    warnings: mapWarnings(r.warnings),
  };
}
export function mapBillCancel(raw: unknown): BillCancelResult {
  const r = obj(raw);
  return {
    id: num(r.id),
    status: as(r.status, 'CANCELLED'),
    reversalVoucherNo: strOrNull(r.reversalVoucherNo),
    version: num(r.version, 1),
  };
}

// ---------------------------------------------------------------- assets (8.5)

function mapAmc(v: unknown): AssetAmc | null {
  if (!has(v)) return null;
  const o = obj(v);
  return {
    contractId: num(o.contractId ?? o.id),
    vendorName: strOrNull(o.vendorName),
    endDate: strOrNull(o.endDate),
    status: as(o.status, 'ACTIVE'),
  };
}
function mapStatutory(v: unknown, r: Record<string, unknown> = {}): AssetStatutory | null {
  if (has(v)) {
    const o = obj(v);
    return {
      type: as(o.type, 'NONE'),
      validUntil: strOrNull(o.validUntil),
      daysLeft: numOrNull(o.daysLeft),
      complianceItemId: numOrNull(o.complianceItemId ?? r.complianceItemId),
    };
  }
  // Detail rows may carry the flat columns only.
  const type = strOrNull(r.statutoryType);
  if (!type || type === 'NONE') return null;
  return {
    type: type as AssetStatutory['type'],
    validUntil: strOrNull(r.statutoryValidUntil),
    daysLeft: null,
    complianceItemId: numOrNull(r.complianceItemId),
  };
}
export function mapAsset(raw: unknown): Asset {
  const r = obj(raw);
  return {
    id: num(r.id),
    assetCode: str(r.assetCode),
    name: str(r.name),
    category: as(r.category, 'OTHER'),
    status: as(r.status, 'ACTIVE'),
    locationLabel: strOrNull(r.locationLabel ?? r.locationText),
    isCritical: bool(r.isCritical),
    amc: mapAmc(r.amc),
    warrantyUntil: strOrNull(r.warrantyUntil),
    statutory: mapStatutory(r.statutory, r),
    openWorkOrders: Array.isArray(r.openWorkOrders) ? r.openWorkOrders.length : num(r.openWorkOrders),
  };
}
export function mapAssetDetail(raw: unknown): AssetDetail {
  const r = obj(raw);
  return {
    ...mapAsset(r),
    description: strOrNull(r.description),
    locationNodeId: numOrNull(r.locationNodeId ?? obj(r.location).id),
    locationText: strOrNull(r.locationText),
    parentAssetId: numOrNull(r.parentAssetId),
    parent: mapAssetRef(r.parent),
    make: strOrNull(r.make),
    model: strOrNull(r.model),
    serialNo: strOrNull(r.serialNo),
    capacityText: strOrNull(r.capacityText),
    specs: arr(r.specs).map(s => ({ label: str(obj(s).label), value: str(obj(s).value) })),
    installDate: strOrNull(r.installDate),
    purchaseDate: strOrNull(r.purchaseDate),
    purchaseCostPaise: numOrNull(r.purchaseCostPaise),
    supplierVendorId: numOrNull(r.supplierVendorId ?? obj(r.supplier).id),
    supplier: mapVendorRef(r.supplier),
    purchaseOrderId: numOrNull(r.purchaseOrderId ?? obj(r.purchaseOrder).id),
    purchaseOrder: has(r.purchaseOrder)
      ? { id: num(obj(r.purchaseOrder).id), poNumber: strOrNull(obj(r.purchaseOrder).poNumber) }
      : null,
    amcContractId: numOrNull(r.amcContractId ?? obj(r.amc).contractId),
    statusChangedAt: strOrNull(r.statusChangedAt),
    breakdownSince: strOrNull(r.breakdownSince),
    totalDowntimeMinutes: num(r.totalDowntimeMinutes),
    costToDatePaise: num(r.costToDatePaise),
    depreciationMethod: as(r.depreciationMethod, 'NONE'),
    usefulLifeYears: numOrNull(r.usefulLifeYears),
    salvageValuePaise: numOrNull(r.salvageValuePaise),
    wdvRatePct: decOrNull(r.wdvRatePct),
    bookValuePaise: numOrNull(r.bookValuePaise),
    statutoryCertificateNo: strOrNull(r.statutoryCertificateNo),
    statutoryAuthority: strOrNull(r.statutoryAuthority),
    retiredAt: strOrNull(r.retiredAt),
    retireReason: strOrNull(r.retireReason),
    disposalValuePaise: numOrNull(r.disposalValuePaise),
    components: arr(r.components)
      .map(mapAssetRef)
      .filter((a): a is AssetRef => !!a),
    schedules: arr(r.schedules).map(mapSchedule),
    recentWorkOrders: arr(r.recentWorkOrders).map(w => {
      const o = obj(w);
      return {
        id: num(o.id),
        workOrderNo: str(o.workOrderNo),
        title: str(o.title),
        status: as(o.status, 'OPEN'),
        completedAt: strOrNull(o.completedAt),
        dueAt: strOrNull(o.dueAt),
        priority: asOrNull(o.priority),
      };
    }),
    meters: arr(r.meters).map(m => {
      const o = obj(m);
      return {
        id: num(o.id),
        meterCode: str(o.meterCode),
        meterType: as(o.meterType, 'OTHER'),
        status: asOrNull(o.status),
        uom: asOrNull(o.uom),
        lastReadingMilli: numOrNull(o.lastReadingMilli),
        lastReadingDate: strOrNull(o.lastReadingDate),
      };
    }),
    media: mapFiles(r.media),
    qrUrl: strOrNull(r.qrUrl),
    version: num(r.version, 1),
  };
}
export function mapAssetSaved(raw: unknown): AssetSaved {
  const r = obj(raw);
  return {
    id: num(r.id),
    assetCode: str(r.assetCode),
    name: str(r.name),
    category: as(r.category, 'OTHER'),
    status: as(r.status, 'ACTIVE'),
    locationLabel: strOrNull(r.locationLabel),
    isCritical: bool(r.isCritical),
    qrUrl: strOrNull(r.qrUrl),
    statutory: mapStatutory(r.statutory, r),
    version: num(r.version, 1),
  };
}
export function mapAssetStatusResult(raw: unknown): AssetStatusResult {
  const r = obj(raw);
  return {
    id: num(r.id),
    status: as(r.status, 'ACTIVE'),
    totalDowntimeMinutes: num(r.totalDowntimeMinutes),
    version: num(r.version, 1),
  };
}
export function mapAssetScan(raw: unknown): AssetScan {
  const r = obj(raw);
  const last = has(r.lastService) ? obj(r.lastService) : null;
  return {
    id: num(r.id),
    assetCode: str(r.assetCode),
    name: str(r.name),
    category: as(r.category, 'OTHER'),
    status: as(r.status, 'ACTIVE'),
    locationLabel: strOrNull(r.locationLabel),
    isCritical: bool(r.isCritical),
    amc: mapAmc(r.amc),
    openWorkOrders: arr(r.openWorkOrders).map(mapWorkOrder),
    lastService: last ? { workOrderNo: str(last.workOrderNo), completedAt: str(last.completedAt) } : null,
  };
}

// ---------------------------------------------------------------- schedules (8.6)

function mapAssignee(r: Record<string, unknown>): Assignee | null {
  const type = as<Assignee['type']>(r.assigneeType ?? obj(r.assignee).type, 'UNASSIGNED');
  if (type === 'UNASSIGNED') return null;
  const a = obj(r.assignee);
  const id = type === 'VENDOR' ? (r.assigneeVendorId ?? a.id) : (r.assigneeStaffId ?? a.id);
  return { type, id: numOrNull(id), name: strOrNull(a.name ?? a.legalName) };
}
export function mapSchedule(raw: unknown): Schedule {
  const r = obj(raw);
  return {
    id: num(r.id),
    title: str(r.title),
    assetId: numOrNull(r.assetId ?? obj(r.asset).id),
    asset: mapAssetRef(r.asset),
    locationNodeId: numOrNull(r.locationNodeId),
    locationLabel: strOrNull(r.locationLabel),
    workType: as(r.workType, 'PREVENTIVE'),
    triggerType: as(r.triggerType, 'CALENDAR'),
    frequency: asOrNull(r.frequency),
    intervalCount: num(r.intervalCount, 1),
    weekday: numOrNull(r.weekday),
    dayOfMonth: numOrNull(r.dayOfMonth),
    startDate: str(r.startDate),
    endDate: strOrNull(r.endDate),
    leadDays: num(r.leadDays, 3),
    graceDays: num(r.graceDays, 7),
    meterId: numOrNull(r.meterId ?? obj(r.meter).id),
    meterIntervalMilli: numOrNull(r.meterIntervalMilli),
    earlyWarningMilli: numOrNull(r.earlyWarningMilli),
    lastServiceMeterMilli: numOrNull(r.lastServiceMeterMilli),
    checklistTemplateId: numOrNull(r.checklistTemplateId),
    assigneeType: as(r.assigneeType, 'UNASSIGNED'),
    assigneeStaffId: numOrNull(r.assigneeStaffId),
    assigneeVendorId: numOrNull(r.assigneeVendorId),
    assignee: mapAssignee(r),
    vendorContractId: numOrNull(r.vendorContractId),
    priority: as(r.priority, 'P3'),
    estimatedCostPaise: numOrNull(r.estimatedCostPaise),
    photoRequired: r.photoRequired == null ? true : bool(r.photoRequired),
    instructions: strOrNull(r.instructions),
    nextDueDate: strOrNull(r.nextDueDate),
    lastGeneratedKey: strOrNull(r.lastGeneratedKey),
    lastCompletedOn: strOrNull(r.lastCompletedOn),
    status: as(r.status, 'ACTIVE'),
    statusReason: strOrNull(r.statusReason),
    version: num(r.version, 1),
  };
}
export function mapSchedulePreview(raw: unknown): SchedulePreview {
  const r = obj(raw);
  const m = has(r.meterTarget) ? obj(r.meterTarget) : null;
  return {
    occurrences: arr(r.occurrences).map(x => str(x)),
    meterTarget: m
      ? {
          targetMilli: num(m.targetMilli),
          warnAtMilli: num(m.warnAtMilli),
          lastReadingMilli: numOrNull(m.lastReadingMilli),
        }
      : null,
  };
}
export function mapScheduleSaved(raw: unknown): ScheduleSaved {
  const r = obj(raw);
  return {
    id: num(r.id),
    title: str(r.title),
    nextDueDate: strOrNull(r.nextDueDate),
    preview: arr(r.preview).map(x => str(x)),
    version: num(r.version, 1),
  };
}

// ---------------------------------------------------------------- work orders (8.7)

function woAssignee(v: unknown): WorkOrder['assignee'] {
  if (!has(v)) return null;
  const o = obj(v);
  return { type: as(o.type, 'STAFF'), id: numOrNull(o.id), name: strOrNull(o.name) };
}
function assetOf(r: Record<string, unknown>): AssetRef | null {
  if (has(r.asset)) return mapAssetRef(r.asset);
  return null;
}
export function mapWorkOrder(raw: unknown): WorkOrder {
  const r = obj(raw);
  return {
    id: num(r.id),
    workOrderNo: str(r.workOrderNo),
    title: str(r.title),
    source: as(r.source, 'ADHOC'),
    workType: as(r.workType, 'OTHER'),
    priority: as(r.priority, 'P3'),
    status: as(r.status, 'OPEN'),
    isOverdue: bool(r.isOverdue),
    dueAt: str(r.dueAt),
    asset: assetOf(r),
    locationLabel: strOrNull(r.locationLabel),
    assignee: woAssignee(r.assignee),
    slaBreached: bool(r.slaBreached),
  };
}
function mapTimelineRow(v: unknown): TimelineRow {
  const o = obj(v);
  return {
    action: str(o.action),
    at: str(o.at ?? o.createdAt),
    actor: idName(o.actor ?? o.user),
    note: strOrNull(o.note ?? o.reason),
  };
}
export function mapWorkOrderDetail(raw: unknown): WorkOrderDetail {
  const r = obj(raw);
  const ck = obj(r.checklist);
  const sc = has(r.schedule) ? obj(r.schedule) : null;
  const tk = has(r.ticket) ? obj(r.ticket) : null;
  const unit = has(r.unit) ? obj(r.unit) : null;
  return {
    ...mapWorkOrder(r),
    scheduleId: numOrNull(r.scheduleId ?? sc?.id),
    schedule: sc
      ? { id: num(sc.id), title: str(sc.title), triggerType: asOrNull<TriggerType>(sc.triggerType) }
      : null,
    meterReadingRequired:
      r.meterReadingRequired != null
        ? bool(r.meterReadingRequired)
        : sc?.triggerType === 'METER' || sc?.triggerType === 'CALENDAR_OR_METER',
    occurrenceKey: strOrNull(r.occurrenceKey),
    ticketId: numOrNull(r.ticketId ?? tk?.id),
    ticket: tk ? { id: num(tk.id), title: strOrNull(tk.title) } : null,
    assetId: numOrNull(r.assetId ?? obj(r.asset).id),
    locationNodeId: numOrNull(r.locationNodeId),
    unitId: numOrNull(r.unitId ?? unit?.id),
    unitLabel: strOrNull(r.unitLabel ?? unit?.label),
    description: strOrNull(r.description),
    assigneeType: as(r.assigneeType ?? obj(r.assignee).type, 'UNASSIGNED'),
    assigneeStaffId: numOrNull(
      r.assigneeStaffId ?? (obj(r.assignee).type === 'STAFF' ? obj(r.assignee).id : null),
    ),
    assigneeVendorId: numOrNull(
      r.assigneeVendorId ?? (obj(r.assignee).type === 'VENDOR' ? obj(r.assignee).id : null),
    ),
    assigneeUserId: numOrNull(r.assigneeUserId),
    vendorContractId: numOrNull(r.vendorContractId),
    purchaseOrderId: numOrNull(r.purchaseOrderId ?? obj(r.purchaseOrder).id),
    responseDueAt: strOrNull(r.responseDueAt),
    holdReason: strOrNull(r.holdReason),
    assignedAt: strOrNull(r.assignedAt),
    acceptedAt: strOrNull(r.acceptedAt),
    startedAt: strOrNull(r.startedAt),
    completedAt: strOrNull(r.completedAt),
    completedBy: idName(r.completedBy),
    completionNote: strOrNull(r.completionNote),
    verifiedAt: strOrNull(r.verifiedAt),
    verifiedBy: idName(r.verifiedBy),
    signOffNote: strOrNull(r.signOffNote),
    reopenCount: num(r.reopenCount),
    rating: numOrNull(r.rating),
    labourCostPaise: num(r.labourCostPaise),
    materialCostPaise: num(r.materialCostPaise),
    otherCostPaise: num(r.otherCostPaise),
    totalCostPaise: num(r.totalCostPaise),
    meterReadingMilli: numOrNull(r.meterReadingMilli),
    downtimeMinutes: numOrNull(r.downtimeMinutes),
    checklist: {
      templateId: numOrNull(ck.templateId ?? r.checklistTemplateId),
      runId: numOrNull(ck.runId ?? r.checklistRunId),
      result: asOrNull(ck.result ?? r.checklistResult),
    },
    photoRequired: r.photoRequired == null ? true : bool(r.photoRequired),
    photos: mapFiles(r.photos),
    cancelledAt: strOrNull(r.cancelledAt),
    cancelReason: strOrNull(r.cancelReason),
    timeline: arr(r.timeline).map(mapTimelineRow),
    createdAt: strOrNull(r.createdAt),
    version: num(r.version, 1),
  };
}
export function mapWorkOrderSaved(raw: unknown): WorkOrderSaved {
  const r = obj(raw);
  return {
    id: num(r.id),
    workOrderNo: str(r.workOrderNo),
    status: as(r.status, 'OPEN'),
    source: as(r.source, 'ADHOC'),
    assetId: numOrNull(r.assetId),
    priority: as(r.priority, 'P3'),
    dueAt: str(r.dueAt),
    responseDueAt: strOrNull(r.responseDueAt),
    assignee: has(r.assignee)
      ? { type: as(obj(r.assignee).type, 'STAFF'), name: strOrNull(obj(r.assignee).name) }
      : null,
    version: num(r.version, 1),
  };
}
export function mapWorkStatusResult(raw: unknown): WorkStatusResult {
  const r = obj(raw);
  return {
    id: num(r.id),
    status: as(r.status, 'IN_PROGRESS'),
    startedAt: strOrNull(r.startedAt),
    completedAt: strOrNull(r.completedAt),
    slaBreached: bool(r.slaBreached),
    version: num(r.version, 1),
  };
}

// ---------------------------------------------------------------- meters (8.8)

export function mapMeter(raw: unknown): Meter {
  const r = obj(raw);
  const u = has(r.unit) ? obj(r.unit) : null;
  const a = has(r.asset) ? obj(r.asset) : null;
  return {
    id: num(r.id),
    meterCode: str(r.meterCode),
    meterType: as(r.meterType, 'OTHER'),
    scope: as(r.scope, 'COMMON'),
    unit: u ? { id: num(u.id), label: str(u.label) } : null,
    asset: a ? { id: num(a.id), assetCode: str(a.assetCode) } : null,
    uom: as(r.uom, 'UNITS'),
    isBillable: bool(r.isBillable),
    status: as(r.status, 'ACTIVE'),
    lastReadingMilli: numOrNull(r.lastReadingMilli),
    lastReadingDate: strOrNull(r.lastReadingDate),
    multiplier: dec(r.multiplier, '1.0000'),
    serialNo: strOrNull(r.serialNo),
  };
}
export function mapMeterDetail(raw: unknown): MeterDetail {
  const r = obj(raw);
  const rb = has(r.replacedBy) ? obj(r.replacedBy) : null;
  return {
    ...mapMeter(r),
    locationNodeId: numOrNull(r.locationNodeId),
    multiplier: dec(r.multiplier, '1.0000'),
    serialNo: strOrNull(r.serialNo),
    installedOn: strOrNull(r.installedOn),
    initialReadingMilli: num(r.initialReadingMilli),
    statusChangedAt: strOrNull(r.statusChangedAt),
    replacedByMeterId: numOrNull(r.replacedByMeterId ?? rb?.id),
    replacedBy: rb ? { id: num(rb.id), meterCode: str(rb.meterCode) } : null,
    notes: strOrNull(r.notes),
    recentReadings: arr(r.recentReadings).map(mapReading),
    version: num(r.version, 1),
  };
}
export function mapMeterReplace(raw: unknown) {
  const r = obj(raw);
  return { oldMeterId: num(r.oldMeterId), newMeterId: num(r.newMeterId) };
}

// ---------------------------------------------------------------- readings (8.9)

function mapReadingMeter(v: unknown): ReadingMeterRef | null {
  if (!has(v)) return null;
  const o = obj(v);
  return {
    id: num(o.id),
    meterCode: str(o.meterCode),
    unitLabel: strOrNull(o.unitLabel ?? obj(o.unit).label),
    uom: as(o.uom, 'UNITS'),
  };
}
export function mapReading(raw: unknown): Reading {
  const r = obj(raw);
  return {
    id: num(r.id),
    meter: mapReadingMeter(r.meter),
    readingDate: str(r.readingDate),
    readingMilli: num(r.readingMilli),
    consumptionMilli: num(r.consumptionMilli),
    readingType: as(r.readingType, 'NORMAL'),
    source: as(r.source, 'MANUAL'),
    flag: as(r.flag, 'NONE'),
    status: as(r.status, 'RECORDED'),
    hasPhoto: r.hasPhoto != null ? bool(r.hasPhoto) : r.photoFileId != null,
    recordedBy: idName(r.recordedBy),
    billedAt: strOrNull(r.billedAt),
    previousReadingMilli: numOrNull(r.previousReadingMilli),
    note: strOrNull(r.note),
    version: num(r.version, 1),
  };
}
export function mapRouteRow(raw: unknown): RouteRow {
  const r = obj(raw);
  const m = obj(r.meter ?? r);
  const last = has(r.lastReading) ? obj(r.lastReading) : null;
  return {
    meter: {
      id: num(m.id ?? r.meterId),
      meterCode: str(m.meterCode),
      unitLabel: strOrNull(m.unitLabel ?? obj(m.unit).label),
      uom: as(m.uom, 'UNITS'),
      meterType: asOrNull(m.meterType),
      scope: asOrNull<MeterScope>(m.scope),
      multiplier: dec(m.multiplier, '1.0000'),
      isBillable: bool(m.isBillable),
    },
    lastReadingMilli: numOrNull(last ? last.readingMilli : r.lastReadingMilli),
    lastReadingDate: strOrNull(last ? last.readingDate : r.lastReadingDate),
    averageConsumptionMilli: numOrNull(r.averageConsumptionMilli ?? r.avgConsumptionMilli),
    photoRequired: bool(r.photoRequired),
  };
}
export function mapReadingSaved(raw: unknown): ReadingSaved {
  const r = obj(raw);
  return {
    id: num(r.id),
    meterId: num(r.meterId),
    readingDate: str(r.readingDate),
    readingMilli: num(r.readingMilli),
    previousReadingMilli: numOrNull(r.previousReadingMilli),
    consumptionMilli: num(r.consumptionMilli),
    flag: as(r.flag, 'NONE'),
    status: as(r.status, 'RECORDED'),
    version: num(r.version, 1),
  };
}
export function mapApproveResult(raw: unknown): ApproveResult {
  const r = obj(raw);
  return {
    approved: num(r.approved),
    skippedFlagged: num(r.skippedFlagged),
    skippedPreviousPending: num(r.skippedPreviousPending),
    failed: arr(r.failed).map(f => ({ id: num(obj(f).id), code: str(obj(f).code) })),
  };
}
export function mapImportResult(raw: unknown): ImportResult {
  const r = obj(raw);
  return {
    rows: num(r.rows),
    valid: num(r.valid),
    errors: arr(r.errors).map(e => {
      const o = obj(e);
      return { row: num(o.row), code: str(o.code), message: str(o.message) };
    }),
    saved: num(r.saved),
  };
}
export function mapConsumption(raw: unknown): Consumption {
  const r = obj(raw);
  const u = obj(r.unit);
  return {
    unit: { id: num(u.id), label: str(u.label) },
    meterType: as(r.meterType, 'WATER'),
    uom: as(r.uom, 'KL'),
    hasBillableMeter: r.hasBillableMeter == null ? true : bool(r.hasBillableMeter),
    months: arr(r.months).map(m => {
      const o = obj(m);
      return {
        month: str(o.month),
        consumptionMilli: num(o.consumptionMilli),
        isEstimated: bool(o.isEstimated),
      };
    }),
    societyMedianMilli: numOrNull(r.societyMedianMilli),
  };
}
