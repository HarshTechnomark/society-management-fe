/**
 * Module 21 plan keys (spec 2) and permission groups, kept free of client code so server route pages can import
 * them. `format.ts` re-exports everything here.
 */
import { PERMISSIONS } from '@/constants/permissions';

// ---------------------------------------------------------------- plan keys (spec 2)

export const VENDORS_FEATURE = {
  /** `/vendors*`: base key of the Vendors page. */
  vendorMaster: 'procurement.vendor_master',
  gstinPan: 'procurement.gstin_and_pan_validation',
  bankDetails: 'procurement.bank_details_with_verification',
  bankMakerChecker: 'procurement.bank_change_maker_checker',
  kycDocuments: 'procurement.kyc_documents_and_expiry',
  blacklisting: 'procurement.blacklisting',
  vendorPortal: 'procurement.vendor_portal',
  rating: 'procurement.vendor_rating_and_scorecard',
  contracts: 'procurement.amc_and_service_contracts',
  renewalReminders: 'procurement.renewal_reminders',
  slaTracking: 'procurement.sla_tracking',
  purchaseOrders: 'procurement.purchase_and_work_orders',
  thresholdApprovals: 'procurement.threshold_based_approvals',
  comparisonSheet: 'procurement.comparison_sheet',
  receipts: 'procurement.receipt_and_completion',
  bills: 'procurement.vendor_bills_and_three_way_match',
  paymentHandoff: 'procurement.payment_handoff_to_m07',
  ticketDispatch: 'helpdesk.vendor_dispatch_from_ticket',
  /** `/assets*`, `/work-orders*`: base key of the Assets page. */
  assetRegister: 'assets.asset_register',
  qrTags: 'assets.qr_asset_tags',
  qrInfoPage: 'assets.asset_qr_information_page',
  warrantyAmc: 'assets.warranty_and_amc_links',
  statutory: 'assets.statutory_inspections',
  breakdown: 'assets.breakdown_and_downtime',
  lifecycleCost: 'assets.lifecycle_cost_and_replacement_planning',
  calendarPm: 'assets.calendar_pm_plans',
  meterPm: 'assets.meter_based_pm_plans',
  autoWorkOrders: 'assets.auto_work_orders_into_m09',
  checklists: 'assets.inspection_checklists_with_photo_proof',
  /** Meters and readings: this key **or** `billing.metered_water_slabs` (BR-21-60). */
  meters: 'assets.meter_registry_and_readings',
  meteredBilling: 'billing.metered_water_slabs',
  meteredHandoff: 'assets.metered_billing_handoff',
  /** `GET /me/utility-readings`. */
  residentConsumption: 'assets.resident_consumption_view',
} as const;

// ---------------------------------------------------------------- permissions (spec 2)

const V = PERMISSIONS.vendors;
export const VENDORS_PERMS = {
  vendorsView: V.vendors.view,
  vendorsCreate: V.vendors.create,
  vendorsEdit: V.vendors.edit,
  vendorsDelete: V.vendors.delete,
  poView: V.purchaseOrders.view,
  poCreate: V.purchaseOrders.create,
  poEdit: V.purchaseOrders.edit,
  poApprove: V.purchaseOrders.approve,
  assetsView: V.assets.view,
  assetsCreate: V.assets.create,
  assetsEdit: V.assets.edit,
  assetsDelete: V.assets.delete,
  /** Second key for bank verify and reveal (checked in the service). */
  bankView: PERMISSIONS.finance.bank.view,
  /** Resident consumption card (8.9.6). */
  residentDues: PERMISSIONS.resident.dues.view,
} as const;

/** A scanned tag is 16 letters or digits (BR-21-50); anything else is "not found" without a call. */
export const QR_TOKEN = /^[A-Za-z0-9]{16}$/;
