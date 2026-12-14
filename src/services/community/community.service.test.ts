import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/lib/apiClient';
import { err, mockApi, ok, resetAll } from '@/test/helpers';
import {
  commentRaw,
  configRaw,
  cursorOf,
  eventRaw,
  groupRaw,
  listingRaw,
  lostFoundRaw,
  memberRaw,
  pageOf,
  pendingRaw,
  postRaw,
  reportGroupRaw,
  sanctionRaw,
  summaryRaw,
} from '@/test/communityFixtures';
import { communityAdminService, communityConfigService, communitySettingsService } from './admin.service';
import { banEndsAt, communityErrorText, isWriteBlocked } from './errors';
import { eventsService } from './events.service';
import { commentsService, moderationService, postsService, safetyService } from './feed.service';
import { groupsService } from './groups.service';
import { listingsService } from './listings.service';
import { lostFoundService } from './lostFound.service';
import {
  mapComment,
  mapCursor,
  mapMember,
  mapConfig,
  mapEvent,
  mapGroup,
  mapListing,
  mapLostFound,
  mapPage,
  mapPost,
  mapSanction,
  pendingTotal,
  settingsFromRows,
} from './mappers';

type Api = ReturnType<typeof mockApi>;
const headers = (api: Api, i = -1) =>
  ((api.fn.mock.calls.at(i)?.[1] as RequestInit).headers ?? {}) as Record<string, string>;
const url = (api: Api, i = -1) => new URL(String(api.fn.mock.calls.at(i)?.[0]));

beforeEach(() => resetAll());

