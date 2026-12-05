/**
 * Add / edit staff form (spec 20 8.3, 8.4): form state, client checks of BR-20-2 / 4 / 5 and 8.3, and the request
 * body. The API is the final judge; these checks only catch the obvious before a round trip.
 */
import { addDaysIST, todayIST } from '@/lib/indiaDate';
import type { EmployerType, Gender, StaffCategory, StaffFull, StaffInput, StaffPatch } from '@/types/staff';

export interface StaffForm {
  name: string;
  mobile: string;
  employeeCode: string;
  gender: Gender | '';
  dateOfBirth: string;
  photoFileId: number | null;
  category: StaffCategory | '';
  designation: string;
  employerType: EmployerType;
  vendorId: string;
  agencyStaffRef: string;
  joiningDate: string;
  defaultShiftName: string;
  defaultShiftStart: string;
  defaultShiftEnd: string;
  /** Weekly off days, 0 = Sunday (BR-20 7.1 `weeklyOffMask`). */
  weeklyOff: number[];
  emergencyContactName: string;
  emergencyContactMobile: string;
  address: string;
  notes: string;
}

export const emptyStaffForm = (): StaffForm => ({
  name: '',
  mobile: '',
  employeeCode: '',
  gender: '',
  dateOfBirth: '',
  photoFileId: null,
  category: '',
  designation: '',
  employerType: 'SOCIETY',
  vendorId: '',
  agencyStaffRef: '',
  joiningDate: todayIST(),
  defaultShiftName: '',
  defaultShiftStart: '',
  defaultShiftEnd: '',
  weeklyOff: [0],
  emergencyContactName: '',
  emergencyContactMobile: '',
  address: '',
  notes: '',
});

const days = (mask: number) => [0, 1, 2, 3, 4, 5, 6].filter(d => (mask & (1 << d)) !== 0);

/** The edit form of an existing record. Masked phones are not sent back unless changed. */
export const staffFormOf = (s: StaffFull): StaffForm => ({
  name: s.name,
  mobile: s.mobile,
  employeeCode: s.employeeCode ?? '',
  gender: s.gender ?? '',
  dateOfBirth: s.dateOfBirth ?? '',
  photoFileId: s.photoFileId,
  category: s.category,
  designation: s.designation ?? '',
  employerType: s.employerType,
  vendorId: s.vendor ? String(s.vendor.id) : '',
  agencyStaffRef: s.agencyStaffRef ?? '',
  joiningDate: s.joiningDate,
  defaultShiftName: s.defaultShiftName ?? '',
  defaultShiftStart: s.defaultShiftStart ?? '',
  defaultShiftEnd: s.defaultShiftEnd ?? '',
  weeklyOff: days(s.weeklyOffMask),
  emergencyContactName: s.emergencyContactName ?? '',
  emergencyContactMobile: s.emergencyContactMobile ?? '',
  address: s.address ?? '',
  notes: s.notes ?? '',
});

/** BR-20-2: spaces, `+91` and a leading 0 are stripped. */
export const normaliseMobile = (v: string) =>
  v
    .replace(/[\s-]/g, '')
    .replace(/^\+91/, '')
    .replace(/^0(?=\d{10}$)/, '');
