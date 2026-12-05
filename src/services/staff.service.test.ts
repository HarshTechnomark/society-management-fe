import { beforeEach, describe, expect, it } from 'vitest';
import { err, mockApi, ok, resetAll } from '@/test/helpers';
import {
  credentialRaw,
  entryRaw,
  gatePersonRaw,
  helpDetailRaw,
  helpRaw,
  leaveRaw,
  myHelpRaw,
  pageOf,
  reviewRaw,
  shiftRaw,
  staffDetailRaw,
  staffRaw,
  summaryRaw,
  verificationRaw,
  visitRaw,
} from '@/test/staffFixtures';
import { gateStaffService as gate, newClientEventId } from './staff.gate';
import { domesticHelpService as help } from './staff.helps';
import { meDomesticHelpService as me } from './staff.me';
import { staffService as staff, staffVerificationsService as ver } from './staff.people';
import {
  DEFAULT_SHIFT_TEMPLATES,
  attendanceService as att,
  leaveService as leave,
  rosterService as roster,
} from './staff.roster';
import { workStaffService as work } from './staff.work';
import { mapHelpDetail, mapLookup, mapMyHelpLink, mapStaff, mapStaffDetail, mapVisit } from './staffMappers';

beforeEach(() => resetAll());

type Api = ReturnType<typeof mockApi>;
const lastUrl = (api: Api) => new URL(String(api.fn.mock.calls.at(-1)?.[0]));
const lastHeaders = (api: Api) =>
  ((api.fn.mock.calls.at(-1)?.[1] as RequestInit).headers ?? {}) as Record<string, string>;
const hasIdem = (api: Api) => Object.keys(lastHeaders(api)).some(h => h.toLowerCase() === 'idempotency-key');

describe('staff mappers', () => {
  it('maps the 8.2 item with login and vendor', () => {
    const s = mapStaff(staffRaw({ vendor: { id: 12, name: 'SecureForce' }, employerType: 'AGENCY' }));
    expect(s).toMatchObject({
      id: 301,
      mobile: '98XXXXX145',
      category: 'PLUMBER',
      vendor: { id: 12, name: 'SecureForce' },
      login: { roleKey: 'maintenance_staff', status: 'ACTIVE' },
      insideNow: true,
      version: 4,
    });
    expect(mapStaff(staffRaw({ login: null })).login).toBeNull();
  });

  it('maps the 8.4 detail: HH:mm shift times, verifications, upcoming shifts and this month', () => {
    const d = mapStaffDetail(staffDetailRaw());
    expect(d.defaultShiftStart).toBe('09:00');
    expect(d.defaultShiftEnd).toBe('18:00');
    expect(d.currentVerifications[0]).toEqual({
      id: 5500,
      verificationType: 'POLICE',
      status: 'VERIFIED',
      expiresOn: '2028-10-10',
    });
    expect(d.upcomingShifts[0]!.startTime).toBe('09:00');
    expect(d.thisMonth!.leaveDays).toBe('1.0');
    expect(
      mapStaffDetail(staffDetailRaw({ status: 'BLACKLISTED', blacklisted: undefined })).blacklisted,
    ).toBe(true);
  });

  it('maps the help detail links (flat schedule, 0/1 switches) and keeps `units` in step', () => {
    const d = mapHelpDetail(helpDetailRaw());
    expect(d.links[0]).toMatchObject({
      linkId: 9101,
      slot1From: '07:30',
      slot2To: '20:00',
      domesticHelpId: 701,
      workDaysMask: 126,
      notifyOnEntry: true,
      notifyOnExit: false,
      absenceAlert: true,
    });
    expect(d.reviews[0]).toMatchObject({ linkId: 9101, ratingStars: 4, reviewStatus: 'PUBLISHED' });
    expect(d.upcomingAbsences[0]).toMatchObject({ id: 7001, reason: 'Village visit', reportedByMe: null });
    expect(d.currentVerifications[0]!.id).toBe(5501);
    expect(d.units).toEqual([{ linkId: 9101, unitId: 101, unitLabel: 'A-1203', status: 'ACTIVE' }]);
    expect(d.recentVisits[0]!.isOfflineCapture).toBe(true);
    expect(d.ratingAvg).toBe('4.33');
  });

  it('maps the resident link with the nested schedule and today state', () => {
    const l = mapMyHelpLink(myHelpRaw());
    expect(l.schedule.workDaysMask).toBe(126);
    expect(l.today?.state).toBe('LEFT');
    expect(l.help.mobile).toBe('9820011221');
    expect(l.myReview).toEqual({ ratingStars: 4, reviewStatus: 'PUBLISHED', reviewText: null });
    expect(mapMyHelpLink(myHelpRaw({ myReview: null, today: null })).myReview).toBeNull();
  });

  it('maps lookups found and not found', () => {
    expect(mapLookup({ found: false })).toEqual({ found: false });
    const f = mapLookup({
      found: true,
      helpId: 701,
      displayName: 'Sunita P.',
      helpType: 'COOK',
      canAdd: false,
      reason: 'ALREADY_LINKED',
    });
    expect(f).toMatchObject({
      found: true,
      helpId: 701,
      canAdd: false,
      reason: 'ALREADY_LINKED',
      ratingAvg: null,
    });
  });

  it('marks voided visits', () => {
    expect(mapVisit(visitRaw()).voided).toBe(false);
    expect(mapVisit(visitRaw({ voided: undefined, voidedAt: '2026-10-30T00:00:00Z' })).voided).toBe(true);
  });
});