describe('community mappers (spec 8)', () => {
  it('maps the config with defaults for a missing block', () => {
    const c = mapConfig(
      configRaw({ writeBlockedReason: 'POSTING_RESTRICTED', banEndsAt: '2026-12-30T00:00:00Z' }),
    );
    expect(c.writeBlockedReason).toBe('POSTING_RESTRICTED');
    expect(c.limits.postPhotosMax).toBe(6);
    expect(c.unitIds).toEqual([41]);
    const bare = mapConfig({ canWrite: 1, writeBlockedReason: 'WHAT' });
    expect(bare.canWrite).toBe(true);
    expect(bare.writeBlockedReason).toBeNull();
    expect(bare.limits).toEqual({
      postBodyMax: 2000,
      commentBodyMax: 1000,
      postPhotosMax: 6,
      listingPhotosMax: 5,
      lostFoundPhotosMax: 3,
      listingExpiryDays: 30,
    });
    expect(bare.showFlatLabel).toBe(true);
  });

  it('maps a post, keeping the admin-only fields only when sent', () => {
    const p = mapPost(postRaw());
    expect(p).toMatchObject({
      id: 5012,
      category: 'RECOMMENDATION',
      filterFlags: ['PHONE_MASKED'],
      myReaction: 'LIKE',
      author: { displayName: 'Priya S.', unitLabel: 'B-1204', isMe: false, former: false },
    });
    expect(p.photos[0]).toEqual({
      fileId: 881,
      url: 'https://files.example/881',
      expiresAt: expect.any(String),
    });
    expect('openReportCount' in p).toBe(false);
    const admin = mapPost(postRaw({ openReportCount: '2', statusReason: 'REPORTS', held: 1, category: 'x' }));
    expect(admin.openReportCount).toBe(2);
    expect(admin.held).toBe(true);
    expect(admin.category).toBe('GENERAL');
  });

  it('maps comments with replies and the removed parent stub', () => {
    const c = mapComment(
      commentRaw({ replies: [commentRaw({ id: 9002, parentCommentId: 9001 })], replyCount: 1 }),
    );
    expect(c.replies[0].parentCommentId).toBe(9001);
    const removed = mapComment({ id: 1, removed: true });
    expect(removed).toMatchObject({ id: 1, removed: true, status: 'REMOVED', author: null, replies: [] });
  });

  it('maps events with venue, fee and my RSVP in paise', () => {
    const e = mapEvent(
      eventRaw({ rsvpSummary: { goingHeads: 62, goingRsvps: 40, maybe: 5, waitlistedRsvps: 0 } }),
    );
    expect(e.venue).toMatchObject({ type: 'BOOKING', amenityName: 'Clubhouse', bookingStatus: 'CONFIRMED' });
    expect(e.fee).toEqual({ mode: 'PER_HEAD', perHeadPaise: 25000, dueDate: '2026-12-19', collection: null });
    expect(e.myRsvp).toMatchObject({ status: 'GOING', headCount: 2, feePaise: 50000 });
    expect(e.rsvpSummary?.goingHeads).toBe(62);
    expect(mapEvent(eventRaw({ myRsvp: null, capacity: null })).capacity).toBeNull();
  });

  it('maps listings, groups and lost and found items', () => {
    const l = mapListing(listingRaw({ listingType: 'FREE', pricePaise: null, itemCondition: null }));
    expect(l).toMatchObject({
      listingType: 'FREE',
      pricePaise: null,
      itemCondition: null,
      contactMode: 'FLAT_LABEL',
    });
    const g = mapGroup(groupRaw({ myMembership: null }));
    expect(g).toMatchObject({ joinPolicy: 'CLOSED', memberCount: 23, myMembership: null });
    const i = mapLostFound(lostFoundRaw({ counterparty: { displayName: 'Arjun M.', unitLabel: 'A-302' } }));
    expect(i.counterparty?.displayName).toBe('Arjun M.');
    expect(i.heldAtDesk).toBe(true);
  });

  it('reads the spec list forms (D1) and the decided always-present fields', () => {
    const p = mapPage(pageOf([postRaw()], { total: 9, page: 2 }), mapPost);
    expect(p).toMatchObject({ page: 2, limit: 20, total: 9 });
    expect(p.items[0].eventId).toBeNull();
    expect(mapCursor(cursorOf([postRaw()], 'c1'), mapPost)).toMatchObject({ nextCursor: 'c1' });
    expect(mapSanction(sanctionRaw()).issuedBy).toBe('Rajesh K.');
    const e = mapEvent(
      eventRaw({ attendees: [{ displayName: 'Priya S.', unitLabel: 'A-101' }], reviewNote: 'Too late' }),
    );
    expect(e.attendees).toEqual([{ displayName: 'Priya S.', unitLabel: 'A-101' }]);
    expect(e.reviewNote).toBe('Too late');
    expect(mapEvent(eventRaw()).attendees).toBeNull();
    expect(mapGroup(groupRaw()).reviewNote).toBeNull();
    const lf = mapLostFound(lostFoundRaw({ claimMessage: 'Mine, blue tag' }));
    expect(lf).toMatchObject({ claimMessage: 'Mine, blue tag', locationNodeId: 12 });
    expect(mapMember(memberRaw())).toMatchObject({ notifyMuted: null, version: 2, userId: null });
    expect(
      mapConfig(configRaw({ writeBlockedReason: 'NO_PERMISSION', canWrite: false })).writeBlockedReason,
    ).toBe('NO_PERMISSION');
  });

  it('turns community settings rows into one object with defaults', () => {
    const s = settingsFromRows([
      { key: 'community.postApprovalMode', value: 'ALL' },
      { key: 'community.blockedWords', value: '["badword","spamword"]' },
      { key: 'community.autoHideReportUnits', value: '5' },
      { key: 'community.tenantsCanPost', value: 0 },
      { key: 'other.key', value: 1 },
    ] as never);
    expect(s).toMatchObject({
      postApprovalMode: 'ALL',
      blockedWords: ['badword', 'spamword'],
      autoHideReportUnits: 5,
      tenantsCanPost: false,
      familyCanPost: true,
      eventChargeHeadKey: null,
    });
    expect(pendingTotal({ ...summaryRaw(), pendingPosts: 2 } as never)).toBe(5);
  });
});

