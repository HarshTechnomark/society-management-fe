'use client';
/**
 * Module 20 shared hooks: what the member may do (permissions + plan, spec 2.1 / 2.2) and `useLoad` readers for
 * every list the screens show. Readers re-run when their query changes and expose `reload()` for after a write.
 */
import { useFeature } from '@/hooks/useFeature';
import { useLoad } from '@/hooks/useLoad';
import { usePermission } from '@/hooks/usePermission';
import { useReadableFeature } from '@/lib/entitlements';
import { domesticHelpService } from '@/services/staff.helps';
import { meDomesticHelpService } from '@/services/staff.me';
import { staffService, staffVerificationsService } from '@/services/staff.people';
import { attendanceService, leaveService, rosterService } from '@/services/staff.roster';
import { workStaffService } from '@/services/staff.work';
import type {
  HelpListQuery,
  LeaveQuery,
  ReviewListQuery,
  ShiftQuery,
  StaffListQuery,
  SummaryQuery,
  VerificationListQuery,
  VisitQuery,
} from '@/types/staff';
import { STAFF_FEATURE as F, STAFF_PERMS as K } from './format';

/**
 * Every capability flag the module 20 screens need. `read*` = the tab or list may show (feature in plan or kept
 * read-only); the action flags need the permission and the feature in the plan. The API decides in the end.
 */
export function useStaffCaps() {
  const staffView = usePermission(K.staffView);
  const staffCreate = usePermission(K.staffCreate);
  const staffEdit = usePermission(K.staffEdit);
  const staffDelete = usePermission(K.staffDelete);
  const helpView = usePermission(K.helpView);
  const helpCreate = usePermission(K.helpCreate);
  const helpEdit = usePermission(K.helpEdit);
  const helpDelete = usePermission(K.helpDelete);
  const helpApprove = usePermission(K.helpApprove);
  const attView = usePermission(K.attendanceView);
  const attEdit = usePermission(K.attendanceEdit);
  const attExport = usePermission(K.attendanceExport);
  const membersCreate = usePermission(K.membersCreate);
  const membersDelete = usePermission(K.membersDelete);
  const visitorsEdit = usePermission(K.visitorsEdit);
  const contacts = usePermission(K.contactsView);

  const master = useFeature(F.workerMaster);
  const masterRead = useReadableFeature(F.workerMaster);
  const agency = useFeature(F.agencyStaff);
  const linking = useFeature(F.multiFlatLinking);
  const shifts = useFeature(F.shifts);
  const shiftsRead = useReadableFeature(F.shifts);
  const att = useFeature(F.attendance);
  const attRead = useReadableFeature(F.attendance);
  const leave = useFeature(F.leave);
  const leaveRead = useReadableFeature(F.leave);
  const exportOn = useReadableFeature(F.payrollExport);
  const police = useFeature(F.policeVerification);
  const policeRead = useReadableFeature(F.policeVerification);
  const docs = useFeature(F.documentExpiry);
  const docsRead = useReadableFeature(F.documentExpiry);
  const blacklist = useFeature(F.blacklist);
  const reviews = useFeature(F.reviews);
  const reviewsRead = useReadableFeature(F.reviews);
  const absences = useFeature(F.absences);

  return {
    /** Base key of the whole Staff page (read mode). */
    inPlan: masterRead,
    staff: {
      read: staffView && masterRead,
      create: staffCreate && master,
      edit: staffEdit && master,
      delete: staffDelete && master,
      agency,
      invite: staffEdit && membersCreate && master,
      endLogin: staffEdit && membersDelete && master,
      blacklist: staffEdit && visitorsEdit && blacklist,
      reveal: staffView && contacts,
    },
    help: {
      read: helpView && masterRead,
      create: helpCreate && master,
      edit: helpEdit && master,
      delete: helpDelete && master,
      approve: helpApprove && master,
      link: helpEdit && linking,
      blacklist: helpEdit && visitorsEdit && blacklist,
      absences: helpEdit && absences,
      reveal: helpView && contacts,
    },
    roster: { read: attView && shiftsRead, edit: attEdit && shifts },
    attendance: { read: attView && attRead, edit: attEdit && att, export: attExport && exportOn },
    leave: { read: attView && leaveRead, edit: attEdit && leave },
    verifications: {
      read: (staffView || helpView) && (policeRead || docsRead),
      police,
      docs,
      editStaff: staffEdit,
      editHelp: helpEdit,
    },
    reviews: { read: helpView && reviewsRead, moderate: helpApprove && reviews },
  };
}
export type StaffCaps = ReturnType<typeof useStaffCaps>;

const k = (q: unknown) => JSON.stringify(q ?? null);

export const useStaffList = (q: StaffListQuery) => useLoad(() => staffService.list(q), k(q));
export const useStaffDetail = (id: number | null, reveal = false) =>
  useLoad(() => (id ? staffService.detail(id, reveal) : Promise.resolve(null)), k([id, reveal]));
export const useHelpList = (q: HelpListQuery) => useLoad(() => domesticHelpService.list(q), k(q));
export const useHelpDetail = (id: number | null, reveal = false) =>
  useLoad(() => (id ? domesticHelpService.detail(id, reveal) : Promise.resolve(null)), k([id, reveal]));
export const useReviews = (q: ReviewListQuery) => useLoad(() => domesticHelpService.reviews(q), k(q));
export const useVerifications = (q: VerificationListQuery) =>
  useLoad(() => staffVerificationsService.list(q), k(q));
export const useRoster = (q: ShiftQuery) => useLoad(() => rosterService.list(q), k(q));
export const useShiftTemplates = () => useLoad(() => rosterService.shiftTemplates());
export const useVisits = (q: VisitQuery) => useLoad(() => attendanceService.list(q), k(q));
export const useInsideNow = () => useLoad(() => attendanceService.inside());
export const useAttendanceSummary = (q: SummaryQuery) => useLoad(() => attendanceService.summary(q), k(q));
export const useLeaveList = (q: LeaveQuery) => useLoad(() => leaveService.list(q), k(q));

export const useMyHelp = (q: { unitId?: number; includeEnded?: boolean } = {}) =>
  useLoad(() => meDomesticHelpService.list(q), k(q));
export const useMyHelpDetail = (linkId: number) =>
  useLoad(() => meDomesticHelpService.detail(linkId), linkId);

export const useWorkMe = () => useLoad(() => workStaffService.me());