describe('staffService (8.2-8.8)', () => {
  it('lists with comma lists, drops empty filters and reads the pagination', async () => {
    const api = mockApi({ 'GET /staff': ok([staffRaw()], 'OK', pageOf(1)) });
    const r = await staff.list({
      status: ['ACTIVE', 'SUSPENDED'],
      category: [],
      q: '',
      hasLogin: false,
      page: 2,
    });
    expect(r.items[0]!.name).toBe('Ramesh Yadav');
    expect(r.pagination?.total).toBe(1);
    const u = lastUrl(api);
    expect(u.searchParams.get('status')).toBe('ACTIVE,SUSPENDED');
    expect(u.searchParams.has('category')).toBe(false);
    expect(u.searchParams.has('q')).toBe(false);
    expect(u.searchParams.get('hasLogin')).toBe('false');
    expect(u.searchParams.get('page')).toBe('2');
  });

  it('creates with an Idempotency-Key', async () => {
    const api = mockApi({ 'POST /staff': ok(staffDetailRaw()) });
    const r = await staff.create({
      name: 'Ramesh Yadav',
      mobile: '9820011145',
      category: 'PLUMBER',
      joiningDate: '2024-06-01',
    });
    expect(r.qrVersion).toBe(1);
    expect(hasIdem(api)).toBe(true);
    expect(api.last('POST', '/staff')!.body).toMatchObject({ category: 'PLUMBER' });
  });

  it('reads the detail, with `reveal=contacts` only when asked', async () => {
    const api = mockApi({ 'GET /staff/301': ok(staffDetailRaw()) });
    await staff.detail(301);
    expect(lastUrl(api).searchParams.has('reveal')).toBe(false);
    await staff.detail(301, true);
    expect(lastUrl(api).searchParams.get('reveal')).toBe('contacts');
  });

  it('sends state actions with version and reads the exit counts', async () => {
    const api = mockApi({
      'POST /staff/301/suspend': ok(staffDetailRaw({ status: 'SUSPENDED', version: 5 })),
      'POST /staff/301/exit': ok({
        cancelledShifts: 3,
        cancelledLeave: 1,
        closedVisit: true,
        loginEnded: false,
      }),
      'DELETE /staff/301': ok(null),
    });
    expect((await staff.suspend(301, { reason: 'Absent a week', version: 4 })).status).toBe('SUSPENDED');
    expect(api.last('POST', '/staff/301/suspend')!.body).toEqual({ reason: 'Absent a week', version: 4 });
    const x = await staff.exit(301, {
      exitDate: '2026-11-30',
      exitReason: 'RESIGNED',
      reason: 'Moved city',
      version: 5,
    });
    expect(x).toMatchObject({ cancelledShifts: 3, cancelledLeave: 1, closedVisit: true, loginEnded: false });
    await staff.remove(301, { reason: 'Duplicate entry', version: 5 });
    expect(api.last('DELETE', '/staff/301')!.body).toEqual({ reason: 'Duplicate entry', version: 5 });
  });

  it('invites a login (Idem), ends it and reads credentials', async () => {
    const api = mockApi({
      'POST /staff/301/login-invite': ok({
        staffId: 301,
        userId: 77,
        invitation: { id: 9, status: 'PENDING', expiresAt: '2026-12-12T00:00:00Z' },
        loginRoleKey: 'maintenance_staff',
      }),
      'POST /staff/301/login-end': ok({ staffId: 301, loginRoleKey: null }),
      'GET /staff/301/credential': ok(credentialRaw({ personType: 'STAFF', personId: 301 })),
      'POST /staff/301/credential/regenerate': ok(credentialRaw({ personType: 'STAFF', qrVersion: 3 })),
    });
    const inv = await staff.inviteLogin(301, { roleKey: 'maintenance_staff', version: 4 });
    expect(hasIdem(api)).toBe(true);
    expect(inv.invitation.status).toBe('PENDING');
    expect(await staff.endLogin(301, { reason: 'Left the job', version: 5 })).toEqual({
      staffId: 301,
      loginRoleKey: null,
    });
    expect((await staff.credential(301)).passcode).toBe('583104');
    expect((await staff.regenerateCredential(301, { passcode: false, qr: true, version: 5 })).qrVersion).toBe(
      3,
    );
  });

  it('blacklists and lifts it', async () => {
    mockApi({
      'POST /staff/301/blacklist': ok({ id: 301, status: 'BLACKLISTED', blacklistEntryId: 44 }),
      'POST /staff/301/unblacklist': ok({ id: 301, status: 'SUSPENDED', blacklistEntryId: null }),
    });
    expect(await staff.blacklist(301, { reason: 'Theft reported', version: 4 })).toEqual({
      id: 301,
      status: 'BLACKLISTED',
      blacklistEntryId: 44,
    });
    expect((await staff.unblacklist(301, { reason: 'Cleared by police', version: 5 })).status).toBe(
      'SUSPENDED',
    );
  });

  it('reads shift templates from settings, else the spec default', async () => {
    mockApi({
      'GET /society/settings': ok([
        { key: 'staff.shiftTemplates', value: [{ name: 'Day', start: '08:00:00', end: '20:00' }] },
      ]),
    });
    expect(await roster.shiftTemplates()).toEqual([{ name: 'Day', start: '08:00', end: '20:00' }]);
    mockApi({ 'GET /society/settings': err(403, 'PERMISSION_DENIED') });
    expect(await roster.shiftTemplates()).toEqual(DEFAULT_SHIFT_TEMPLATES);
  });

  it('surfaces the clash error of 8.3', async () => {
    mockApi({
      'POST /staff': err(409, 'STAFF_MOBILE_EXISTS', [{ field: 'mobile', message: 'exists', staffId: 12 }]),
    });
    await expect(
      staff.create({ name: 'A B', mobile: '9820011145', category: 'OTHER', joiningDate: '2024-06-01' }),
    ).rejects.toMatchObject({ code: 'STAFF_MOBILE_EXISTS' });
  });
});

