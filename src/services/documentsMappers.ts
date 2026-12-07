/**
 * Module 23 mappers: raw API shapes of the BE RESPONSE CONTRACT (`src/modules/documents/README.md` section 3) → the
 * typed shapes of `@/types/documents`. They tolerate the usual variants (0/1 switches, JSON columns as text, a nested
 * person or a flat `…UserId` + `…Name`, `items` or a bare array, decimals as numbers) so a screen never reads a raw
 * field. Fix a field name here, never in a screen.
 */
import type {
  AccessLogRow,
  AckSummary,
  BulkCertificateResult,
  CeaseResult,
  CertRef,
  CertificateRequestDetail,
  CertificateRequestItem,
  CertificateTypeView,
  CertificatesConfig,
  CertificateTypeConfig,
  ComplianceItemDetail,
  ComplianceItemView,
  ComplianceSummary,
  ComplianceTemplateView,
  CurrentVersionBrief,
  DocumentDetail,
  DocumentListItem,
  DocumentVersionView,
  DownloadUrl,
  EscalationStep,
  EvidenceFile,
  ExpiringDocument,
  FolderNode,
  ImportResult,
  MemberEntryDetail,
  MemberEntryView,
  MyMembershipUnit,
  MyMembershipView,
  MyRuleBook,
  NominationSetView,
  NomineeView,
  OccurrenceView,
  PackView,
  Person,
  RegisterExportView,
  ResidentCertificateType,
  ResidentDocumentItem,
  ResidentViolationView,
  RuleSummary,
  RuleView,
  ShareCertificateDetail,
  ShareCertificateView,
  ShareHolderView,
  StorageView,
  VerifyResult,
  ViolationView,
} from '@/types/documents';
import { CERTIFICATE_TYPES } from '@/types/documents';
import { arr, bool, num, numOrNull, obj, str, strOrNull } from './visitorsMappers';

type Obj = Record<string, unknown>;
const as = <T extends string>(v: unknown, d: T): T => str(v, d) as T;
const asOrNull = <T extends string>(v: unknown): T | null => strOrNull(v) as T | null;
const has = (v: unknown) => v != null && typeof v === 'object' && !Array.isArray(v);

/** A JSON column may arrive parsed or as its text. */
export function json(v: unknown): unknown {
  if (typeof v !== 'string') return v;
  try {
    return JSON.parse(v);
  } catch {
    return null;
  }
}
/** `{ items: [...] }`, `{ rows: [...] }`, `{ data: [...] }` or a bare array. */
export const listOf = (v: unknown): unknown[] =>
  Array.isArray(v) ? v : arr(obj(v).items ?? obj(v).rows ?? obj(v).data);