const MOBILE = /^[6-9]\d{9}$/;
const NAME = /^[\p{L}][\p{L} .'-]*$/u;
const CODE = /^[A-Za-z0-9/-]+$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const isMasked = (v: string) => /X/i.test(v);

const minutesOf = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
/** Shift length; an end at or before the start is the next day. */
export const shiftMinutes = (start: string, end: string) => {
  const d = minutesOf(end) - minutesOf(start);
  return d <= 0 ? d + 1440 : d;
};

/** Client checks; `{}` when the form may be sent. */
export function staffFormErrors(f: StaffForm, opts: { editing?: boolean } = {}): Record<string, string> {
  const e: Record<string, string> = {};
  const name = f.name.trim();
  if (name.length < 2 || name.length > 120 || !NAME.test(name))
    e.name = 'Enter the name in letters (2 to 120 characters).';
  const mobile = normaliseMobile(f.mobile);
  if (!(opts.editing && isMasked(f.mobile)) && !MOBILE.test(mobile))
    e.mobile = 'Enter a 10-digit mobile number starting with 6 to 9.';
  if (f.employeeCode.trim() && (f.employeeCode.trim().length > 20 || !CODE.test(f.employeeCode.trim())))
    e.employeeCode = 'Use up to 20 letters, digits, / or -.';
  if (!f.category) e.category = 'Pick a category.';
  if (f.designation.trim().length > 60) e.designation = 'Use at most 60 characters.';
  if (f.employerType === 'AGENCY' && !/^[1-9]\d*$/.test(f.vendorId.trim()))
    e.vendorId = 'Pick the agency for agency staff.';
  if (f.agencyStaffRef.trim().length > 40) e.agencyStaffRef = 'Use at most 40 characters.';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(f.joiningDate)) e.joiningDate = 'Pick the joining date.';
  else if (f.joiningDate > addDaysIST(todayIST(), 30))
    e.joiningDate = 'The joining date can be at most 30 days ahead.';
  if (f.dateOfBirth) {
    const max = `${Number(todayIST().slice(0, 4)) - 18}${todayIST().slice(4)}`;
    if (f.dateOfBirth < '1940-01-01' || f.dateOfBirth > max)
      e.dateOfBirth = 'The person must be at least 18 years old.';
  }
  const start = f.defaultShiftStart.slice(0, 5);
  const end = f.defaultShiftEnd.slice(0, 5);
  if (!!start !== !!end) e.defaultShiftEnd = 'Give both the start and the end, or neither.';
  else if (start && end) {
    if (!TIME.test(start) || !TIME.test(end)) e.defaultShiftEnd = 'Use HH:MM times.';
    else {
      const len = shiftMinutes(start, end);
      if (len < 60 || len > 960) e.defaultShiftEnd = 'A shift lasts 1 to 16 hours.';
    }
  }
  const sn = f.defaultShiftName.trim();
  if (sn && (sn.length < 2 || sn.length > 40)) e.defaultShiftName = 'Use 2 to 40 characters.';
  const ecn = f.emergencyContactName.trim();
  if (ecn && (ecn.length < 2 || ecn.length > 120)) e.emergencyContactName = 'Use 2 to 120 characters.';
  const ecm = f.emergencyContactMobile.trim();
  if (ecm && !(opts.editing && isMasked(ecm))) {
    const m = normaliseMobile(ecm);
    if (!MOBILE.test(m)) e.emergencyContactMobile = 'Enter a 10-digit mobile number starting with 6 to 9.';
    else if (m === mobile) e.emergencyContactMobile = 'Use a number other than the staff mobile.';
  }
  if (f.address.length > 300) e.address = 'Use at most 300 characters.';
  if (f.notes.length > 500) e.notes = 'Use at most 500 characters.';
  return e;
}

const opt = (v: string) => (v.trim() ? v.trim() : null);

/** The 8.3 create body. */
export function staffBody(f: StaffForm): StaffInput {
  const start = f.defaultShiftStart.slice(0, 5);
  const end = f.defaultShiftEnd.slice(0, 5);
  const agency = f.employerType === 'AGENCY';
  const body: StaffInput = {
    name: f.name.trim(),
    mobile: normaliseMobile(f.mobile),
    category: f.category as StaffCategory,
    employerType: f.employerType,
    joiningDate: f.joiningDate,
    weeklyOffMask: f.weeklyOff.reduce((m, d) => m | (1 << d), 0),
  };
  const put = <K extends keyof StaffInput>(k: K, v: StaffInput[K] | null) => {
    if (v !== null && v !== undefined && v !== '') body[k] = v as StaffInput[K];
  };
  put('employeeCode', opt(f.employeeCode));
  put('gender', f.gender || null);
  put('dateOfBirth', f.dateOfBirth || null);
  put('photoFileId', f.photoFileId);
  put('designation', opt(f.designation));
  if (agency) {
    put('vendorId', Number(f.vendorId));
    put('agencyStaffRef', opt(f.agencyStaffRef));
  }
  if (start && end) {
    put('defaultShiftName', opt(f.defaultShiftName));
    body.defaultShiftStart = start;
    body.defaultShiftEnd = end;
  }
  put('emergencyContactName', opt(f.emergencyContactName));
  put(
    'emergencyContactMobile',
    f.emergencyContactMobile.trim() ? normaliseMobile(f.emergencyContactMobile) : null,
  );
  put('address', opt(f.address));
  put('notes', opt(f.notes));
  return body;
}

/**
 * The 8.4 PATCH body: only the fields that changed, plus `version`. Cleared optional fields go as null; masked
 * phones that were not retyped are left out.
 */
export function staffPatch(before: StaffForm, after: StaffForm, version: number): StaffPatch {
  const a = staffBody(after);
  const b = staffBody(before);
  const out: StaffPatch = { version };
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]) as Set<keyof StaffInput>;
  for (const k of keys) {
    const va = a[k] ?? null;
    const vb = b[k] ?? null;
    if (va === vb) continue;
    if ((k === 'mobile' || k === 'emergencyContactMobile') && typeof va === 'string' && isMasked(va))
      continue;
    (out as Record<string, unknown>)[k] = va;
  }
  // Shift times travel together (both or neither).
  if ('defaultShiftStart' in out || 'defaultShiftEnd' in out) {
    out.defaultShiftStart = a.defaultShiftStart ?? null;
    out.defaultShiftEnd = a.defaultShiftEnd ?? null;
  }
  if (out.employerType === 'SOCIETY') out.vendorId = null;
  return out;
}
