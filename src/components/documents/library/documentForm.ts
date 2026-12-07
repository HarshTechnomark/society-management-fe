/**
 * Library form rules (spec 8.4, BR-23-4 / BR-23-5): the client checks the server repeats, so a mistake shows next to
 * its field before the call. The server decides.
 */
import { addDaysIST, todayIST } from '@/lib/indiaDate';
import type { DocumentCategory, DocumentInput, DocumentPatch, DocumentDetail } from '@/types/documents';
import { isFinancialYear, needsFinancialYear, needsValidity, normaliseTags, TAG_PATTERN } from '../format';

/** Files a library document may be (purpose `DOCUMENT`, up to 50 MB). */
export const DOCUMENT_ACCEPT = [
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'text/csv',
  'text/plain',
].join(',');

export interface DocumentForm {
  folderId: number | null;
  title: string;
  category: DocumentCategory | '';
  description: string;
  /** Comma-separated as typed. */
  tags: string;
  documentNo: string;
  financialYear: string;
  validFrom: string;
  validUntil: string;
  changeNote: string;
}
export const emptyDocumentForm = (folderId: number | null): DocumentForm => ({
  folderId,
  title: '',
  category: '',
  description: '',
  tags: '',
  documentNo: '',
  financialYear: '',
  validFrom: '',
  validUntil: '',
  changeNote: '',
});
export const formOfDocument = (d: DocumentDetail): DocumentForm => ({
  folderId: d.folderId,
  title: d.title,
  category: d.category,
  description: d.description ?? '',
  tags: d.tags.join(', '),
  documentNo: d.documentNo ?? '',
  financialYear: d.financialYear ?? '',
  validFrom: d.validFrom ?? '',
  validUntil: d.validUntil ?? '',
  changeNote: '',
});

/** "Insurance, Fire , fire" → `['insurance', 'fire']`; the raw parts that break the tag rule. */
export function readTags(raw: string): { tags: string[]; bad: string[] } {
  const parts = raw
    .split(',')
    .map(t => t.trim().toLowerCase())
    .filter(Boolean);
  return { tags: normaliseTags(parts), bad: parts.filter(t => !TAG_PATTERN.test(t)) };
}

/** Validity dates: `validUntil` ≥ `validFrom`, from 2000-01-01 to today + 30 years. */
export function validityErrors(
  from: string,
  until: string,
  required: boolean,
  today = todayIST(),
): Record<string, string> {
  const e: Record<string, string> = {};
  const max = addDaysIST(today, 365 * 30 + 7);
  if (required && !from) e.validFrom = 'Enter the date it is valid from.';
  if (required && !until) e.validUntil = 'Enter the date it is valid until.';
  for (const [k, v] of [
    ['validFrom', from],
    ['validUntil', until],
  ] as const)
    if (v && (v < '2000-01-01' || v > max)) e[k] = 'Use a date from 2000 to 30 years ahead.';
  if (from && until && until < from && !e.validUntil)
    e.validUntil = 'Valid until cannot be before valid from.';
  return e;
}

/**
 * BR-23-4 / BR-23-5 checks of the upload drawer and the edit dialog. `expiry` = `documents.expiry_tracking` (the
 * validity fields show only with it; INSURANCE and LICENCE then need them). `editing` skips the folder and file.
 */
export function documentErrors(
  f: DocumentForm,
  o: { expiry: boolean; fileId?: number | null; editing?: boolean; today?: string },
): Record<string, string> {
  const e: Record<string, string> = {};
  if (!o.editing && !f.folderId) e.folderId = 'Choose a folder.';
  if (!o.editing && !o.fileId) e.fileId = 'Attach the file.';
  const t = f.title.trim();
  if (t.length < 2 || t.length > 200) e.title = 'Enter a title of 2 to 200 characters.';
  if (!f.category) e.category = 'Choose a category.';
  if (f.description.trim().length > 1000) e.description = 'Use at most 1000 characters.';
  const { tags, bad } = readTags(f.tags);
  if (bad.length)
    e.tags = `Tags use letters, digits, spaces, - or _ and at most 30 characters: ${bad.join(', ')}.`;
  else if (tags.length > 10) e.tags = 'Use at most 10 tags.';
  if (f.documentNo.trim().length > 60) e.documentNo = 'Use at most 60 characters.';
  const fy = f.financialYear.trim();
  if (fy && !isFinancialYear(fy)) e.financialYear = 'Use a financial year like 2025-26.';
  else if (!fy && f.category && needsFinancialYear(f.category))
    e.financialYear = 'This category needs the financial year.';
  if (o.expiry)
    Object.assign(
      e,
      validityErrors(f.validFrom, f.validUntil, !!f.category && needsValidity(f.category, true), o.today),
    );
  if (f.changeNote.trim().length > 300) e.changeNote = 'Use at most 300 characters.';
  return e;
}

/** POST /documents body (8.4). */
export function documentInput(f: DocumentForm, fileId: number, expiry: boolean): DocumentInput {
  const { tags } = readTags(f.tags);
  return {
    folderId: f.folderId!,
    title: f.title.trim(),
    category: f.category as DocumentCategory,
    ...(f.description.trim() ? { description: f.description.trim() } : {}),
    ...(tags.length ? { tags } : {}),
    ...(f.documentNo.trim() ? { documentNo: f.documentNo.trim() } : {}),
    ...(f.financialYear.trim() ? { financialYear: f.financialYear.trim() } : {}),
    ...(expiry && f.validFrom ? { validFrom: f.validFrom } : {}),
    ...(expiry && f.validUntil ? { validUntil: f.validUntil } : {}),
    fileId,
    ...(f.changeNote.trim() ? { changeNote: f.changeNote.trim() } : {}),
  };
}

/**
 * PATCH /documents/:id body with the changed fields only. Source-managed documents change title, tags and
 * description only (BR-23-14); validity needs `documents.expiry_tracking`.
 */
export function documentPatch(d: DocumentDetail, f: DocumentForm, expiry: boolean): DocumentPatch {
  const body: DocumentPatch = { version: d.version };
  const { tags } = readTags(f.tags);
  const opt = (v: string) => v.trim() || null;
  if (f.title.trim() !== d.title) body.title = f.title.trim();
  if (opt(f.description) !== d.description) body.description = opt(f.description);
  if (JSON.stringify(tags) !== JSON.stringify(d.tags)) body.tags = tags;
  if (d.sourceManaged) return body;
  if (f.category && f.category !== d.category) body.category = f.category;
  if (opt(f.documentNo) !== d.documentNo) body.documentNo = opt(f.documentNo);
  if (opt(f.financialYear) !== d.financialYear) body.financialYear = opt(f.financialYear);
  if (expiry && opt(f.validFrom) !== d.validFrom) body.validFrom = opt(f.validFrom);
  if (expiry && opt(f.validUntil) !== d.validUntil) body.validUntil = opt(f.validUntil);
  if (f.folderId && f.folderId !== d.folderId) body.folderId = f.folderId;
  return body;
}