/** `["a","b"]`, `'["a"]'` or `"a,b"` → strings (trimmed, no blanks). */
export const strList = (v: unknown): string[] => {
  const j = json(v);
  const list = Array.isArray(j) ? j : typeof v === 'string' && v ? v.split(',') : [];
  return list.map(x => String(x).trim()).filter(Boolean);
};
/** `[1,2]`, `"1,2"` or `"[1,2]"` → numbers. */
export const numList = (v: unknown): number[] => {
  const j = json(v);
  const list = Array.isArray(j) ? j : typeof v === 'string' && v ? v.split(',') : [];
  return list.map(x => Number(x)).filter(n => Number.isFinite(n));
};
/** A 2-decimal percentage string (`"60.00"`) from a string or a number; null stays null. */
export const pct = (v: unknown): string | null => {
  if (v == null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n.toFixed(2) : String(v);
};
/** `YYYY-MM-DD` from a date or an ISO instant (DATEONLY columns sometimes arrive as instants). */
export const dateOnly = (v: unknown): string | null => {
  const s = strOrNull(v);
  return s ? s.slice(0, 10) : null;
};

/** `{ id, name }` from a nested object, or a flat id plus a name column. */
export function person(v: unknown, flatId?: unknown, flatName?: unknown): Person | null {
  if (has(v)) {
    const o = obj(v);
    return { id: num(o.id ?? o.userId), name: str(o.name ?? o.fullName ?? o.displayName) };
  }
  if (flatId == null || flatId === '') return null;
  return { id: num(flatId), name: str(flatName) };
}
const ref = (v: unknown): { id: number; name: string } | null =>
  has(v) ? { id: num(obj(v).id), name: str(obj(v).name) } : null;
const idStatus = (v: unknown): { id: number; status: string } | null =>
  has(v) ? { id: num(obj(v).id), status: str(obj(v).status) } : null;

export function mapDownloadUrl(raw: unknown): DownloadUrl {
  const r = obj(raw);
  return {
    url: str(r.url ?? r.downloadUrl),
    expiresAt: strOrNull(r.expiresAt),
    fileName: strOrNull(r.fileName),
    versionNo: numOrNull(r.versionNo),
  };
}

// ---------------------------------------------------------------- 3.1 library

export function mapFolder(raw: unknown, depth = 0): FolderNode {
  const r = obj(raw);
  const roleKeys = r.roleKeys == null ? null : strList(r.roleKeys);
  return {
    id: num(r.id),
    parentId: numOrNull(r.parentId),
    name: str(r.name),
    description: strOrNull(r.description),
    systemKey: asOrNull(r.systemKey),
    accessMode: as(r.accessMode, 'COMMITTEE_ONLY'),
    roleKeys,
    depth: num(r.depth, depth),
    sortOrder: num(r.sortOrder),
    legalHold: bool(r.legalHold),
    legalHoldReason: strOrNull(r.legalHoldReason),
    legalHoldAt: strOrNull(r.legalHoldAt),
    documentCount: num(r.documentCount),
    canManage: bool(r.canManage),
    version: num(r.version, 1),
    children: arr(r.children).map(c => mapFolder(c, num(r.depth, depth) + 1)),
  };
}
export const mapFolderTree = (raw: unknown): FolderNode[] => listOf(raw).map(f => mapFolder(f));
/** Every node of a tree, depth first (pickers, breadcrumbs). */
export function flattenFolders(roots: FolderNode[]): FolderNode[] {
  return roots.flatMap(f => [f, ...flattenFolders(f.children)]);
}
/** Root → folder path of `id` (breadcrumb), or `[]` when it is not in the tree. */
export function folderPath(roots: FolderNode[], id: number): FolderNode[] {
  for (const f of roots) {
    if (f.id === id) return [f];
    const sub = folderPath(f.children, id);
    if (sub.length) return [f, ...sub];
  }
  return [];
}

function mapCurrentVersion(v: unknown): CurrentVersionBrief | null {
  if (!has(v)) return null;
  const r = obj(v);
  return {
    versionNo: num(r.versionNo, 1),
    fileName: str(r.fileName),
    mimeType: str(r.mimeType),
    sizeBytes: num(r.sizeBytes),
    createdAt: str(r.createdAt),
  };
}
export function mapDocument(raw: unknown): DocumentListItem {
  const r = obj(raw);
  return {
    id: num(r.id),
    folderId: num(r.folderId),
    folderName: str(r.folderName ?? obj(r.folder).name),
    title: str(r.title),
    category: as(r.category, 'OTHER'),
    tags: strList(r.tags),
    documentNo: strOrNull(r.documentNo),
    financialYear: strOrNull(r.financialYear),
    validFrom: dateOnly(r.validFrom),
    validUntil: dateOnly(r.validUntil),
    status: as(r.status, 'ACTIVE'),
    versionCount: num(r.versionCount, 1),
    currentVersion: mapCurrentVersion(r.currentVersion),
    legalHold: bool(r.legalHold),
    retentionClass: as(r.retentionClass, 'NONE'),
    sourceManaged: bool(r.sourceManaged) || has(r.source),
    createdAt: str(r.createdAt),
    updatedAt: str(r.updatedAt ?? r.createdAt),
    version: num(r.version, 1),
  };
}
export function mapVersion(raw: unknown): DocumentVersionView {
  const r = obj(raw);
  return {
    versionNo: num(r.versionNo, 1),
    fileId: num(r.fileId),
    fileName: str(r.fileName),
    mimeType: str(r.mimeType),
    sizeBytes: num(r.sizeBytes),
    sha256: strOrNull(r.sha256),
    changeNote: strOrNull(r.changeNote),
    restoredFromVersionNo: numOrNull(r.restoredFromVersionNo),
    isCurrent: bool(r.isCurrent),
    purged: bool(r.purged),
    createdAt: str(r.createdAt),
    createdBy: person(r.createdBy, r.createdByUserId, r.createdByName),
  };
}
/** Versions newest first. */
export const mapVersions = (raw: unknown): DocumentVersionView[] =>
  listOf(raw)
    .map(mapVersion)
    .sort((a, b) => b.versionNo - a.versionNo);
export function mapDocumentDetail(raw: unknown): DocumentDetail {
  const r = obj(raw);
  const src = has(r.source) ? obj(r.source) : null;
  return {
    ...mapDocument(raw),
    description: strOrNull(r.description),
    archivedAt: strOrNull(r.archivedAt),
    archiveReason: strOrNull(r.archiveReason),
    purgedAt: strOrNull(r.purgedAt),
    retainUntil: dateOnly(r.retainUntil),
    legalHoldReason: strOrNull(r.legalHoldReason),
    legalHoldAt: strOrNull(r.legalHoldAt),
    legalHoldBy: person(r.legalHoldBy, r.legalHoldByUserId, r.legalHoldByName),
    heldByFolder: ref(r.heldByFolder),
    source: src ? { module: str(src.module), type: str(src.type), id: num(src.id) } : null,
    createdBy: person(r.createdBy, r.createdByUserId, r.createdByName),
    versions: mapVersions(r.versions),
  };
}
export function mapAccessLog(raw: unknown): AccessLogRow {
  const r = obj(raw);
  return {
    at: str(r.at ?? r.createdAt),
    userId: numOrNull(r.userId),
    userName: strOrNull(r.userName),
    viewerClass: as(r.viewerClass, 'STAFF'),
    versionNo: num(r.versionNo, 1),
  };
}
export function mapStorage(raw: unknown): StorageView {
  const r = obj(raw);
  const usedBytes = num(r.usedBytes);
  const limitBytes = numOrNull(r.limitBytes);
  const percent =
    r.percent != null ? num(r.percent) : limitBytes ? Math.round((usedBytes / limitBytes) * 1000) / 10 : null;
  return {
    usedBytes,
    limitBytes,
    percent,
    warnPercent: num(r.warnPercent, 80),
    byPurpose: arr(r.byPurpose).map(x => ({ purpose: str(obj(x).purpose), bytes: num(obj(x).bytes) })),
    byCategory: arr(r.byCategory).map(x => ({
      category: as(obj(x).category, 'OTHER'),
      bytes: num(obj(x).bytes),
    })),
  };
}
/** Whole days from `today` to `date` (both `YYYY-MM-DD`); negative when past. */
export const daysBetween = (today: string, date: string) =>
  Math.round((Date.parse(`${date}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000);
/** Today in the society time zone (IST); the server stays the judge. */
export const societyToday = (now = Date.now()) => new Date(now + 330 * 60_000).toISOString().slice(0, 10);
export function mapExpiring(raw: unknown, today = societyToday()): ExpiringDocument {
  const r = obj(raw);
  const d = mapDocument(raw);
  return {
    ...d,
    daysLeft: r.daysLeft != null ? num(r.daysLeft) : d.validUntil ? daysBetween(today, d.validUntil) : 0,
  };
}
export function mapPack(raw: unknown): PackView {
  const r = obj(raw);
  const fys = r.financialYears == null ? null : strList(r.financialYears);
  const status = as<PackView['status']>(r.status, 'QUEUED');
  return {
    id: num(r.id),
    kind: as(r.kind, 'HANDOVER'),
    status,
    financialYears: fys,
    documentCount: numOrNull(r.documentCount),
    fileId: numOrNull(r.fileId),
    url: status === 'READY' ? strOrNull(r.url) : null,
    expiresAt: strOrNull(r.expiresAt),
    errorCode: strOrNull(r.errorCode),
    createdAt: str(r.createdAt),
    completedAt: strOrNull(r.completedAt),
  };
}
export function mapResidentDocument(raw: unknown): ResidentDocumentItem {
  const r = obj(raw);
  return {
    id: num(r.id),
    title: str(r.title),
    category: as(r.category, 'OTHER'),
    financialYear: strOrNull(r.financialYear),
    folderId: num(r.folderId),
    folderName: str(r.folderName),
    versionNo: num(r.versionNo, 1),
    versionDate: dateOnly(r.versionDate) ?? dateOnly(r.updatedAt) ?? '',
    updatedAt: str(r.updatedAt),
  };
}
/** Resident documents grouped by folder (the API sends a flat list, newest first). */
export function groupByFolder(
  docs: ResidentDocumentItem[],
): { folderId: number; folderName: string; documents: ResidentDocumentItem[] }[] {
  const groups = new Map<
    number,
    { folderId: number; folderName: string; documents: ResidentDocumentItem[] }
  >();
  for (const d of docs) {
    const g = groups.get(d.folderId) ?? { folderId: d.folderId, folderName: d.folderName, documents: [] };
    g.documents.push(d);
    groups.set(d.folderId, g);
  }
  return [...groups.values()].sort((a, b) => a.folderName.localeCompare(b.folderName));
}

// ---------------------------------------------------------------- 3.2 certificates

export function mapCertificateType(raw: unknown): CertificateTypeView {
  const r = obj(raw);
  return {
    certificateType: as(r.certificateType ?? r.type, 'NO_DUES'),
    label: str(r.label),
    enabled: bool(r.enabled),
    feePaise: num(r.feePaise),
    duesPolicy: as(r.duesPolicy, 'IGNORE'),
    requesters: as(r.requesters, 'OWNER'),
    validityDays: numOrNull(r.validityDays),
    templateVersion: num(r.templateVersion, 1),
    needsRegisters: bool(r.needsRegisters),
  };
}
export function mapResidentCertificateType(raw: unknown): ResidentCertificateType {
  const r = obj(raw);
  return {
    certificateType: as(r.certificateType ?? r.type, 'NO_DUES'),
    label: str(r.label),
    feePaise: num(r.feePaise),
    validityDays: numOrNull(r.validityDays),
    blocksOnDues: bool(r.blocksOnDues),
    units: arr(r.units).map(u => {
      const o = obj(u);
      return {
        unitId: num(o.unitId),
        unitLabel: str(o.unitLabel),
        allowed: bool(o.allowed),
        reasonCode: strOrNull(o.reasonCode),
      };
    }),
  };
}
export function mapCertificateRequest(raw: unknown): CertificateRequestItem {
  const r = obj(raw);
  const details = json(r.details);
  return {
    id: num(r.id),
    unitId: num(r.unitId),
    unitLabel: str(r.unitLabel),
    certificateType: as(r.certificateType, 'NO_DUES'),
    typeLabel: str(r.typeLabel ?? r.label),
    status: as(r.status, 'PENDING_APPROVAL'),
    requesterResidentId: numOrNull(r.requesterResidentId),
    requesterName: str(r.requesterName),
    requesterRole: as(r.requesterRole, 'OWNER'),
    raisedBy: as(r.raisedBy, 'RESIDENT'),
    purposeText: strOrNull(r.purposeText),
    details: has(details) ? (details as Record<string, unknown>) : {},
    duesPolicy: as(r.duesPolicy, 'IGNORE'),
    duesBalancePaise: numOrNull(r.duesBalancePaise),
    feePaise: num(r.feePaise),
    feeInvoiceId: numOrNull(r.feeInvoiceId),
    feeInvoiceNo: strOrNull(r.feeInvoiceNo),
    feeInvoiceStatus: strOrNull(r.feeInvoiceStatus ?? obj(r.feeInvoice).status),
    feePaidAt: strOrNull(r.feePaidAt),
    certificateNo: strOrNull(r.certificateNo),
    issuedOn: dateOnly(r.issuedOn),
    validUntil: dateOnly(r.validUntil),
    pdfStatus: as(r.pdfStatus, 'NOT_APPLICABLE'),
    verifyCode: strOrNull(r.verifyCode),
    shareCertificateId: numOrNull(r.shareCertificateId),
    revokedAt: strOrNull(r.revokedAt),
    createdAt: str(r.createdAt),
    version: num(r.version, 1),
  };
}
export function mapCertificateRequestDetail(raw: unknown): CertificateRequestDetail {
  const r = obj(raw);
  return {
    ...mapCertificateRequest(raw),
    decisionNote: strOrNull(r.decisionNote),
    revokeReason: strOrNull(r.revokeReason),
    feeWaiveReason: strOrNull(r.feeWaiveReason),
    cancelledAt: strOrNull(r.cancelledAt),
    approval: idStatus(r.approval),
    timeline: arr(r.timeline).map(t => {
      const o = obj(t);
      return { at: str(o.at), status: str(o.status), note: strOrNull(o.note) };
    }),
    canCancel: bool(r.canCancel),
    canDownload: bool(r.canDownload),
  };
}
export function mapBulkResult(raw: unknown): BulkCertificateResult {
  const r = obj(raw);
  return {
    created: arr(r.created).map(c => ({ unitId: num(obj(c).unitId), id: num(obj(c).id) })),
    failed: arr(r.failed).map(f => ({
      unitId: num(obj(f).unitId),
      code: str(obj(f).code),
      message: str(obj(f).message),
    })),
  };
}
export function mapVerify(raw: unknown): VerifyResult {
  const r = obj(raw);
  const base = {
    societyName: str(r.societyName),
    certificateNo: str(r.certificateNo),
    unitLabel: str(r.unitLabel),
    holderNameMasked: str(r.holderNameMasked),
    issuedOn: dateOnly(r.issuedOn) ?? '',
    pdfSha256: strOrNull(r.pdfSha256),
  };
  if (r.kind === 'SHARE')
    return {
      kind: 'SHARE',
      ...base,
      shareCount: num(r.shareCount ?? r.sharesCount),
      status: as(r.status, 'VALID'),
    };
  return {
    kind: 'CERTIFICATE',
    ...base,
    certificateType: as(r.certificateType, 'NO_DUES'),
    typeLabel: str(r.typeLabel),
    validUntil: dateOnly(r.validUntil),
    status: as(r.status, 'VALID'),
    revokedOn: dateOnly(r.revokedOn),
  };
}
function mapTypeConfig(raw: unknown): CertificateTypeConfig {
  const r = obj(raw);
  return {
    enabled: r.enabled === undefined ? true : bool(r.enabled),
    feePaise: num(r.feePaise),
    duesPolicy: as(r.duesPolicy, 'IGNORE'),
    requesters: as(r.requesters, 'OWNER'),
    validityDays: numOrNull(r.validityDays),
  };
}
/** Setting `certificates.config` (JSON, maybe as text) → one row per type; a missing type takes `fallback`. */
export function mapCertificatesConfig(raw: unknown, fallback?: CertificatesConfig): CertificatesConfig {
  const r = obj(json(raw));
  return Object.fromEntries(
    CERTIFICATE_TYPES.map(t => [t, has(r[t]) ? mapTypeConfig(r[t]) : (fallback?.[t] ?? mapTypeConfig({}))]),
  ) as CertificatesConfig;
}

// ---------------------------------------------------------------- 3.3 registers and share certificates

const certRef = (v: unknown): CertRef =>
  has(v) ? { id: num(obj(v).id), certificateNo: strOrNull(obj(v).certificateNo) } : null;

export function mapMemberEntry(raw: unknown): MemberEntryView {
  const r = obj(raw);
  const sc = has(r.shareCertificate) ? obj(r.shareCertificate) : null;
  return {
    id: num(r.id),
    registerNo: num(r.registerNo),
    unitId: num(r.unitId),
    unitLabel: str(r.unitLabel),
    residentId: num(r.residentId),
    memberName: str(r.memberName),
    fatherOrSpouseName: strOrNull(r.fatherOrSpouseName),
    address: str(r.address),
    occupation: strOrNull(r.occupation),
    memberClass: as(r.memberClass, 'ORDINARY'),
    admissionDate: dateOnly(r.admissionDate) ?? '',
    entryDate: dateOnly(r.entryDate) ?? '',
    admissionResolutionNo: strOrNull(r.admissionResolutionNo),
    entranceFeePaise: num(r.entranceFeePaise),
    sharesHeld: num(r.sharesHeld),
    shareNoFrom: numOrNull(r.shareNoFrom),
    shareNoTo: numOrNull(r.shareNoTo),
    amountPaidPaise: num(r.amountPaidPaise),
    shareCertificate: sc
      ? { id: num(sc.id), certificateNo: strOrNull(sc.certificateNo), status: as(sc.status, 'ISSUED') }
      : null,
    status: as(r.status, 'ACTIVE'),
    ceasedOn: dateOnly(r.ceasedOn),
    cessationReason: asOrNull(r.cessationReason),
    sourceType: as(r.sourceType, 'MANUAL'),
    ownershipTransferId: numOrNull(r.ownershipTransferId),
    notes: strOrNull(r.notes),
    nomineeNames: strList(r.nomineeNames),
    createdAt: str(r.createdAt),
    version: num(r.version, 1),
  };
}
export function mapNominee(raw: unknown): NomineeView {
  const r = obj(raw);
  return {
    id: num(r.id),
    seqNo: num(r.seqNo, 1),
    nomineeName: str(r.nomineeName),
    relationship: as(r.relationship, 'OTHER'),
    nomineeDateOfBirth: dateOnly(r.nomineeDateOfBirth),
    nomineeAddress: str(r.nomineeAddress),
    nomineeMobile: strOrNull(r.nomineeMobile),
    sharePercent: pct(r.sharePercent) ?? '0.00',
    guardianName: strOrNull(r.guardianName),
  };
}
export function mapNominationSet(raw: unknown): NominationSetView {
  const r = obj(raw);
  return {
    setNo: num(r.setNo, 1),
    status: as(r.status, 'ACTIVE'),
    nominationDate: dateOnly(r.nominationDate) ?? '',
    witnessName: strOrNull(r.witnessName),
    formFileId: numOrNull(r.formFileId),
    revokedOn: dateOnly(r.revokedOn),
    revokeReason: strOrNull(r.revokeReason),
    effectedOn: dateOnly(r.effectedOn),
    nominees: arr(r.nominees)
      .map(mapNominee)
      .sort((a, b) => a.seqNo - b.seqNo),
  };
}
/** Nomination sets newest first. */
export const mapNominationSets = (raw: unknown): NominationSetView[] =>
  listOf(raw)
    .map(mapNominationSet)
    .sort((a, b) => b.setNo - a.setNo);
export function mapMemberEntryDetail(raw: unknown): MemberEntryDetail {
  return { ...mapMemberEntry(raw), nominationSets: mapNominationSets(obj(raw).nominationSets) };
}
export function mapCeaseResult(raw: unknown): CeaseResult {
  const r = obj(raw);
  return { ceased: mapMemberEntry(r.ceased), promoted: has(r.promoted) ? mapMemberEntry(r.promoted) : null };
}
export function mapImportResult(raw: unknown): ImportResult {
  const r = obj(raw);
  if ('imported' in r || 'entryIds' in r)
    return { dryRun: false, imported: num(r.imported), entryIds: numList(r.entryIds) };
  return {
    dryRun: true,
    valid: num(r.valid),
    invalid: num(r.invalid),
    errors: arr(r.errors).map(e => {
      const o = obj(e);
      return { row: num(o.row), field: str(o.field), code: str(o.code), message: str(o.message) };
    }),
  };
}
export function mapRegisterExport(raw: unknown): RegisterExportView {
  const r = obj(raw);
  const status = as<RegisterExportView['status']>(r.status, 'QUEUED');
  return {
    id: num(r.id),
    register: as(r.register, 'MEMBERS'),
    format: as(r.format, 'CSV'),
    asOn: dateOnly(r.asOn),
    status,
    url: status === 'READY' ? strOrNull(r.url) : null,
    expiresAt: strOrNull(r.expiresAt),
    errorCode: strOrNull(r.errorCode),
    createdAt: str(r.createdAt),
    completedAt: strOrNull(r.completedAt),
  };
}
function mapHolder(raw: unknown): ShareHolderView {
  const r = obj(raw);
  return {
    registerEntryId: num(r.registerEntryId),
    residentId: num(r.residentId),
    name: str(r.name),
    memberClass: as(r.memberClass, 'ORDINARY'),
  };
}
export function mapShareCertificate(raw: unknown): ShareCertificateView {
  const r = obj(raw);
  const holders = listOf(json(r.holders ?? r.holdersJson)).map(mapHolder);
  const sharesCount = num(r.sharesCount);
  const faceValuePaise = num(r.faceValuePaise);
  return {
    id: num(r.id),
    unitId: num(r.unitId),
    unitLabel: str(r.unitLabel),
    certificateType: as(r.certificateType, 'ORIGINAL'),
    certificateNo: strOrNull(r.certificateNo),
    status: as(r.status, 'DRAFT'),
    holders,
    holderNames: str(r.holderNames) || holders.map(h => h.name).join(', '),
    sharesCount,
    shareNoFrom: num(r.shareNoFrom),
    shareNoTo: num(r.shareNoTo),
    faceValuePaise,
    totalValuePaise: r.totalValuePaise != null ? num(r.totalValuePaise) : sharesCount * faceValuePaise,
    paidUpPaise: num(r.paidUpPaise),
    issueDate: dateOnly(r.issueDate),
    pendingAction: asOrNull(r.pendingAction),
    pdfStatus: as(r.pdfStatus, 'NOT_APPLICABLE'),
    createdAt: str(r.createdAt),
    version: num(r.version, 1),
  };
}
export function mapShareCertificateDetail(raw: unknown): ShareCertificateDetail {
  const r = obj(raw);
  return {
    ...mapShareCertificate(raw),
    duplicateOf: certRef(r.duplicateOf),
    previousCertificate: certRef(r.previousCertificate),
    supersededBy: certRef(r.supersededBy),
    duplicateReason: asOrNull(r.duplicateReason),
    indemnityFileId: numOrNull(r.indemnityFileId),
    supersededOn: dateOnly(r.supersededOn),
    transferredOn: dateOnly(r.transferredOn),
    endorsementText: strOrNull(r.endorsementText),
    cancelledOn: dateOnly(r.cancelledOn),
    cancelReason: strOrNull(r.cancelReason),
    approvalRequestId: numOrNull(r.approvalRequestId),
    decisionNote: strOrNull(r.decisionNote),
    verifyCode: strOrNull(r.verifyCode),
    ownershipTransferId: numOrNull(r.ownershipTransferId),
  };
}
function mapMembershipUnit(raw: unknown): MyMembershipUnit {
  const r = obj(raw);
  const e = has(r.entry) ? obj(r.entry) : null;
  const s = has(r.shareCertificate) ? obj(r.shareCertificate) : null;
  return {
    unitId: num(r.unitId),
    unitLabel: str(r.unitLabel),
    entry: e
      ? {
          id: num(e.id),
          registerNo: num(e.registerNo),
          memberName: str(e.memberName),
          memberClass: as(e.memberClass, 'ORDINARY'),
          admissionDate: dateOnly(e.admissionDate) ?? '',
          sharesHeld: num(e.sharesHeld),
          shareNoFrom: numOrNull(e.shareNoFrom),
          shareNoTo: numOrNull(e.shareNoTo),
          status: as(e.status, 'ACTIVE'),
        }
      : null,
    shareCertificate: s
      ? {
          id: num(s.id),
          certificateNo: strOrNull(s.certificateNo),
          certificateType: as(s.certificateType, 'ORIGINAL'),
          holderNames: str(s.holderNames),
          sharesCount: num(s.sharesCount),
          shareNoFrom: num(s.shareNoFrom),
          shareNoTo: num(s.shareNoTo),
          issueDate: dateOnly(s.issueDate),
          pdfReady: bool(s.pdfReady),
        }
      : null,
    nominationsCount: num(r.nominationsCount),
    activeNominationSetNo: numOrNull(r.activeNominationSetNo),
  };
}
export function mapMyMembership(raw: unknown): MyMembershipView {
  const r = obj(raw);
  return { units: (Array.isArray(raw) ? raw : arr(r.units)).map(mapMembershipUnit) };
}

// ---------------------------------------------------------------- 3.4 rule book and violations

export function mapEscalation(v: unknown): EscalationStep[] {
  return arr(json(v))
    .map(x => ({ offenceNo: num(obj(x).offenceNo), multiplierPercent: num(obj(x).multiplierPercent, 100) }))
    .sort((a, b) => a.offenceNo - b.offenceNo);
}
export function mapRuleSummary(raw: unknown): RuleSummary {
  const r = obj(raw);
  const p = has(r.published) ? obj(r.published) : null;
  const d = has(r.draft) ? obj(r.draft) : null;
  return {
    ruleKey: str(r.ruleKey),
    title: str(r.title),
    category: as(r.category, 'GENERAL'),
    isSystem: bool(r.isSystem),
    latestVersionNo: num(r.latestVersionNo, 1),
    latestStatus: as(r.latestStatus, 'DRAFT'),
    published: p
      ? {
          id: num(p.id),
          versionNo: num(p.versionNo, 1),
          effectiveFrom: dateOnly(p.effectiveFrom) ?? '',
          version: num(p.version, 1),
        }
      : null,
    draft: d ? { id: num(d.id), versionNo: num(d.versionNo, 1), version: num(d.version, 1) } : null,
    openViolations: num(r.openViolations),
  };
}
export function mapRule(raw: unknown): RuleView {
  const r = obj(raw);
  return {
    id: num(r.id),
    ruleKey: str(r.ruleKey),
    versionNo: num(r.versionNo, 1),
    title: str(r.title),
    category: as(r.category, 'GENERAL'),
    body: str(r.body),
    status: as(r.status, 'DRAFT'),
    effectiveFrom: dateOnly(r.effectiveFrom),
    publishedAt: strOrNull(r.publishedAt),
    publishedBy: person(r.publishedBy, r.publishedByUserId, r.publishedByName),
    retiredAt: strOrNull(r.retiredAt),
    retireReason: strOrNull(r.retireReason),
    isFineable: bool(r.isFineable),
    defaultFinePaise: num(r.defaultFinePaise),
    maxFinePaise: num(r.maxFinePaise),
    firstOffenceWarning: bool(r.firstOffenceWarning),
    escalation: mapEscalation(r.escalation ?? r.escalationJson),
    requiresAck: bool(r.requiresAck),
    ackNoticeId: numOrNull(r.ackNoticeId),
    bylawRef: strOrNull(r.bylawRef),
    resolutionRef: strOrNull(r.resolutionRef),
    isSystem: bool(r.isSystem),
    createdBy: person(r.createdBy, r.createdByUserId, r.createdByName),
    createdAt: str(r.createdAt),
    updatedAt: str(r.updatedAt ?? r.createdAt),
    version: num(r.version, 1),
    history: arr(r.history)
      .map(h => {
        const o = obj(h);
        return {
          id: num(o.id),
          versionNo: num(o.versionNo, 1),
          status: as<RuleView['status']>(o.status, 'DRAFT'),
          effectiveFrom: dateOnly(o.effectiveFrom),
          publishedAt: strOrNull(o.publishedAt),
          retiredAt: strOrNull(o.retiredAt),
        };
      })
      .sort((a, b) => b.versionNo - a.versionNo),
  };
}
export function mapAckSummary(raw: unknown): AckSummary {
  const r = obj(raw);
  const audience = num(r.audience);
  const acknowledged = num(r.acknowledged);
  return {
    noticeId: numOrNull(r.noticeId),
    audience,
    acknowledged,
    percent: pct(r.percent) ?? (audience ? ((acknowledged / audience) * 100).toFixed(2) : '0.00'),
  };
}
export function mapMyRuleBook(raw: unknown): MyRuleBook {
  const r = obj(raw);
  const b = has(r.bylaws) ? obj(r.bylaws) : null;
  return {
    rules: arr(r.rules).map(x => {
      const o = obj(x);
      return {
        id: num(o.id),
        ruleKey: str(o.ruleKey),
        versionNo: num(o.versionNo, 1),
        title: str(o.title),
        category: as(o.category, 'GENERAL'),
        body: str(o.body),
        effectiveFrom: dateOnly(o.effectiveFrom),
        isFineable: bool(o.isFineable),
        defaultFinePaise: num(o.defaultFinePaise),
        requiresAck: bool(o.requiresAck),
        noticeId: numOrNull(o.noticeId),
        acknowledgedAt: strOrNull(o.acknowledgedAt),
      };
    }),
    bylaws: b
      ? {
          folderId: num(b.folderId),
          documents: arr(b.documents).map(d => ({
            id: num(obj(d).id),
            title: str(obj(d).title),
            versionDate: dateOnly(obj(d).versionDate) ?? '',
          })),
        }
      : null,
  };
}
function mapEvidence(v: unknown): EvidenceFile[] {
  return arr(json(v)).map(x => {
    const o = obj(x);
    return {
      fileId: num(o.fileId ?? o.id),
      name: str(o.name ?? o.fileName),
      contentType: str(o.contentType ?? o.mimeType),
    };
  });
}
/** Fields both the admin and the resident view carry. */
function violationCore(r: Obj) {
  const rule = obj(r.rule);
  return {
    id: num(r.id),
    unitId: num(r.unitId),
    unitLabel: str(r.unitLabel),
    offenderResidentId: numOrNull(r.offenderResidentId),
    offenderName: strOrNull(r.offenderName),
    rule: {
      id: num(rule.id ?? r.ruleId),
      ruleKey: str(rule.ruleKey ?? r.ruleKey),
      versionNo: num(rule.versionNo, 1),
      title: str(rule.title ?? r.ruleTitle),
      isFineable: bool(rule.isFineable),
      maxFinePaise: num(rule.maxFinePaise),
    },
    source: as<ViolationView['source']>(r.source, 'ADMIN'),
    status: as<ViolationView['status']>(r.status, 'REPORTED'),
    occurredOn: dateOnly(r.occurredOn) ?? '',
    description: str(r.description),
    location: strOrNull(r.location),
    reportedAt: str(r.reportedAt ?? r.createdAt),
    evidence: mapEvidence(r.evidence),
    noticeIssuedAt: strOrNull(r.noticeIssuedAt),
    noticeMessage: strOrNull(r.noticeMessage),
    responseDueOn: dateOnly(r.responseDueOn),
    responseText: strOrNull(r.responseText),
    respondedAt: strOrNull(r.respondedAt),
    hearingAt: strOrNull(r.hearingAt),
    hearingVenue: strOrNull(r.hearingVenue),
    offenceNo: numOrNull(r.offenceNo),
    isRepeatOffender: bool(r.isRepeatOffender),
    decision: asOrNull<NonNullable<ViolationView['decision']>>(r.decision),
    decidedOn: dateOnly(r.decidedOn),
    decisionNote: strOrNull(r.decisionNote),
    baseFinePaise: numOrNull(r.baseFinePaise),
    multiplierPercent: numOrNull(r.multiplierPercent),
    finePaise: numOrNull(r.finePaise),
    waivedPaise: num(r.waivedPaise),
    waivedPercent: pct(r.waivedPercent),
    invoiceId: numOrNull(r.invoiceId),
    invoiceNo: strOrNull(r.invoiceNo),
    fineDueOn: dateOnly(r.fineDueOn),
    appealUntil: dateOnly(r.appealUntil),
    appealFiledAt: strOrNull(r.appealFiledAt),
    appealText: strOrNull(r.appealText),
    appealOutcome: asOrNull<NonNullable<ViolationView['appealOutcome']>>(r.appealOutcome),
    appealDecidedAt: strOrNull(r.appealDecidedAt),
    closedAt: strOrNull(r.closedAt),
    createdAt: str(r.createdAt),
    version: num(r.version, 1),
  };
}
export function mapViolation(raw: unknown): ViolationView {
  const r = obj(raw);
  return {
    ...violationCore(r),
    refType: strOrNull(r.refType),
    refId: numOrNull(r.refId),
    reportedBy: person(r.reportedBy, r.reportedByUserId, r.reportedByName),
    suggestedFinePaise: numOrNull(r.suggestedFinePaise),
    ...(typeof r.suggestedOffenceNo === 'number' ? { suggestedOffenceNo: r.suggestedOffenceNo } : {}),
    decidedBy: person(r.decidedBy, r.decidedByUserId, r.decidedByName),
    approval: idStatus(r.approval),
  };
}
/** BR-23-60: whatever the API sends, the resident view never carries the reporter or the decider. */
export function mapResidentViolation(raw: unknown): ResidentViolationView {
  const r = obj(raw);
  return { ...violationCore(r), canRespond: bool(r.canRespond), canAppeal: bool(r.canAppeal) };
}

// ---------------------------------------------------------------- 3.5 compliance

export function mapComplianceTemplate(raw: unknown): ComplianceTemplateView {
  const r = obj(raw);
  return {
    templateKey: str(r.templateKey ?? r.key),
    title: str(r.title),
    itemType: as(r.itemType, 'OTHER'),
    category: as(r.category, 'OPERATIONS'),
    recurrence: as(r.recurrence, 'YEARLY'),
    relativeMonths: numOrNull(r.relativeMonths),
    relativeDays: numOrNull(r.relativeDays),
    leadDays: num(r.leadDays, 30),
    reminderDays: numList(r.reminderDays),
    evidenceRequired: r.evidenceRequired === undefined ? true : bool(r.evidenceRequired),
    needsAnchor: bool(r.needsAnchor),
    guidance: str(r.guidance),
    verifyLocally: r.verifyLocally === undefined ? true : bool(r.verifyLocally),
    disclaimer: str(r.disclaimer),
  };
}
export function mapOccurrence(raw: unknown, today = societyToday()): OccurrenceView {
  const r = obj(raw);
  const dueDate = dateOnly(r.dueDate) ?? '';
  return {
    id: num(r.id),
    itemId: num(r.itemId ?? r.complianceItemId),
    itemTitle: str(r.itemTitle ?? r.title),
    itemType: as(r.itemType, 'OTHER'),
    category: as(r.category, 'OPERATIONS'),
    dueDate,
    periodLabel: str(r.periodLabel),
    status: as(r.status, 'UPCOMING'),
    daysLeft: r.daysLeft != null ? num(r.daysLeft) : dueDate ? daysBetween(today, dueDate) : 0,
    completedOn: dateOnly(r.completedOn),
    completedBy: person(r.completedBy, r.completedByUserId, r.completedByName),
    completionNote: strOrNull(r.completionNote),
    certificateNo: strOrNull(r.certificateNo),
    validUntil: dateOnly(r.validUntil),
    evidenceDocumentId: numOrNull(r.evidenceDocumentId),
    notApplicableReason: strOrNull(r.notApplicableReason),
    closedBySource: bool(r.closedBySource),
    escalationLevel: num(r.escalationLevel),
    owner: person(r.owner, r.ownerUserId, r.ownerName),
    evidenceRequired: r.evidenceRequired === undefined ? true : bool(r.evidenceRequired),
    canComplete: bool(r.canComplete),
    createdAt: str(r.createdAt),
    version: num(r.version, 1),
  };
}
export function mapComplianceItem(raw: unknown): ComplianceItemView {
  const r = obj(raw);
  const src = has(r.source) ? obj(r.source) : null;
  const next = has(r.nextOccurrence) ? obj(r.nextOccurrence) : null;
  return {
    id: num(r.id),
    templateKey: strOrNull(r.templateKey),
    title: str(r.title),
    category: as(r.category, 'OPERATIONS'),
    itemType: as(r.itemType, 'OTHER'),
    recurrence: as(r.recurrence, 'YEARLY'),
    anchorDate: dateOnly(r.anchorDate),
    relativeMonths: numOrNull(r.relativeMonths),
    relativeDays: numOrNull(r.relativeDays),
    leadDays: num(r.leadDays, 30),
    reminderDays: numList(r.reminderDays),
    evidenceRequired: bool(r.evidenceRequired),
    owner: person(r.owner, r.ownerUserId, r.ownerName),
    backup: person(r.backup, r.backupUserId, r.backupName),
    guidance: strOrNull(r.guidance),
    verifyLocally: bool(r.verifyLocally),
    source: src
      ? { module: str(src.module), type: str(src.type), id: num(src.id), reference: strOrNull(src.reference) }
      : null,
    status: as(r.status, 'ACTIVE'),
    closedAt: strOrNull(r.closedAt),
    nextOccurrence: next
      ? {
          id: num(next.id),
          dueDate: dateOnly(next.dueDate) ?? '',
          status: as(next.status, 'UPCOMING'),
          periodLabel: str(next.periodLabel),
        }
      : null,
    openCount: num(r.openCount),
    // BE 23.5 C3; older answers: custom (no template, no source) and not CLOSED.
    canClose: r.canClose === undefined ? !r.templateKey && !src && r.status !== 'CLOSED' : bool(r.canClose),
    createdAt: str(r.createdAt),
    version: num(r.version, 1),
  };
}
export function mapComplianceItemDetail(raw: unknown): ComplianceItemDetail {
  return {
    ...mapComplianceItem(raw),
    occurrences: arr(obj(raw).occurrences)
      .map(o => mapOccurrence(o))
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate)),
  };
}
export function mapComplianceSummary(raw: unknown): ComplianceSummary {
  const r = obj(raw);
  const b = has(r.scoreBreakdown) ? obj(r.scoreBreakdown) : null;
  return {
    upcoming: num(r.upcoming),
    due: num(r.due),
    overdue: num(r.overdue),
    completedLast365: num(r.completedLast365),
    score: numOrNull(r.score),
    scoreBreakdown: b ? { eligible: num(b.eligible), onTime: num(b.onTime), late: num(b.late) } : null,
    nextDue: arr(r.nextDue).map(o => mapOccurrence(o)),
  };
}