describe('domesticHelpService (8.9-8.14)', () => {
  it('lists and reads the detail', async () => {
    const api = mockApi({
      'GET /domestic-help': ok([helpRaw()], 'OK', pageOf(1)),
      'GET /domestic-help/701': ok(helpDetailRaw()),
    });
    const r = await help.list({ status: ['PENDING_APPROVAL'], helpType: ['COOK', 'MAID'], unitId: 101 });
    expect(r.items[0]!.units).toHaveLength(2);
    expect(lastUrl(api).searchParams.get('helpType')).toBe('COOK,MAID');
    expect((await help.detail(701)).links).toHaveLength(1);
  });

  it('creates (Idem), approves, rejects and ends a link', async () => {
    const api = mockApi({
      'POST /domestic-help': ok(helpDetailRaw()),
      'POST /domestic-help/701/approve': ok(helpDetailRaw({ status: 'ACTIVE' })),
      'POST /domestic-help/701/reject': ok(helpDetailRaw({ status: 'REJECTED' })),
      'POST /domestic-help/701/links': ok(helpDetailRaw().links[0]),
      'PATCH /domestic-help/links/9101': ok(helpDetailRaw().links[0]),
      'POST /domestic-help/links/9101/end': ok({
        ...helpDetailRaw().links[0],
        status: 'ENDED',
        endReason: 'REMOVED_BY_ADMIN',
      }),
    });
    await help.create({ name: 'Sunita Pawar', helpType: 'COOK' });
    expect(hasIdem(api)).toBe(true);
    expect((await help.approve(701, { version: 6 })).status).toBe('ACTIVE');
    expect((await help.reject(701, { reason: 'Not known', version: 6 })).status).toBe('REJECTED');
    await help.addLink(701, { unitId: 117, slot1From: '07:30', slot1To: '09:00' });
    expect(hasIdem(api)).toBe(true);
    await help.updateLink(9101, { notifyOnExit: true, version: 3 });
    expect(api.last('PATCH', '/domestic-help/links/9101')!.body).toEqual({ notifyOnExit: true, version: 3 });
    const ended = await help.endLink(9101, { reason: 'Left the flat', version: 3 });
    expect(ended).toMatchObject({ status: 'ENDED', endReason: 'REMOVED_BY_ADMIN' });
  });

  it('records absences (Idem) and moderates reviews', async () => {
    const api = mockApi({
      'POST /domestic-help/701/absences': ok({
        id: 7001,
        domesticHelpId: 701,
        fromDate: '2026-11-01',
        toDate: '2026-11-03',
        leaveStatus: 'APPROVED',
      }),
      'GET /domestic-help/reviews': ok([reviewRaw()], 'OK', pageOf(1)),
      'POST /domestic-help/reviews/9101/hide': ok(
        reviewRaw({ reviewStatus: 'HIDDEN', reviewModerationNote: 'Rude' }),
      ),
    });
    const a = await help.addAbsence(701, { fromDate: '2026-11-01', toDate: '2026-11-03' });
    expect(hasIdem(api)).toBe(true);
    expect(a.leaveStatus).toBe('APPROVED');
    const rv = await help.reviews({ reviewStatus: 'PENDING' });
    expect(rv.items[0]!.unitLabel).toBe('A-1203');
    expect((await help.hideReview(9101, { note: 'Rude words', version: 3 })).reviewStatus).toBe('HIDDEN');
  });
});

