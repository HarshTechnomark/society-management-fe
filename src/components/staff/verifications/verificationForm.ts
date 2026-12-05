/** Add verification record form (spec 20 8.15, BR-20-48): state, client checks and the request body. */
import { addDaysIST, todayIST } from '@/lib/indiaDate';
import type {
  IdDocumentType,
  PersonType,
  VerificationInput,
  VerificationListQuery,
  VerificationType,
} from '@/types/staff';

export interface VerificationForm {
  personType: PersonType;
  personId: number | null;
  verificationType: VerificationType | '';
  status: 'SUBMITTED' | 'VERIFIED';
  idDocumentType: IdDocumentType | '';
  idLast4: string;
  title: string;
  policeStation: string;
  referenceNo: string;
  submittedOn: string;
  verifiedOn: string;
  expiresOn: string;
  documentFileId: number | null;
  backFileId: number | null;
}

export const emptyVerificationForm = (
  personType: PersonType,
  personId: number | null = null,
): VerificationForm => ({
  personType,
  personId,
  verificationType: '',
  status: 'SUBMITTED',
  idDocumentType: '',
  idLast4: '',
  title: '',
  policeStation: '',
  referenceNo: '',
  submittedOn: todayIST(),
  verifiedOn: '',
  expiresOn: '',
  documentFileId: null,
  backFileId: null,
});

export const needsIdDocument = (t: VerificationType | '') => t === 'ID_PROOF' || t === 'ADDRESS_PROOF';
const fiveYearsAgo = () => `${Number(todayIST().slice(0, 4)) - 5}${todayIST().slice(4)}`;

/** Client checks; `{}` when the form may be sent. */
export function verificationErrors(f: VerificationForm): Record<string, string> {
  const e: Record<string, string> = {};
  const today = todayIST();
  if (!f.personId) e.personId = 'Pick the person.';
  if (!f.verificationType) e.verificationType = 'Pick the type.';
  if (needsIdDocument(f.verificationType) && !f.idDocumentType) e.idDocumentType = 'Pick the ID document.';
  const last4 = f.idLast4.trim().toUpperCase();
  if (last4) {
    if (!/^[A-Z0-9]{4}$/.test(last4)) e.idLast4 = 'Enter only the last 4 characters.';
    else if (f.idDocumentType === 'AADHAAR' && !/^\d{4}$/.test(last4)) e.idLast4 = 'Enter the last 4 digits.';
  }
  const title = f.title.trim();
  if (f.verificationType === 'OTHER' && (title.length < 2 || title.length > 80))
    e.title = 'Name the document (2 to 80 characters).';
  const ps = f.policeStation.trim();
  if (ps && (ps.length < 2 || ps.length > 120)) e.policeStation = 'Use 2 to 120 characters.';
  const ref = f.referenceNo.trim();
  if (ref && (ref.length > 60 || !/^[A-Za-z0-9/ -]+$/.test(ref)))
    e.referenceNo = 'Use up to 60 letters, digits, spaces, / or -.';
  if (!f.submittedOn || f.submittedOn > today || f.submittedOn < fiveYearsAgo())
    e.submittedOn = 'The submitted date must be in the last 5 years and not in the future.';
  if (f.status === 'VERIFIED') {
    if (!f.verifiedOn || f.verifiedOn > today || (f.submittedOn && f.verifiedOn < f.submittedOn))
      e.verifiedOn = 'The verified date must be between the submitted date and today.';
    if (!f.documentFileId) e.documentFileId = 'Attach the document.';
  }
  if (f.expiresOn && f.verifiedOn && f.expiresOn <= f.verifiedOn)
    e.expiresOn = 'The expiry must be after the verified date.';
  return e;
}

const opt = (v: string) => (v.trim() ? v.trim() : undefined);

/** The 8.15 create body (fields that do not apply to the type are left out). */
export function verificationBody(f: VerificationForm): VerificationInput {
  const t = f.verificationType as VerificationType;
  const body: VerificationInput = {
    personType: f.personType,
    personId: f.personId!,
    verificationType: t,
    status: f.status,
    submittedOn: f.submittedOn,
  };
  if (needsIdDocument(t) && f.idDocumentType) body.idDocumentType = f.idDocumentType;
  const last4 = opt(f.idLast4.toUpperCase());
  if (last4) body.idLast4 = last4;
  if (t === 'OTHER') body.title = f.title.trim();
  if (t === 'POLICE' && opt(f.policeStation)) body.policeStation = f.policeStation.trim();
  if (opt(f.referenceNo)) body.referenceNo = f.referenceNo.trim();
  if (f.status === 'VERIFIED') body.verifiedOn = f.verifiedOn;
  if (f.expiresOn) body.expiresOn = f.expiresOn;
  if (f.documentFileId) body.documentFileId = f.documentFileId;
  if (f.backFileId) body.backFileId = f.backFileId;
  return body;
}

export type VerificationSegment = 'expiring' | 'submitted' | 'verified' | 'expired' | 'rejected';
export const VERIFICATION_SEGMENTS: { key: VerificationSegment; label: string }[] = [
  { key: 'expiring', label: 'Expiring (30 days)' },
  { key: 'submitted', label: 'Submitted' },
  { key: 'verified', label: 'Verified' },
  { key: 'expired', label: 'Expired' },
  { key: 'rejected', label: 'Rejected' },
];

/** The 8.15 list query of a segment (current records; expiring = verified and due within 30 days). */
export function verificationQuery(
  segment: VerificationSegment,
  personType: PersonType | '',
  page: number,
): VerificationListQuery {
  const base: VerificationListQuery = { ...(personType ? { personType } : {}), page, limit: 20 };
  switch (segment) {
    case 'expiring':
      return { ...base, status: ['VERIFIED'], expiringWithinDays: 30 };
    case 'submitted':
      return { ...base, status: ['SUBMITTED'], sortBy: 'createdAt' };
    case 'verified':
      return { ...base, status: ['VERIFIED'] };
    case 'expired':
      return { ...base, status: ['EXPIRED'] };
    case 'rejected':
      return { ...base, status: ['REJECTED'], sortBy: 'createdAt' };
  }
}

/** Whether a date (YYYY-MM-DD) is due within `days` from today. */
export const dueWithin = (ymd: string | null, days: number) =>
  !!ymd && ymd >= todayIST() && ymd <= addDaysIST(todayIST(), days);
