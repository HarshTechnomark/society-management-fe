/**
 * Compliance item form rules (spec 8.10, BR-23-61 / BR-23-62): the client repeats the server checks so a mistake shows
 * next to its field. The server decides (and answers `422 OWNER_NOT_ELIGIBLE` for owners).
 */
import { ApiError } from '@/lib/apiClient';
import type {
  ComplianceCategory,
  ComplianceItemInput,
  ComplianceItemPatch,
  ComplianceItemType,
  ComplianceItemView,
  ComplianceTemplateView,
  Person,
  Recurrence,
} from '@/types/documents';
import { documentsError, fieldErrorsOf } from '../format';

export interface ItemForm {
  templateKey: string | null;
  title: string;
  category: ComplianceCategory | '';
  itemType: ComplianceItemType | '';
  recurrence: Recurrence | '';
  anchorDate: string;
  relativeMonths: string;
  relativeDays: string;
  leadDays: string;
  /** Comma-separated as typed ("30, 7, 1"). */
  reminderDays: string;
  evidenceRequired: boolean;
  owner: Person | null;
  backup: Person | null;
  guidance: string;
}

export const emptyItemForm = (): ItemForm => ({
  templateKey: null,
  title: '',
  category: '',
  itemType: '',
  recurrence: '',
  anchorDate: '',
  relativeMonths: '',
  relativeDays: '',
  leadDays: '30',
  reminderDays: '30, 7, 1',
  evidenceRequired: true,
  owner: null,
  backup: null,
  guidance: '',
});

/** The defaults a seeded template fills in (7.13); the dates stay suggestions the member may change. */
export const formOfTemplate = (t: ComplianceTemplateView, keep: ItemForm): ItemForm => ({
  ...keep,
  templateKey: t.templateKey,
  title: t.title,
  category: t.category,
  itemType: t.itemType,
  recurrence: t.recurrence,
  relativeMonths: t.relativeMonths == null ? '' : String(t.relativeMonths),
  relativeDays: t.relativeDays == null ? '' : String(t.relativeDays),
  leadDays: String(t.leadDays),
  reminderDays: t.reminderDays.join(', '),
  evidenceRequired: t.evidenceRequired,
  guidance: t.guidance ?? '',
});

export const formOfItem = (i: ComplianceItemView): ItemForm => ({
  templateKey: i.templateKey,
  title: i.title,
  category: i.category,
  itemType: i.itemType,
  recurrence: i.recurrence,
  anchorDate: i.anchorDate ?? '',
  relativeMonths: i.relativeMonths == null ? '' : String(i.relativeMonths),
  relativeDays: i.relativeDays == null ? '' : String(i.relativeDays),
  leadDays: String(i.leadDays),
  reminderDays: i.reminderDays.join(', '),
  evidenceRequired: i.evidenceRequired,
  owner: i.owner,
  backup: i.backup,
  guidance: i.guidance ?? '',
});

const int = (v: string) => (/^-?\d+$/.test(v.trim()) ? Number(v.trim()) : NaN);
/** "30, 7, 1" → `[30, 7, 1]` (NaN for anything that is not a whole number). */
export const readDays = (v: string) =>
  v
    .split(',')
    .map(s => s.trim())
    .filter(Boolean)
    .map(int);

/** BR-23-61 / 8.10 checks. */
/** `anchorOptional`: the chosen template finds its own first date (`needsAnchor: false`, e.g. INCOME_TAX_RETURN). */
export function itemErrors(f: ItemForm, o: { anchorOptional?: boolean } = {}): Record<string, string> {
  const e: Record<string, string> = {};
  const t = f.title.trim();
  if (t.length < 3 || t.length > 150) e.title = 'Enter a title of 3 to 150 characters.';
  if (!f.category) e.category = 'Choose a category.';
  if (!f.itemType) e.itemType = 'Choose the kind of obligation.';
  if (!f.recurrence) e.recurrence = 'Choose how often it repeats.';
  const fy = f.recurrence === 'FY_END_RELATIVE';
  if (
    f.recurrence &&
    !fy &&
    f.recurrence !== 'SOURCE' &&
    !(o.anchorOptional && !f.anchorDate) &&
    !/^\d{4}-\d{2}-\d{2}$/.test(f.anchorDate)
  )
    e.anchorDate = 'Choose the first due date.';
  if (fy) {
    const m = int(f.relativeMonths);
    const d = int(f.relativeDays || '0');
    if (!(m >= 0 && m <= 24)) e.relativeMonths = 'Use 0 to 24 months.';
    if (!(d >= -60 && d <= 60)) e.relativeDays = 'Use -60 to 60 days.';
  }
  const lead = int(f.leadDays);
  if (!(lead >= 0 && lead <= 180)) e.leadDays = 'Use 0 to 180 days.';
  const days = readDays(f.reminderDays);
  if (days.length < 1 || days.length > 5) e.reminderDays = 'Enter 1 to 5 reminder days.';
  else if (days.some(x => !(x >= 0 && x <= 365))) e.reminderDays = 'Each reminder is 0 to 365 days before.';
  else if (new Set(days).size !== days.length) e.reminderDays = 'Use each reminder day once.';
  if (f.owner && f.backup && f.owner.id === f.backup.id) e.backupUserId = 'Pick a different backup.';
  if (f.guidance.trim().length > 500) e.guidance = 'Use at most 500 characters.';
  return e;
}

