'use client';
/**
 * Module 23 shared hooks: what the member may do (permissions + plan, spec 2) and `useLoad` readers for every list
 * and detail the screens show. Readers re-run when their query changes and expose `reload()` after a write. The FE
 * has no realtime client yet, so pack / export / PDF status polls with `useEvery`.
 */
import { useEffect, useRef } from 'react';
import { useFeature } from '@/hooks/useFeature';
import { useLoad } from '@/hooks/useLoad';
import { usePermission } from '@/hooks/usePermission';
import { useReadableFeature } from '@/lib/entitlements';
import {
  certificateRequestsService,
  certificateTypesService,
  meCertificatesService,
} from '@/services/documents.certificates';
import { complianceService } from '@/services/documents.compliance';
import {
  documentsService,
  foldersService,
  meDocumentsService,
  packsService,
} from '@/services/documents.library';
import {
  meMembershipService,
  memberRegisterService,
  nominationsService,
  registerExportsService,
  shareCertificatesService,
} from '@/services/documents.registers';
import {
  meRuleBookService,
  meViolationsService,
  rulesService,
  violationsService,
} from '@/services/documents.rulebook';
import { documentsSettingsService } from '@/services/documents.settings';
import type {
  CertificateRequestQuery,
  ComplianceItemQuery,
  DocumentListQuery,
  DocumentsSettingNamespace,
  MemberListQuery,
  MyCertificateQuery,
  OccurrenceQuery,
  PageQuery,
  ResidentDocumentQuery,
  RuleListQuery,
  ShareListQuery,
  ViolationListQuery,
} from '@/types/documents';
import { DOCUMENTS_FEATURE as F, DOCUMENTS_PERMS as K } from './keys';

/**
 * Every capability flag the module 23 screens need. `read` = the page or list may show (feature in plan or kept
 * read-only after a downgrade); action flags need the permission and the feature in the plan. The API decides.
 */
