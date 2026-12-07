'use client';
/**
 * Module 21 shared hooks: what the member may do (permissions + plan, spec 2) and `useLoad` readers for every list
 * and detail the screens show. Readers re-run when their query changes and expose `reload()` for after a write.
 */
import { useFeature } from '@/hooks/useFeature';
import { useLoad } from '@/hooks/useLoad';
import { usePermission } from '@/hooks/usePermission';
import { useReadableFeature } from '@/lib/entitlements';
import { assetsService, schedulesService, workOrdersService } from '@/services/vendors.assets';
import { vendorBillsService } from '@/services/vendors.bills';
import { meConsumptionService } from '@/services/vendors.me';
import { metersService, readingsService } from '@/services/vendors.meters';
import { purchaseOrdersService } from '@/services/vendors.purchaseOrders';
import { contractsService, vendorsService } from '@/services/vendors.vendors';
import type {
  AssetListQuery,
  BillListQuery,
  ConsumptionQuery,
  ContractListQuery,
  MeterListQuery,
  PoListQuery,
  ReadingListQuery,
  ScheduleListQuery,
  TdsPreviewQuery,
  VendorListQuery,
  WorkOrderListQuery,
} from '@/types/vendors';
import { VENDORS_FEATURE as F, VENDORS_PERMS as K } from './format';

/**
 * Every capability flag the module 21 screens need. `read` = the tab or list may show (feature in plan or kept
 * read-only after a downgrade); action flags need the permission and the feature in the plan. The API decides.
 */
export function useVendorsCaps() {
  const vView = usePermission(K.vendorsView);
  const vCreate = usePermission(K.vendorsCreate);
  const vEdit = usePermission(K.vendorsEdit);
  const vDelete = usePermission(K.vendorsDelete);
  const poView = usePermission(K.poView);
  const poCreate = usePermission(K.poCreate);
  const poEdit = usePermission(K.poEdit);
  const poApprove = usePermission(K.poApprove);
  const aView = usePermission(K.assetsView);
  const aCreate = usePermission(K.assetsCreate);
  const aEdit = usePermission(K.assetsEdit);
  const aDelete = usePermission(K.assetsDelete);
  const bankView = usePermission(K.bankView);

  const master = useFeature(F.vendorMaster);
  const masterRead = useReadableFeature(F.vendorMaster);
  const bank = useFeature(F.bankDetails);
  const bankRead = useReadableFeature(F.bankDetails);
  const makerChecker = useFeature(F.bankMakerChecker);
  const kyc = useFeature(F.kycDocuments);
  const blacklisting = useFeature(F.blacklisting);
  const portal = useFeature(F.vendorPortal);
  const rating = useReadableFeature(F.rating);
  const ratingOn = useFeature(F.rating);
  const contracts = useFeature(F.contracts);
  const contractsRead = useReadableFeature(F.contracts);
  const sla = useReadableFeature(F.slaTracking);
  const pos = useFeature(F.purchaseOrders);
  const posRead = useReadableFeature(F.purchaseOrders);
  const threshold = useFeature(F.thresholdApprovals);
  const comparison = useFeature(F.comparisonSheet);
  const receipts = useFeature(F.receipts);
  const bills = useFeature(F.bills);
  const billsRead = useReadableFeature(F.bills);

  const register = useFeature(F.assetRegister);
  const registerRead = useReadableFeature(F.assetRegister);
  const qrTags = useFeature(F.qrTags);
  const qrInfo = useReadableFeature(F.qrInfoPage);
  const warrantyAmc = useFeature(F.warrantyAmc);
  const statutory = useFeature(F.statutory);
  const breakdown = useFeature(F.breakdown);
  const lifecycle = useFeature(F.lifecycleCost);
  const lifecycleRead = useReadableFeature(F.lifecycleCost);
  const calendarPm = useFeature(F.calendarPm);
  const calendarRead = useReadableFeature(F.calendarPm);
  const meterPm = useFeature(F.meterPm);
  const checklists = useFeature(F.checklists);
  // BR-21-60: either key opens meters and readings.
  const metersKey = useFeature(F.meters);
  const meteredKey = useFeature(F.meteredBilling);
  const metersKeyRead = useReadableFeature(F.meters);
  const meteredKeyRead = useReadableFeature(F.meteredBilling);
  const meters = metersKey || meteredKey;
  const metersRead = metersKeyRead || meteredKeyRead;

  return {
    /** Base keys of the two admin pages (read mode). */
    vendorsInPlan: masterRead || posRead || billsRead,
    assetsInPlan: registerRead || metersRead,
    vendors: {
      read: vView && masterRead,
      create: vCreate && master,
      edit: vEdit && master,
      delete: vDelete && master,
      status: vEdit && master,
      blacklist: vEdit && blacklisting,
      kyc: (vCreate || vEdit) && kyc,
      portal: vEdit && portal,
      /** Rating columns show with the scorecard key (read mode). */
      rating,
    },
    bank: {
      read: vView && bankRead,
      propose: vEdit && bank,
      /** S3 also hides Verify / Reject from the maker (`pendingBank.requestedBy`). */
      verify: vEdit && bankView && makerChecker,
      reveal: vView && bankView && bank,
    },
    contracts: {
      read: vView && contractsRead,
      create: vCreate && contracts,
      edit: vEdit && contracts,
      delete: vDelete && contracts,
    },
    po: {
      read: poView && posRead,
      create: poCreate && pos,
      edit: poEdit && pos,
      submit: poCreate && pos && threshold,
      receive: poEdit && receipts,
      quotations: comparison,
    },
    bills: {
      read: poView && billsRead,
      create: poCreate && bills,
      edit: poEdit && bills,
      submit: poCreate && bills && threshold,
      cancel: poApprove && bills,
    },
    assets: {
      read: aView && registerRead,
      create: aCreate && register,
      edit: aEdit && register,
      delete: aDelete && register,
      qrTags: aView && qrTags,
      rotateQr: aEdit && qrTags,
      scan: aView && qrInfo,
      warrantyAmc,
      statutory,
      breakdown,
      lifecycle: lifecycleRead,
      lifecycleEdit: lifecycle,
    },
    schedules: {
      read: aView && calendarRead,
      create: aCreate && calendarPm,
      edit: aEdit && calendarPm,
      meterTrigger: meterPm,
      checklists,
    },
    workOrders: {
      read: aView && registerRead,
      create: aCreate && register,
      edit: aEdit && register,
      sla,
      rate: aEdit && ratingOn,
      checklists,
    },
    meters: {
      read: aView && metersRead,
      create: aCreate && meters,
      edit: aEdit && meters,
      import: aCreate && meters,
    },
  };
}
export type VendorsCaps = ReturnType<typeof useVendorsCaps>;