describe('verifications, roster, attendance, leave (8.15-8.18)', () => {
  it('lists verifications and reads a document URL', async () => {
    const api = mockApi({
      'GET /staff/verifications': ok([verificationRaw()], 'OK', pageOf(1)),
      'GET /staff/verifications/5501/document-url': ok({
        url: 'https://files.test/9902',
        expiresAt: '2026-12-05T10:05:00Z',
      }),
      'POST /staff/verifications': ok(verificationRaw({ status: 'SUBMITTED' })),
    });
    const r = await ver.list({ status: ['VERIFIED', 'EXPIRED'], expiringWithinDays: 30, current: true });
    expect(r.items[0]!.policeStation).toBe('Baner Police Station');
    expect(lastUrl(api).searchParams.get('status')).toBe('VERIFIED,EXPIRED');
    expect((await ver.documentUrl(5501, 'back')).url).toBe('https://files.test/9902');
    expect(lastUrl(api).searchParams.get('which')).toBe('back');
    await ver.create({
      personType: 'HELP',
      personId: 701,
      verificationType: 'POLICE',
      status: 'SUBMITTED',
      submittedOn: '2026-09-02',
    });
    expect(hasIdem(api)).toBe(true);
  });

  it('reads the roster (no pagination), creates, generates and publishes', async () => {
    const api = mockApi({
      'GET /staff/shifts': ok({ items: [shiftRaw()] }),
      'POST /staff/shifts': ok({ created: 1, items: [shiftRaw({ status: 'DRAFT', attendance: null })] }),
      'POST /staff/shifts/generate': ok({
        created: 12,
        skipped: { weeklyOff: 3, onLeave: 1, existing: 2, holiday: 0, noDefault: 1 },
      }),
      'POST /staff/shifts/publish': ok({ published: 12 }),
      'POST /staff/shifts/4401/cancel': ok(shiftRaw({ status: 'CANCELLED' })),
    });
    const list = await roster.list({
      fromDate: '2026-11-02',
      toDate: '2026-11-08',
      status: ['DRAFT', 'PUBLISHED'],
    });
    expect(list[0]!.attendance).toBe('LATE');
    expect(lastUrl(api).searchParams.get('status')).toBe('DRAFT,PUBLISHED');
    const c = await roster.create([
      { staffId: 301, dutyDate: '2026-11-02', shiftName: 'General', startTime: '09:00', endTime: '18:00' },
    ]);
    expect(hasIdem(api)).toBe(true);
    expect(api.last('POST', '/staff/shifts')!.body).toMatchObject({ publish: false });
    expect(c.items[0]!.attendance).toBeNull();
    expect((await roster.generate({ fromDate: '2026-11-02', toDate: '2026-11-08' })).skipped.weeklyOff).toBe(
      3,
    );
    expect(await roster.publish({ fromDate: '2026-11-02', toDate: '2026-11-08' })).toEqual({ published: 12 });
    expect((await roster.cancel(4401, { reason: 'Not needed', version: 2 })).status).toBe('CANCELLED');
  });

  it('reads visits, inside now, the summary and starts an export', async () => {
    const api = mockApi({
      'GET /staff/attendance': ok([visitRaw()], 'OK', pageOf(1)),
      'GET /staff/attendance/inside': ok({
        staff: [{ personId: 301, name: 'Ramesh Yadav', label: 'PLUMBER', inAt: 'x' }],
        help: [{ personId: 701, name: 'Sunita Pawar', label: 'COOK', inAt: 'y', units: ['A-1203'] }],
      }),
      'GET /staff/attendance/summary': ok(summaryRaw()),
      'POST /staff/attendance/exports': ok({ jobId: 'job-1' }),
      'POST /staff/attendance/visits/88012/void': ok(visitRaw({ voided: true })),
    });
    const v = await att.list({ fromDate: '2026-10-01', toDate: '2026-10-31', missingExit: true });
    expect(v.items[0]).toMatchObject({ workedMinutes: 516, lateMinutes: 25, shift: { startTime: '09:00' } });
    expect(lastUrl(api).searchParams.get('missingExit')).toBe('true');
    const ins = await att.inside();
    expect(ins.staff[0]!.personType).toBe('STAFF');
    expect(ins.help[0]!.units).toEqual(['A-1203']);
    const s = await att.summary({ month: '2026-10' });
    expect(s.items[0]!.workedMinutes).toBe(11135);
    expect(s.totals.scheduledShifts).toBe(26);
    expect(await att.export({ month: '2026-10', format: 'XLSX' })).toEqual({ jobId: 'job-1' });
    expect(hasIdem(api)).toBe(true);
    expect((await att.voidVisit(88012, { reason: 'Wrong person', version: 2 })).voided).toBe(true);
  });

  it('lists, creates (Idem) and decides leave', async () => {
    const api = mockApi({
      'GET /staff/leave': ok([leaveRaw()], 'OK', pageOf(1)),
      'POST /staff/leave': ok(leaveRaw({ leaveStatus: 'APPROVED' })),
      'POST /staff/leave/6101/reject': ok(
        leaveRaw({ leaveStatus: 'REJECTED', decisionNote: 'Short staffed' }),
      ),
    });
    const l = await leave.list({ leaveStatus: ['PENDING'], personType: 'STAFF' });
    expect(l.items[0]).toMatchObject({ leaveDays: '2.0', affectedShifts: 2, requestedByUserId: 9301, staffUserId: 9301 });
    await leave.create({
      staffId: 301,
      leaveType: 'SICK',
      fromDate: '2026-11-05',
      toDate: '2026-11-05',
      approveNow: true,
    });
    expect(hasIdem(api)).toBe(true);
    expect((await leave.reject(6101, { note: 'Short staffed', version: 1 })).leaveStatus).toBe('REJECTED');
  });
});