export function useDocumentsCaps() {
  const dView = usePermission(K.documentsView);
  const dCreate = usePermission(K.documentsCreate);
  const dEdit = usePermission(K.documentsEdit);
  const dDelete = usePermission(K.documentsDelete);
  const rgView = usePermission(K.registersView);
  const rgEdit = usePermission(K.registersEdit);
  const rgExport = usePermission(K.registersExport);
  const cView = usePermission(K.complianceView);
  const cCreate = usePermission(K.complianceCreate);
  const cEdit = usePermission(K.complianceEdit);
  const ruView = usePermission(K.rulesView);
  const ruCreate = usePermission(K.rulesCreate);
  const ruEdit = usePermission(K.rulesEdit);
  const ruApprove = usePermission(K.rulesApprove);
  const ceView = usePermission(K.certificatesView);
  const ceCreate = usePermission(K.certificatesCreate);
  const ceApprove = usePermission(K.certificatesApprove);
  const rView = usePermission(K.residentView);
  const rCreate = usePermission(K.residentCreate);
  const contacts = usePermission(K.contactsView);

  const repo = useFeature(F.folderRepository);
  const repoRead = useReadableFeature(F.folderRepository);
  const versions = useFeature(F.versions);
  const versionsRead = useReadableFeature(F.versions);
  const tags = useFeature(F.tagsAndMetadata);
  const search = useFeature(F.search);
  const expiry = useFeature(F.expiryTracking);
  const expiryRead = useReadableFeature(F.expiryTracking);
  const handover = useFeature(F.handoverPack);
  const handoverRead = useReadableFeature(F.handoverPack);
  const audit = useFeature(F.auditPack);
  const auditRead = useReadableFeature(F.auditPack);
  const textSearch = useFeature(F.textSearch);
  const templates = useFeature(F.complianceTemplates);
  const calendar = useFeature(F.complianceCalendar);
  const calendarRead = useReadableFeature(F.complianceCalendar);
  const escalations = useReadableFeature(F.escalations);
  const health = useReadableFeature(F.healthScore);
  const desk = useFeature(F.certificateDesk);
  const deskRead = useReadableFeature(F.certificateDesk);
  const certTemplates = useFeature(F.certificateTemplates);
  const qr = useFeature(F.qrVerification);
  const duesCheck = useFeature(F.autoDuesCheck);
  const bulk = useFeature(F.bulkCertificates);
  const registers = useFeature(F.statutoryRegisters);
  const registersRead = useReadableFeature(F.statutoryRegisters);
  const digitalShares = useReadableFeature(F.digitalShareCertificates);
  const rules = useFeature(F.ruleBook);
  const rulesRead = useReadableFeature(F.ruleBook);
  const bylaws = useReadableFeature(F.bylawsLibrary);

  return {
    /** Any admin module 23 page in the plan (read mode). */
    inPlan: repoRead || deskRead || registersRead || rulesRead || calendarRead,
    library: {
      read: dView && repoRead,
      upload: dCreate && repo,
      /** Metadata, rename / create folder, restore, unarchive, access log, storage. */
      edit: dEdit && repo,
      addVersion: dEdit && versions,
      versions: dView && versionsRead,
      tags: dCreate && tags,
      search: dView && search,
      textSearch: dView && textSearch,
      /** Archive, delete empty folder, legal hold (hold changes also need step-up). */
      delete: dDelete && repo,
      hold: dDelete && repo,
      accessLog: dEdit && repoRead,
      storage: dEdit && repoRead,
      expiry: dView && expiryRead,
      editValidity: (dCreate || dEdit) && expiry,
    },
    packs: {
      read: dEdit && (handoverRead || auditRead),
      handover: dEdit && handover,
      audit: dEdit && audit,
    },
    certificates: {
      read: ceView && deskRead,
      /** Raise on behalf, cancel an admin-raised request. */
      create: ceCreate && desk,
      bulk: ceCreate && bulk,
      /** Waive fee, revoke (step-up), regenerate PDF; approval decisions in module 14. */
      approve: ceApprove && desk,
      templates: ceView && certTemplates,
      duesCheck: ceView && duesCheck,
      qr,
      /** Certificates › Settings: view with `.view`, edit with `.approve` (BE README D14). */
      settings: { read: ceView && deskRead, edit: ceApprove && desk },
    },
    registers: {
      read: rgView && registersRead,
      /** Admit, correct, cease (step-up), import (step-up), nominations, share certificate drafts. */
      edit: rgEdit && registers,
      export: rgExport && registersRead,
      sharePdf: rgView && digitalShares,
      /** Unmasked nominee mobiles (BR-23-45). */
      contacts,
    },
    rules: {
      read: ruView && rulesRead,
      create: ruCreate && rules,
      edit: ruEdit && rules,
      /** Publish, retire, violation decision and appeal decision (step-up). */
      approve: ruApprove && rules,
    },
    violations: {
      read: ruView && rulesRead,
      record: ruCreate && rules,
      /** Edit, notice, response, hearing, appeal on behalf, waiver request. */
      edit: ruEdit && rules,
      decide: ruApprove && rules,
    },
    compliance: {
      read: cView && calendarRead,
      create: cCreate && calendar,
      templates: cCreate && templates,
      /** Change, complete any occurrence, not applicable, pause / resume / close. Owners complete their own (`canComplete`). */
      edit: cEdit && calendar,
      escalations: cView && escalations,
      healthScore: cView && health,
    },
    settings: {
      /** Settings › Documents: any of the namespaces it shows (D14). */
      read: (dView || ruView || cView) && (repoRead || rulesRead || calendarRead),
      documents: { read: dView, edit: dEdit },
      // The API reads these with `documents.documents.view` (D14); the block shows only to people of that area.
      registers: { read: dView && (rgView || rgEdit), edit: rgEdit },
      rules: { read: ruView, edit: ruApprove },
      compliance: { read: dView && (cView || cEdit), edit: cEdit },
    },
    me: {
      documents: rView && repoRead,
      certificates: rView && deskRead,
      requestCertificate: rCreate && desk,
      membership: rView && registersRead,
      ruleBook: rView && rulesRead,
      bylaws: rView && bylaws,
      violations: rView && rulesRead,
      /** Respond to a notice, appeal a fine (the record's `canRespond` / `canAppeal` decide too). */
      act: rCreate && rules,
    },
  };
}
export type DocumentsCaps = ReturnType<typeof useDocumentsCaps>;

/** Calls `fn` every `ms` while `on` (pack, export or PDF status); stops when hidden or unmounted. */
export function useEvery(fn: () => void, ms: number, on = true) {
  const ref = useRef(fn);
  useEffect(() => {
    ref.current = fn;
  });
  useEffect(() => {
    if (!on || ms <= 0) return;
    const t = setInterval(() => {
      if (typeof document === 'undefined' || document.visibilityState !== 'hidden') ref.current();
    }, ms);
    return () => clearInterval(t);
  }, [ms, on]);
}

const k = (q: unknown) => JSON.stringify(q ?? null);
/** Loads `fn(id)`; a null id loads nothing (a closed drawer). */
function useById<T>(fn: (id: number) => Promise<T>, id: number | null) {
  return useLoad(() => (id ? fn(id) : Promise.resolve(null)), id);
}
/** A queued / running job reloads every `ms` until READY or FAILED. */
function useJob<T extends { status: string }>(fn: (id: number) => Promise<T>, id: number | null, ms: number) {
  const load = useById(fn, id);
  const running = load.data?.status === 'QUEUED' || load.data?.status === 'RUNNING';
  useEvery(load.reload, ms, !!id && running);
  return load;
}