const k = (q: unknown) => JSON.stringify(q ?? null);
/** Loads `fn(id)`; a null id loads nothing (a closed drawer). */
function useById<T>(fn: (id: number) => Promise<T>, id: number | null) {
  return useLoad(() => (id ? fn(id) : Promise.resolve(null)), id);
}

// part A
export const useVendorList = (q: VendorListQuery) => useLoad(() => vendorsService.list(q), k(q));
export const useVendorDetail = (id: number | null) => useById(vendorsService.detail, id);
/** D1 picker list (PO, bill and contract editors); `on = false` loads nothing. */
export const useVendorOptionList = (on = true, includeInactive = false) =>
  useLoad(
    () => (on ? vendorsService.options({ includeInactive }) : Promise.resolve([])),
    `vendor-options-${on}-${includeInactive}`,
  );
/** D2 society GST state and client settings; a failure leaves `data` null and screens use the spec defaults. */
export const useVendorsMeta = (on = true) =>
  useLoad(() => (on ? vendorsService.meta().catch(() => null) : Promise.resolve(null)), `vendors-meta-${on}`);
export const useContractList = (q: ContractListQuery) => useLoad(() => contractsService.list(q), k(q));
export const useContractDetail = (id: number | null) => useById(contractsService.detail, id);
// part B
export const usePoList = (q: PoListQuery) => useLoad(() => purchaseOrdersService.list(q), k(q));
export const usePoDetail = (id: number | null) => useById(purchaseOrdersService.detail, id);
export const useBillList = (q: BillListQuery) => useLoad(() => vendorBillsService.list(q), k(q));
export const useBillDetail = (id: number | null) => useById(vendorBillsService.detail, id);
/** Null query (no vendor or amount yet) loads nothing. */
export const useTdsPreview = (q: TdsPreviewQuery | null) =>
  useLoad(() => (q ? vendorBillsService.tdsPreview(q) : Promise.resolve(null)), k(q));
// part C
export const useAssetList = (q: AssetListQuery) => useLoad(() => assetsService.list(q), k(q));
export const useAssetDetail = (id: number | null) => useById(assetsService.detail, id);
export const useScheduleList = (q: ScheduleListQuery) => useLoad(() => schedulesService.list(q), k(q));
export const useScheduleDetail = (id: number | null) => useById(schedulesService.detail, id);
export const useSchedulePreview = (id: number | null) => useById(schedulesService.preview, id);
export const useWorkOrderList = (q: WorkOrderListQuery) => useLoad(() => workOrdersService.list(q), k(q));
export const useWorkOrderDetail = (id: number | null) => useById(workOrdersService.detail, id);
// part D
export const useAssetScan = (qrToken: string) => useLoad(() => assetsService.scan(qrToken), qrToken);
export const useMeterList = (q: MeterListQuery) => useLoad(() => metersService.list(q), k(q));
export const useMeterDetail = (id: number | null) => useById(metersService.detail, id);
export const useReadingList = (q: Omit<ReadingListQuery, 'route'>) =>
  useLoad(() => readingsService.list(q), k(q));
export const useRouteSheet = (q: Omit<ReadingListQuery, 'route'>) =>
  useLoad(() => readingsService.route(q), k(q));
export const useConsumption = (q: ConsumptionQuery | null) =>
  useLoad(() => (q ? meConsumptionService.get(q) : Promise.resolve(null)), k(q));