describe('resident, gate and work (8.19-8.25)', () => {
  it('lists my help, looks up, adds (Idem) and reviews', async () => {
    const api = mockApi({
      'GET /me/domestic-help': ok({ items: [myHelpRaw()] }),
      'POST /me/domestic-help/lookup': ok({ found: false }),
      'POST /me/domestic-help': ok({ ...myHelpRaw({ status: 'PENDING_APPROVAL' }), pendingApproval: true }),
      'PUT /me/domestic-help/links/9101/review': ok({
        linkId: 9101,
        ratingStars: 5,
        reviewText: null,
        reviewStatus: 'PUBLISHED',
      }),
      'DELETE /me/domestic-help/absences/7001': ok(null),
      'GET /me/domestic-help/links/9101/visits': ok({
        items: [{ inAt: 'a', outAt: null, missingExit: true, isOfflineCapture: false }],
      }),
    });
    expect((await me.list({ includeEnded: true }))[0]!.today?.state).toBe('LEFT');
    expect(lastUrl(api).searchParams.get('includeEnded')).toBe('true');
    expect(await me.lookup('9820011221')).toEqual({ found: false });
    const added = await me.add({
      unitId: 101,
      newHelp: { name: 'Sunita Pawar', helpType: 'COOK' },
      slot1From: '07:30',
      slot1To: '09:00',
    });
    expect(hasIdem(api)).toBe(true);
    expect(added.pendingApproval).toBe(true);
    expect((await me.review(9101, { ratingStars: 5 })).reviewStatus).toBe('PUBLISHED');
    await me.cancelAbsence(7001);
    const visits = await me.visits(9101, { fromDate: '2026-10-01', toDate: '2026-10-30' });
    expect(visits[0]!.missingExit).toBe(true);
  });

  it('looks up at the gate and records an entry by clientEventId without an Idempotency-Key', async () => {
    const api = mockApi({
      'POST /gate/staff/lookup': ok(gatePersonRaw({ canEnter: false, blockReason: 'BLACKLISTED' })),
      'GET /gate/staff/search': ok({ items: [gatePersonRaw()] }),
      'POST /gate/staff/entries': ok(entryRaw({ replayed: true })),
      'GET /gate/staff/checkin-code': ok({
        payload: 'SAA1.1.29844213.Xk3v',
        expiresAt: '2026-12-05T10:01:40Z',
      }),
    });
    const p = await gate.lookup({ passcode: '583104' });
    expect(p).toMatchObject({ canEnter: false, blockReason: 'BLACKLISTED', units: ['A-1203', 'B-0402'] });
    expect((await gate.search(' Sun ', 'HELP'))[0]!.todaySchedule[0]).toEqual({
      unitLabel: 'A-1203',
      from: '07:30',
      to: '09:00',
    });
    expect(lastUrl(api).searchParams.get('q')).toBe('Sun');
    const id = newClientEventId();
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    const e = await gate.entry({
      clientEventId: id,
      personType: 'HELP',
      personId: 701,
      method: 'GUARD_PASSCODE',
      direction: 'IN',
    });
    expect(e.replayed).toBe(true);
    expect(hasIdem(api)).toBe(false);
    expect((await gate.checkinCode()).payload).toBe('SAA1.1.29844213.Xk3v');
  });

  it('reads the work app card, attendance month and leave', async () => {
    mockApi({
      'GET /work/staff/me': ok({
        staffId: 301,
        name: 'Ramesh Yadav',
        category: 'PLUMBER',
        status: 'ACTIVE',
        employerType: 'SOCIETY',
        todayShifts: [shiftRaw()],
        insideNow: false,
        selfCheckInEnabled: true,
      }),
      'GET /work/staff/attendance': ok({ visits: [visitRaw()], summary: summaryRaw().items[0] }),
      'GET /work/staff/leave': ok([leaveRaw()], 'OK', pageOf(1)),
      'POST /work/staff/attendance': ok(entryRaw({ personType: 'STAFF', personId: 301 })),
    });
    const w = await work.me();
    expect(w.todayShifts[0]!.shiftName).toBe('General');
    expect(w.selfCheckInEnabled).toBe(true);
    const a = await work.attendance('2026-10');
    expect(a.month).toBe('2026-10');
    expect(a.summary!.presentShifts).toBe(23);
    expect((await work.leave()).items[0]!.leaveStatus).toBe('PENDING');
    expect(
      (await work.checkIn({ clientEventId: newClientEventId(), direction: 'IN', checkinCode: 'SAA1' }))
        .personId,
    ).toBe(301);
  });
});