describe('feed and moderation services', () => {
  it('lists the feed with a cursor and creates a post with an Idempotency-Key', async () => {
    const api = mockApi({
      'GET /community/posts': ok(cursorOf([postRaw()], 'abc')),
      'POST /community/posts': ok({ ...postRaw({ status: 'PENDING_REVIEW' }), held: true }),
    });
    const page = await postsService.list({ scope: 'FEED', category: 'SAFETY_ALERT', q: '' });
    expect(page.nextCursor).toBe('abc');
    expect(url(api).searchParams.get('category')).toBe('SAFETY_ALERT');
    expect(url(api).searchParams.has('q')).toBe(false);
    const created = await postsService.create({ body: 'Hello', photoFileIds: [1] });
    expect(created.held).toBe(true);
    expect(headers(api)['Idempotency-Key']).toBeTruthy();
    expect(api.last('POST', '/community/posts')!.body).toEqual({ body: 'Hello', photoFileIds: [1] });
  });

  it('reacts with PUT, comments with a key, reports with a key and blocks', async () => {
    const api = mockApi({
      'PUT /community/posts/5012/reaction': ok({ reactionCount: 8, myReaction: 'LOVE' }),
      'DELETE /community/posts/5012/reaction': ok({ reactionCount: 7, myReaction: null }),
      'POST /community/posts/5012/comments': ok(commentRaw()),
      'POST /community/reports': ok({
        id: 301,
        targetType: 'POST',
        targetId: 5012,
        status: 'OPEN',
        targetHidden: false,
      }),
      'PUT /community/blocks/412': ok({ blocked: true }),
      'GET /community/blocks': ok({
        items: [{ userId: 412, displayName: 'Priya S.', unitLabel: 'B-1204', blockedAt: null }],
      }),
    });
    expect(await postsService.react(5012, 'LOVE')).toEqual({ reactionCount: 8, myReaction: 'LOVE' });
    expect(headers(api)['Idempotency-Key']).toBeUndefined();
    expect((await postsService.unreact(5012)).myReaction).toBeNull();
    await commentsService.create(5012, { body: 'Thanks', parentCommentId: 9000 });
    expect(headers(api)['Idempotency-Key']).toBeTruthy();
    const r = await safetyService.report({ targetType: 'POST', targetId: 5012, reasonCode: 'SPAM' });
    expect(r.status).toBe('OPEN');
    expect(headers(api)['Idempotency-Key']).toBeTruthy();
    expect(await safetyService.block(412)).toEqual({ blocked: true });
    expect((await safetyService.blocks())[0].userId).toBe(412);
  });

  it('runs moderation actions on the spec path and pages the queue', async () => {
    const api = mockApi({
      'POST /community/moderation/posts/5012/remove': ok({
        targetType: 'posts',
        id: 5012,
        status: 'REMOVED',
        version: 4,
      }),
      'POST /community/moderation/comments/9001/hide': ok({
        targetType: 'comments',
        id: 9001,
        status: 'HIDDEN',
      }),
      'GET /community/moderation/reports': ok(pageOf([reportGroupRaw()])),
      'GET /community/moderation/pending': ok(pageOf([pendingRaw()])),
      'POST /community/moderation/sanctions': ok(sanctionRaw()),
      'POST /community/moderation/sanctions/77/lift': ok(sanctionRaw({ status: 'LIFTED' })),
      'POST /community/moderation/reports/dismiss': ok({ dismissed: 3, targetStatus: 'PUBLISHED' }),
    });
    const r = await moderationService.act('posts', 5012, 'remove', { note: 'Spam advert', version: 3 });
    expect(r).toEqual({ targetType: 'posts', id: 5012, status: 'REMOVED', version: 4 });
    expect(api.last('POST', '/community/moderation/posts/5012/remove')!.body).toEqual({
      note: 'Spam advert',
      version: 3,
    });
    expect((await moderationService.act('comments', 9001, 'hide')).version).toBeNull();
    const reports = await moderationService.reports({ sortBy: 'reportCount' });
    expect(reports.items[0].reasons).toEqual({ SPAM: 2, SCAM: 1 });
    expect((await moderationService.pending()).items[0].actionPath).toBe('/community/events/221/approve');
    await moderationService.sanction({
      userId: 412,
      sanctionType: 'POSTING_BAN',
      reasonCode: 'SPAM',
      note: 'Repeated ads',
      endsAt: null,
    });
    expect(headers(api)['Idempotency-Key']).toBeTruthy();
    expect((await moderationService.lift(77, 'Apologised')).status).toBe('LIFTED');
    expect(await moderationService.dismiss({ targetType: 'POST', targetId: 5012 })).toEqual({
      dismissed: 3,
      targetStatus: 'PUBLISHED',
    });
  });
});

