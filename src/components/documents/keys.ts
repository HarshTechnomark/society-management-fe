/**
 * Module 23 plan keys (spec 2.1) and permission groups (spec 2), kept free of client code so server route pages can
 * import them. `format.ts` re-exports everything here.
 */
import { PERMISSIONS } from '@/constants/permissions';

// ---------------------------------------------------------------- plan keys (spec 2.1, module 04 catalogue)

export const DOCUMENTS_FEATURE = {
  /** Library pages, `/me/society-documents` (Starter). */
  folderRepository: 'documents.folder_repository',
  versions: 'documents.versions',
  tagsAndMetadata: 'documents.tags_and_metadata',
  /** `q` on the document list. */
  search: 'documents.search',
  /** Validity dates and the expiring tab (Standard). */
  expiryTracking: 'documents.expiry_tracking',
  complianceTemplates: 'documents.compliance_templates',
  /** Compliance pages (Standard). */
  complianceCalendar: 'documents.compliance_calendar',
  escalations: 'documents.escalations',
  /** Certificate pages (Starter). */
  certificateDesk: 'documents.certificate_desk',
  certificateTemplates: 'documents.certificate_templates',
  qrVerification: 'documents.qr_verification',
  autoDuesCheck: 'documents.auto_dues_check',
  /** Bye-laws block of the resident Rules page. */
  bylawsLibrary: 'documents.bylaws_library',
  healthScore: 'documents.compliance_health_score',
  /** Packs (Premium): HANDOVER needs this, AUDIT needs `auditPack`. */
  handoverPack: 'documents.handover_pack',
  auditPack: 'documents.audit_compliance_pack',
  textSearch: 'documents.document_text_search',
  bulkCertificates: 'documents.bulk_certificate_generation',
  /** Share certificate PDF and QR (Premium). */
  digitalShareCertificates: 'documents.digital_share_certificates',
  /** Registers pages, `/me/membership` (Starter). */
  statutoryRegisters: 'documents.statutory_registers',
  /** Rule book, violations, `/me/rule-book`, `/me/violations` (Starter). */
  ruleBook: 'documents.rule_book_and_fines',
} as const;

// ---------------------------------------------------------------- permissions (spec 2, ROLES_AND_PERMISSIONS.md)

const D = PERMISSIONS.documents;
const RD = PERMISSIONS.resident.documents;
export const DOCUMENTS_PERMS = {
  documentsView: D.documents.view,
  documentsCreate: D.documents.create,
  documentsEdit: D.documents.edit,
  documentsDelete: D.documents.delete,
  registersView: D.registers.view,
  registersEdit: D.registers.edit,
  registersExport: D.registers.export,
  complianceView: D.compliance.view,
  complianceCreate: D.compliance.create,
  complianceEdit: D.compliance.edit,
  rulesView: D.rules.view,
  rulesCreate: D.rules.create,
  rulesEdit: D.rules.edit,
  rulesApprove: D.rules.approve,
  certificatesView: D.certificates.view,
  certificatesCreate: D.certificates.create,
  certificatesApprove: D.certificates.approve,
  /** Resident: society documents, my certificates, membership, rule book, my violations. */
  residentView: RD.view,
  /** Resident: raise / cancel a certificate request, respond to a notice, appeal a fine. */
  residentCreate: RD.create,
  /** Module 09: unmasked nominee mobiles (BR-23-45). */
  contactsView: PERMISSIONS.residents.contacts.view,
} as const;

/** Route ids are positive integers; anything else is a 404 without a call. */
export const ROUTE_ID = /^[1-9]\d{0,19}$/;
export const routeId = (raw: string): number | null => {
  const id = Number(raw);
  return ROUTE_ID.test(raw) && Number.isSafeInteger(id) ? id : null;
};
/** Verification codes are 16 letters or digits (BR-23-24); the page still asks the API for anything else (same 404). */
export const VERIFY_CODE = /^[A-Za-z0-9]{16}$/;
