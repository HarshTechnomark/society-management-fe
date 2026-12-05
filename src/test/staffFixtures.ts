/** Module 20 fixtures: raw API shapes of spec 20 section 8 (and the BE RESPONSE CONTRACT). */
export const STAFF_STANDARD = [
  'staff.worker_master',
  'staff.agency_staff',
  'staff.multi_flat_help_linking',
  'staff.gate_entry_and_exit_for_help',
  'staff.resident_entry_visibility',
  'staff.shifts_and_rosters',
  'staff.geo_fenced_self_check_in',
  'staff.attendance_register',
  'staff.leave_management',
  'staff.payroll_ready_export',
  'staff.police_verification_tracking',
  'staff.document_expiry_tracking',
  'staff.blacklist_and_gate_block',
];
export const STAFF_PREMIUM = [
  ...STAFF_STANDARD,
  'staff.rate_and_review_help',
  'staff.help_no_show_alert',
  'staff.help_leave_intimation',
];
export const STAFF_ADMIN = [
  'staff.society_staff.view',
  'staff.society_staff.create',
  'staff.society_staff.edit',
  'staff.society_staff.delete',
  'staff.domestic_help.view',
  'staff.domestic_help.create',
  'staff.domestic_help.edit',
  'staff.domestic_help.delete',
  'staff.domestic_help.approve',
  'staff.attendance.view',
  'staff.attendance.edit',
  'staff.attendance.export',
];

export const pageOf = (total: number) => ({
  pagination: { page: 1, limit: 20, total, totalPages: Math.max(1, Math.ceil(total / 20)) },
});

export const staffRaw = (over: object = {}) => ({
  id: 301,
  employeeCode: 'SH-014',
  name: 'Ramesh Yadav',
  mobile: '98XXXXX145',
  category: 'PLUMBER',
  designation: null,
  employerType: 'SOCIETY',
  vendor: null,
  status: 'ACTIVE',
  joiningDate: '2024-06-01',
  verificationStatus: 'VERIFIED',
  photoFileId: 9301,
  login: { roleKey: 'maintenance_staff', status: 'ACTIVE' },
  insideNow: true,
  version: 4,
  ...over,
});

export const staffDetailRaw = (over: object = {}) => ({
  ...staffRaw(),
  defaultShiftName: 'General',
  defaultShiftStart: '09:00:00',
  defaultShiftEnd: '18:00:00',
  weeklyOffMask: 1,
  emergencyContactName: 'Sita Yadav',
  emergencyContactMobile: '97XXXXX310',
  address: null,
  notes: null,
  qrVersion: 1,
  exitDate: null,
  exitReason: null,
  statusReason: null,
  blacklisted: false,
  currentVerifications: [
    { id: 5500, verificationType: 'POLICE', status: 'VERIFIED', expiresOn: '2028-10-10' },
  ],
  upcomingShifts: [shiftRaw()],
  thisMonth: summaryRowRaw(),
  ...over,
});

export const helpRaw = (over: object = {}) => ({
  id: 701,
  name: 'Sunita Pawar',
  mobile: '98XXXXX221',
  helpType: 'COOK',
  status: 'ACTIVE',
  verificationStatus: 'VERIFIED',
  photoFileId: 9701,
  ratingAvg: '4.33',
  ratingCount: 3,
  units: [
    { linkId: 9101, unitId: 101, unitLabel: 'A-1203', status: 'ACTIVE' },
    { linkId: 9102, unitId: 117, unitLabel: 'B-0402', status: 'ACTIVE' },
  ],
  insideNow: false,
  version: 6,
  ...over,
});