describe('events, listings, groups and lost and found services', () => {
  it('RSVPs with PUT and an Idempotency-Key, and moves an event through its states', async () => {
    const api = mockApi({
      'GET /community/events': ok(pageOf([eventRaw()])),
      'PUT /community/events/220/rsvp': ok({
        eventId: 220,
        status: 'WAITLISTED',
        guestCount: 1,
        headCount: 2,
        feeState: 'NONE',
        feePaise: 0,
        invoiceId: null,
        waitlistPosition: 3,
        confirmedHeadCount: 100,
        seatsLeft: 0,
      }),
      'POST /community/events/220/cancel': ok(eventRaw({ status: 'CANCELLED' })),
      'POST /community/events': ok(eventRaw({ status: 'DRAFT' })),
    });
    await eventsService.list({ view: 'UPCOMING' });
    expect(url(api).searchParams.get('view')).toBe('UPCOMING');
    const r = await eventsService.rsvp(220, { status: 'GOING', guestCount: 1 });
    expect(r).toMatchObject({ status: 'WAITLISTED', waitlistPosition: 3 });
    expect((api.fn.mock.calls.at(-1)?.[1] as RequestInit).method).toBe('PUT');
    expect(headers(api)['Idempotency-Key']).toBeTruthy();
    expect((await eventsService.cancel(220, 3, 'Rain forecast')).status).toBe('CANCELLED');
    expect(api.last('POST', '/community/events/220/cancel')!.body).toEqual({
      version: 3,
      reason: 'Rain forecast',
    });
    await eventsService.create({
      title: 'Yoga',
      category: 'WELLNESS',
      startAt: '2026-12-20T01:00:00Z',
      endAt: '2026-12-20T02:00:00Z',
      venueType: 'CUSTOM',
      venueText: 'Terrace',
    });
    expect(headers(api)['Idempotency-Key']).toBeTruthy();
  });

  it('listings: interest with a key, renew and mark sold without one', async () => {
    const api = mockApi({
      'POST /community/listings/4410/interest': ok({ sent: true }),
      'POST /community/listings/4410/renew': ok(listingRaw({ renewCount: 1 })),
      'POST /community/listings/4410/mark-sold': ok(listingRaw({ status: 'SOLD' })),
    });
    expect(await listingsService.interest(4410, { message: 'Is it available?' })).toEqual({ sent: true });
    expect(headers(api)['Idempotency-Key']).toBeTruthy();
    expect((await listingsService.renew(4410, 1)).renewCount).toBe(1);
    expect(headers(api)['Idempotency-Key']).toBeUndefined();
    expect((await listingsService.markSold(4410, 2)).status).toBe('SOLD');
    expect(api.last('POST', '/community/listings/4410/mark-sold')!.body).toEqual({ version: 2 });
  });

  it('groups: join, set role and mute as separate bodies', async () => {
    const api = mockApi({
      'POST /community/groups/18/join': ok({ membership: { id: 91, status: 'PENDING', role: 'MEMBER' } }),
      'PATCH /community/groups/18/members/90': ok({ id: 90, role: 'ADMIN', status: 'ACTIVE', version: 2 }),
      'POST /community/groups': ok(groupRaw({ status: 'PENDING_REVIEW' })),
      'POST /community/groups/18/members/91/approve': ok(memberRaw({ id: 91 })),
      'POST /community/groups/18/members/91/remove': ok(memberRaw({ id: 91, status: 'REMOVED' })),
      'POST /community/groups/18/leave': ok({ membership: { id: 90, status: 'LEFT', role: 'MEMBER' } }),
    });
    expect((await groupsService.join(18, { message: 'Hi' })).membership.status).toBe('PENDING');
    await groupsService.setRole(18, 90, 1, 'ADMIN');
    expect(api.last('PATCH', '/community/groups/18/members/90')!.body).toEqual({ version: 1, role: 'ADMIN' });
    await groupsService.setMuted(18, 90, 2, true);
    expect(api.last('PATCH', '/community/groups/18/members/90')!.body).toEqual({
      version: 2,
      notifyMuted: true,
    });
    expect((await groupsService.create({ name: 'Runners', category: 'SPORTS' })).status).toBe(
      'PENDING_REVIEW',
    );
    expect(headers(api)['Idempotency-Key']).toBeTruthy();
    await groupsService.approveMember(18, 91, 1);
    expect(api.last('POST', '/community/groups/18/members/91/approve')!.body).toEqual({ version: 1 });
    await groupsService.removeMember(18, 91, 2, 'Posting spam');
    expect(api.last('POST', '/community/groups/18/members/91/remove')!.body).toEqual({
      version: 2,
      reason: 'Posting spam',
    });
    expect((await groupsService.leave(18)).membership.status).toBe('LEFT');
  });

  it('lost and found: claim with a key, accept and reject with version', async () => {
    const api = mockApi({
      'POST /community/lost-found/640/claim': ok(lostFoundRaw({ status: 'CLAIM_PENDING' })),
      'POST /community/lost-found/640/claim/reject': ok(lostFoundRaw()),
      'GET /community/lost-found': ok(pageOf([lostFoundRaw()])),
    });
    expect((await lostFoundService.list({ heldAtDesk: true, kind: 'FOUND' })).items[0].heldAtDesk).toBe(true);
    expect(url(api).searchParams.get('heldAtDesk')).toBe('true');
    expect((await lostFoundService.claim(640, { message: 'These are my keys' })).status).toBe(
      'CLAIM_PENDING',
    );
    expect(headers(api)['Idempotency-Key']).toBeTruthy();
    await lostFoundService.reject(640, 2);
    expect(api.last('POST', '/community/lost-found/640/claim/reject')!.body).toEqual({ version: 2 });
  });

  it('config, summary and settings', async () => {
    const api = mockApi({
      'GET /community/config': ok(configRaw({ isModerator: true })),
      'GET /community/admin/summary': ok(summaryRaw()),
      'GET /society/settings': ok([{ key: 'community.listingExpiryDays', value: 45, version: 1 }]),
      'PATCH /society/settings': ok([{ key: 'community.listingExpiryDays', value: 60, version: 2 }]),
    });
    expect((await communityConfigService.get()).isModerator).toBe(true);
    expect((await communityAdminService.summary()).openReportTargets).toBe(4);
    expect((await communitySettingsService.get()).listingExpiryDays).toBe(45);
    expect(url(api).searchParams.get('namespace')).toBe('community');
    await communitySettingsService.save([{ key: 'community.listingExpiryDays', value: 60, version: 1 }]);
    expect(api.last('PATCH', '/society/settings')!.body).toEqual({
      changes: [{ key: 'community.listingExpiryDays', value: 60, version: 1 }],
    });
  });
});