/** POST /compliance/items body (8.10). */
export function itemInput(f: ItemForm): ComplianceItemInput {
  const fy = f.recurrence === 'FY_END_RELATIVE';
  return {
    ...(f.templateKey ? { templateKey: f.templateKey } : {}),
    title: f.title.trim(),
    category: f.category as ComplianceCategory,
    itemType: f.itemType as ComplianceItemType,
    recurrence: f.recurrence as ComplianceItemInput['recurrence'],
    ...(!fy && f.anchorDate ? { anchorDate: f.anchorDate } : {}),
    ...(fy ? { relativeMonths: int(f.relativeMonths), relativeDays: int(f.relativeDays || '0') } : {}),
    leadDays: int(f.leadDays),
    reminderDays: readDays(f.reminderDays),
    evidenceRequired: f.evidenceRequired,
    ...(f.owner ? { ownerUserId: f.owner.id } : {}),
    ...(f.backup ? { backupUserId: f.backup.id } : {}),
    ...(f.guidance.trim() ? { guidance: f.guidance.trim() } : {}),
  };
}

/**
 * PATCH body with the changed fields only. A source item (`recurrence` SOURCE) keeps its schedule; changing the
 * schedule regenerates the UPCOMING occurrences (BR-23-63).
 */
export function itemPatch(i: ComplianceItemView, f: ItemForm): ComplianceItemPatch {
  const next = itemInput(f);
  const body: ComplianceItemPatch = { version: i.version };
  const source = i.recurrence === 'SOURCE';
  if (next.title !== i.title) body.title = next.title;
  if (next.category !== i.category) body.category = next.category;
  if (next.itemType !== i.itemType) body.itemType = next.itemType;
  if (!source) {
    if (next.recurrence !== i.recurrence) body.recurrence = next.recurrence;
    if (next.anchorDate !== undefined && next.anchorDate !== i.anchorDate) body.anchorDate = next.anchorDate;
    if (next.relativeMonths !== undefined && next.relativeMonths !== i.relativeMonths)
      body.relativeMonths = next.relativeMonths;
    if (next.relativeDays !== undefined && next.relativeDays !== i.relativeDays)
      body.relativeDays = next.relativeDays;
  }
  if (next.leadDays !== i.leadDays) body.leadDays = next.leadDays;
  if (JSON.stringify(next.reminderDays) !== JSON.stringify(i.reminderDays))
    body.reminderDays = next.reminderDays;
  if (next.evidenceRequired !== i.evidenceRequired) body.evidenceRequired = next.evidenceRequired;
  if ((f.owner?.id ?? null) !== (i.owner?.id ?? null)) body.ownerUserId = f.owner?.id ?? null;
  if ((f.backup?.id ?? null) !== (i.backup?.id ?? null)) body.backupUserId = f.backup?.id ?? null;
  if ((next.guidance ?? '') !== (i.guidance ?? '')) body.guidance = next.guidance ?? '';
  return body;
}

/** 8.10 complete body checks: `completedOn` ≤ today and ≥ due − 365; 1-5 files (required with evidence). */
export interface CompleteForm {
  completedOn: string;
  fileIds: (number | null)[];
  certificateNo: string;
  validUntil: string;
  note: string;
}
export function completeErrors(
  f: CompleteForm,
  o: { dueDate: string; today: string; evidenceRequired: boolean; minDate: string },
): Record<string, string> {
  const e: Record<string, string> = {};
  if (!/^\d{4}-\d{2}-\d{2}$/.test(f.completedOn)) e.completedOn = 'Choose the date it was done.';
  else if (f.completedOn > o.today) e.completedOn = 'The date cannot be in the future.';
  else if (f.completedOn < o.minDate)
    e.completedOn = 'The date cannot be more than a year before the due date.';
  const files = f.fileIds.filter((x): x is number => x != null);
  if (o.evidenceRequired && files.length === 0)
    e.evidenceFileIds = 'Attach the evidence (a certificate, receipt or report).';
  if (files.length > 5) e.evidenceFileIds = 'Attach at most 5 files.';
  if (f.certificateNo.trim().length > 60) e.certificateNo = 'Use at most 60 characters.';
  if (f.validUntil && f.completedOn && f.validUntil <= f.completedOn)
    e.validUntil = 'Valid until must be after the date it was done.';
  if (f.note.trim().length > 500) e.note = 'Use at most 500 characters.';
  return e;
}

/** Field errors of a failed save; `422 RECURRENCE_INVALID` (no anchor for the schedule, C1) shows on the date field. */
export function itemFieldErrors(e: unknown, fy: boolean): Record<string, string> {
  const out = fieldErrorsOf(e);
  if (e instanceof ApiError && e.code === 'RECURRENCE_INVALID' && !Object.keys(out).length)
    out[fy ? 'relativeMonths' : 'anchorDate'] = documentsError(e);
  return out;
}