// FE-a: library and compliance
export const useFolderTree = (on = true) =>
  useLoad(() => (on ? foldersService.tree() : Promise.resolve(null)), `folders-${on}`);
export const useDocumentList = (q: DocumentListQuery) => useLoad(() => documentsService.list(q), k(q));
export const useDocumentDetail = (id: number | null) => useById(documentsService.detail, id);
export const useAccessLog = (id: number | null, q: PageQuery = {}) =>
  useLoad(() => (id ? documentsService.accessLog(id, q) : Promise.resolve(null)), `${id}-${k(q)}`);
export const useStorage = (on = true) =>
  useLoad(() => (on ? documentsService.storage() : Promise.resolve(null)), `storage-${on}`);
export const useExpiring = (q: { days?: number; page?: number; limit?: number }, on = true) =>
  useLoad(() => (on ? documentsService.expiring(q) : Promise.resolve(null)), `${on}-${k(q)}`);
/** Polls every `ms` while QUEUED or RUNNING. */
export const usePack = (id: number | null, ms = 3000) => useJob(packsService.get, id, ms);
export const useSocietyDocuments = (q: ResidentDocumentQuery) =>
  useLoad(() => meDocumentsService.list(q), k(q));
export const useComplianceTemplates = (on = true) =>
  useLoad(() => (on ? complianceService.templates() : Promise.resolve(null)), `templates-${on}`);
export const useComplianceItems = (q: ComplianceItemQuery) => useLoad(() => complianceService.items(q), k(q));
export const useComplianceItem = (id: number | null) => useById(complianceService.item, id);
export const useOccurrences = (q: OccurrenceQuery) => useLoad(() => complianceService.occurrences(q), k(q));
export const useOccurrence = (id: number | null) => useById(complianceService.occurrence, id);
export const useComplianceSummary = (on = true) =>
  useLoad(() => (on ? complianceService.summary() : Promise.resolve(null)), `summary-${on}`);
// FE-b: certificates
export const useCertificateTypes = (on = true) =>
  useLoad(() => (on ? certificateTypesService.list() : Promise.resolve(null)), `cert-types-${on}`);
export const useCertificateRequests = (q: CertificateRequestQuery) =>
  useLoad(() => certificateRequestsService.list(q), k(q));
export const useCertificateRequest = (id: number | null) => useById(certificateRequestsService.detail, id);
export const useMyCertificateTypes = () => useLoad(() => meCertificatesService.types(), 'my-cert-types');
export const useMyCertificates = (q: MyCertificateQuery = {}) =>
  useLoad(() => meCertificatesService.list(q), k(q));
export const useMyCertificate = (id: number | null) => useById(meCertificatesService.detail, id);
// FE-c: registers
export const useMemberRegister = (q: MemberListQuery) => useLoad(() => memberRegisterService.list(q), k(q));
export const useMemberEntry = (id: number | null) => useById(memberRegisterService.detail, id);
export const useNominations = (entryId: number | null) => useById(nominationsService.list, entryId);
/** Polls every `ms` while QUEUED or RUNNING. */
export const useRegisterExport = (id: number | null, ms = 3000) => useJob(registerExportsService.get, id, ms);
export const useShareCertificates = (q: ShareListQuery) =>
  useLoad(() => shareCertificatesService.list(q), k(q));
export const useShareCertificate = (id: number | null) => useById(shareCertificatesService.detail, id);
export const useMyMembership = () => useLoad(() => meMembershipService.get(), 'my-membership');
// FE-d: rule book, violations, settings
export const useRules = (q: RuleListQuery) => useLoad(() => rulesService.list(q), k(q));
export const useRule = (id: number | null) => useById(rulesService.detail, id);
export const useAckSummary = (id: number | null) => useById(rulesService.ackSummary, id);
export const useViolations = (q: ViolationListQuery) => useLoad(() => violationsService.list(q), k(q));
export const useViolation = (id: number | null) => useById(violationsService.detail, id);
export const useMyRuleBook = () => useLoad(() => meRuleBookService.get(), 'my-rule-book');
export const useMyViolations = (q: PageQuery = {}) => useLoad(() => meViolationsService.list(q), k(q));
export const useMyViolation = (id: number | null) => useById(meViolationsService.detail, id);
/** Settings rows of the given namespaces; an empty list loads nothing. */
export const useDocumentsSettings = (namespaces: DocumentsSettingNamespace[]) =>
  useLoad(
    () => (namespaces.length ? documentsSettingsService.get(namespaces) : Promise.resolve(null)),
    `doc-settings-${namespaces.join(',')}`,
  );