describe('community error texts (spec 12)', () => {
  it('maps module codes, the ban end and falls back for plan and suspension', async () => {
    mockApi({
      'POST /community/posts': err(403, 'COMMUNITY_POSTING_RESTRICTED', [
        { field: 'endsAt', message: '', endsAt: '2026-12-30T18:29:59.999Z' },
      ]),
      'POST /community/listings': err(402, 'FEATURE_NOT_IN_PLAN'),
      'POST /community/reports': err(403, 'COMMUNITY_NO_UNIT'),
      'POST /community/groups': err(423, 'SOCIETY_SUSPENDED'),
    });
    const ban = await postsService.create({ body: 'x' }).catch(e => e);
    expect(ban).toBeInstanceOf(ApiError);
    expect(banEndsAt(ban)).toBe('2026-12-30T18:29:59.999Z');
    expect(communityErrorText(ban)).toMatch(/^You cannot post until /);
    expect(isWriteBlocked(ban)).toBe(true);
    const plan = await listingsService
      .create({ listingType: 'SELL', category: 'BOOKS', title: 'Books' })
      .catch(e => e);
    expect(communityErrorText(plan)).toBe("This is not part of your society's plan.");
    const noUnit = await safetyService
      .report({ targetType: 'USER', targetId: 1, reasonCode: 'OTHER' })
      .catch(e => e);
    expect(communityErrorText(noUnit)).toBe('Posting needs a flat linked to your account.');
    const suspended = await groupsService.create({ name: 'Runners', category: 'SPORTS' }).catch(e => e);
    expect(communityErrorText(suspended)).not.toBe('');
    expect(isWriteBlocked(suspended)).toBe(false);
    expect(
      communityErrorText(
        new ApiError(403, 'COMMUNITY_POSTING_RESTRICTED', 'm', [
          { field: 'endsAt', message: 'Posting is restricted until a moderator lifts it', endsAt: null },
        ]),
      ),
    ).toBe('You cannot post until the committee lifts the restriction.');
  });

  it('suspension calls the 423 hook', async () => {
    const suspended = vi.fn();
    const { configureApiClient } = await import('@/lib/apiClient');
    configureApiClient({ suspended });
    mockApi({ 'PUT /community/events/220/rsvp': err(423, 'SOCIETY_SUSPENDED') });
    await eventsService.rsvp(220, { status: 'GOING' }).catch(() => null);
    expect(suspended).toHaveBeenCalled();
  });
});