/** `LinkDto` (BE contract): the schedule nested. */
export const linkRaw = (over: object = {}) => ({
  linkId: 9101,
  domesticHelpId: 701,
  unitId: 101,
  unitLabel: 'A-1203',
  status: 'ACTIVE',
  schedule: {
    workDaysMask: 126,
    slot1From: '07:30:00',
    slot1To: '09:00:00',
    slot2From: '18:30',
    slot2To: '20:00',
  },
  notifyOnEntry: 1,
  notifyOnExit: 0,
  absenceAlert: 1,
  absenceGraceMinutes: null,
  startDate: '2026-09-01',
  endDate: null,
  endReason: null,
  addedVia: 'RESIDENT',
  version: 3,
  ...over,
});

export const helpDetailRaw = (over: object = {}) => ({
  ...helpRaw(),
  gender: 'FEMALE',
  emergencyContactName: null,
  emergencyContactMobile: null,
  address: 'Baner',
  statusReason: null,
  addedVia: 'RESIDENT',
  approvedAt: '2026-09-01T05:00:00.000Z',
  links: [linkRaw()],
  createdAt: '2026-08-30T05:00:00.000Z',
  currentVerifications: [
    { id: 5501, verificationType: 'POLICE', status: 'VERIFIED', expiresOn: '2028-10-10' },
  ],
  upcomingAbsences: [
    {
      id: 7001,
      domesticHelpId: 701,
      fromDate: '2026-12-10',
      toDate: '2026-12-12',
      leaveStatus: 'APPROVED',
      reason: 'Village visit',
    },
  ],
  reviews: [
    {
      linkId: 9101,
      unitLabel: 'A-1203',
      ratingStars: 4,
      reviewText: null,
      reviewStatus: 'PUBLISHED',
      reviewedAt: '2026-10-01T00:00:00Z',
    },
  ],
  recentVisits: [
    {
      id: 88031,
      workDate: '2026-10-30',
      inAt: '2026-10-30T02:32:00.000Z',
      outAt: null,
      missingExit: false,
      isOfflineCapture: true,
    },
  ],
  ...over,
});

export const credentialRaw = (over: object = {}) => ({
  personType: 'HELP',
  personId: 701,
  passcode: '583104',
  qrPayload: 'SA1.1.H.701.2.q9Zt0sJx3Lw8bR1mNc2YkA',
  qrVersion: 2,
  ...over,
});

export const reviewRaw = (over: object = {}) => ({
  linkId: 9101,
  domesticHelpId: 701,
  helpName: 'Sunita Pawar',
  unitLabel: 'A-1203',
  ratingStars: 4,
  reviewText: 'Punctual',
  reviewStatus: 'PENDING',
  reviewedAt: '2026-10-29T10:00:00.000Z',
  reviewModerationNote: null,
  version: 3,
  ...over,
});

export const verificationRaw = (over: object = {}) => ({
  id: 5501,
  personType: 'HELP',
  personId: 701,
  verificationType: 'POLICE',
  status: 'VERIFIED',
  policeStation: 'Baner Police Station',
  submittedOn: '2026-09-02',
  verifiedOn: '2026-10-10',
  expiresOn: '2028-10-10',
  documentFileId: 9902,
  isCurrent: true,
  version: 1,
  ...over,
});

export function shiftRaw(over: object = {}) {
  return {
    id: 4401,
    staffId: 301,
    staffName: 'Ramesh Yadav',
    category: 'PLUMBER',
    dutyDate: '2026-10-29',
    shiftName: 'General',
    startTime: '09:00:00',
    endTime: '18:00:00',
    startAt: '2026-10-29T03:30:00.000Z',
    endAt: '2026-10-29T12:30:00.000Z',
    locationNodeId: null,
    postLabel: null,
    status: 'PUBLISHED',
    attendance: 'LATE',
    version: 2,
    ...over,
  };
}

export const visitRaw = (over: object = {}) => ({
  id: 88012,
  personType: 'STAFF',
  personId: 301,
  name: 'Ramesh Yadav',
  workDate: '2026-10-29',
  inAt: '2026-10-29T03:55:10.000Z',
  outAt: '2026-10-29T12:31:40.000Z',
  inMethod: 'SELF_QR',
  outMethod: 'GUARD_QR',
  gate: 'Main gate',
  shift: { id: 4401, shiftName: 'General', startTime: '09:00' },
  lateMinutes: 25,
  isLate: true,
  workedMinutes: 516,
  missingExit: false,
  isOfflineCapture: false,
  voided: false,
  version: 2,
  ...over,
});

export function summaryRowRaw(over: object = {}) {
  return {
    staffId: 301,
    name: 'Ramesh Yadav',
    category: 'PLUMBER',
    employerType: 'SOCIETY',
    scheduledShifts: 26,
    presentShifts: 23,
    lateShifts: 2,
    absentShifts: 1,
    onLeaveShifts: 1,
    upcomingShifts: 1,
    leaveDays: '1.0',
    workedMinutes: 11135,
    extraMinutes: 95,
    missingExits: 0,
    unscheduledVisits: 0,
    ...over,
  };
}

export const summaryRaw = () => ({
  month: '2026-10',
  lateGraceMinutes: 10,
  items: [summaryRowRaw()],
  totals: {
    staff: 1,
    scheduledShifts: 26,
    presentShifts: 23,
    absentShifts: 1,
    onLeaveShifts: 1,
    upcomingShifts: 1,
  },
});

export const leaveRaw = (over: object = {}) => ({
  id: 6101,
  personType: 'STAFF',
  personId: 301,
  name: 'Ramesh Yadav',
  leaveType: 'CASUAL',
  leaveFrom: '2026-11-05',
  leaveTo: '2026-11-06',
  isHalfDay: false,
  leaveDays: '2.0',
  leaveStatus: 'PENDING',
  leaveReason: 'Family function',
  requestedVia: 'WORK_APP',
  requestedByName: 'Ramesh Yadav',
  requestedByUserId: 9301,
  staffUserId: 9301,
  decidedByName: null,
  decisionNote: null,
  affectedShifts: 2,
  version: 1,
  ...over,
});

export const myHelpRaw = (over: object = {}) => ({
  linkId: 9101,
  unitId: 101,
  unitLabel: 'A-1203',
  status: 'ACTIVE',
  help: {
    id: 701,
    name: 'Sunita Pawar',
    helpType: 'COOK',
    mobile: '9820011221',
    photoFileId: 9701,
    status: 'ACTIVE',
    verificationStatus: 'VERIFIED',
    ratingAvg: '4.33',
    ratingCount: 3,
  },
  schedule: { workDaysMask: 126, slot1From: '07:30', slot1To: '09:00', slot2From: '18:30', slot2To: '20:00' },
  notifyOnEntry: true,
  notifyOnExit: false,
  absenceAlert: true,
  absenceGraceMinutes: null,
  startDate: '2026-09-01',
  endDate: null,
  today: { state: 'LEFT', lastInAt: '2026-10-30T02:32:00.000Z', lastOutAt: '2026-10-30T03:41:00.000Z' },
  myReview: { ratingStars: 4, reviewText: null, reviewStatus: 'PUBLISHED' },
  canReview: true,
  version: 3,
  ...over,
});

export const gatePersonRaw = (over: object = {}) => ({
  personType: 'HELP',
  personId: 701,
  name: 'Sunita Pawar',
  label: 'COOK',
  photoFileId: 9701,
  status: 'ACTIVE',
  verificationStatus: 'VERIFIED',
  mobile: '98XXXXX221',
  units: ['A-1203', 'B-0402'],
  todaySchedule: [{ unitLabel: 'A-1203', from: '07:30', to: '09:00' }],
  insideNow: false,
  openVisitId: null,
  canEnter: true,
  blockReason: null,
  onAbsenceToday: false,
  ...over,
});

export const entryRaw = (over: object = {}) => ({
  visitId: 88031,
  personType: 'HELP',
  personId: 701,
  direction: 'IN',
  inAt: '2026-10-30T02:32:00.000Z',
  outAt: null,
  isOfflineCapture: false,
  lateMinutes: null,
  notifiedUnits: 2,
  replayed: false,
  ...over,
});
