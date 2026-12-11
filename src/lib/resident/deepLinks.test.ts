import { describe, expect, it } from 'vitest';
import { qrKind, resolveDeepLink } from './deepLinks';

const href = (l: string | null) => resolveDeepLink(l).href;

describe('deep link router (spec 25 section 11.14)', () => {
  it.each([
    ['/pay/receipts/9', '/resident/pay/receipts/9'],
    ['/pay/status/77', '/resident/pay/status/77'],
    ['/pay', '/resident/pay'],
    ['/pay/invoices/5', '/resident/pay/invoices/5'],
    ['/pay/collections/41', '/resident/pay/collections/41'],
    ['/visitors/approval/9012', '/resident/visitors/approval/9012'],
    ['/visitors/passes/3', '/resident/visitors/passes/3'],
    ['/visitors/deliveries', '/resident/visitors/deliveries'],
    ['/help/tickets/508', '/resident/help/tickets/508'],
    ['/help/issues/508', '/resident/help/issues/508'],
    ['/help/sos/4', '/resident/help/sos/4'],
    ['/emergency/6', '/resident/emergency/6'],
    ['/community/notices/311', '/resident/community/notices/311'],
    ['/community/polls/5', '/resident/community/polls/5'],
    ['/community/elections/5', '/resident/community/elections/5'],
    ['/community/meetings/5', '/resident/community/meetings/5'],
    ['/community/bookings/5', '/resident/community/bookings/5'],
    ['/approvals/7', '/resident/help/requests/7'],
    ['/inbox', '/resident/inbox'],
    ['/q/AB12CD34EF56', '/resident/q/AB12CD34EF56'],
    ['/profile/privacy', '/resident/profile/privacy'],
    ['/community/documents?doc=44', '/resident/community/documents?doc=44'],
    ['/community/amenities/3', '/resident/community/amenities/3'],
    ['/profile/install', '/resident/profile/install'],
  ])('opens %s at %s', (link, target) => {
    expect(href(link)).toBe(target);
    expect(resolveDeepLink(link).known).toBe(true);
  });

  it.each([
    // module 16, 17, 18 and 09 templates in the backend
    ['/notices/12', '/resident/community/notices/12'],
    ['/surveys/3', '/resident/community/surveys/3'],
    ['/resident/emergency-alert?id=41', '/resident/emergency/41'],
    ['/emergency', '/resident/emergency/active'],
    ['/visitors/9021', '/resident/visitors/approval/9021'],
    ['/deliveries', '/resident/visitors/deliveries'],
    ['/sos/77', '/resident/help/sos/77'],
    ['/amenities/bookings/9001', '/resident/community/bookings/9001'],
    ['/me/parking', '/resident/profile/parking'],
    ['/me/parking/draws/D-2026-1', '/resident/profile/parking/draws/D-2026-1'],
    ['/me/daily-help', '/resident/visitors/help'],
    ['/me/violations/7', '/resident/community/violations/7'],
    ['/me/polls/5', '/resident/community/polls/5'],
    ['/me/elections/6', '/resident/community/elections/6'],
    ['/me/meetings/8', '/resident/community/meetings/8'],
    ['/q/PKS/2026-27/000045', '/resident/q/PKS%2F2026-27%2F000045'],
    ['/q/PKS%2F2026-27%2F000045', '/resident/q/PKS%2F2026-27%2F000045'],
    ['/approvals?id=31', '/resident/help/requests/31'],
    ['/me/household/join-requests', '/resident/profile/home/join-requests'],
    ['/me/move-requests', '/resident/profile/requests/move'],
    ['/home', '/resident/profile/home'],
    ['/committee', '/resident/community/committee'],
    ['/settings/notifications', '/resident/profile/notifications'],
    ['/me/certificates/530', '/resident/community/certificates/530'],
    ['/me/documents', '/resident/profile/documents'],
    // old resident paths
    ['/resident/bills/5', '/resident/pay/invoices/5'],
    ['/resident/pay/collections/5', '/resident/pay/collections/5'],
    ['/bills/statement/312', '/resident/pay/statement?unitId=312'],
  ])('maps the module link %s to %s', (link, target) => {
    expect(href(link)).toBe(target);
  });

  it('reads ?s= and ?u= and keeps other query keys for the screen', () => {
    expect(resolveDeepLink('/visitors/approval/9?s=2&u=77')).toEqual({
      href: '/resident/visitors/approval/9',
      societyId: 2,
      unitId: 77,
      known: true,
    });
    expect(resolveDeepLink('/community/elections/12?open=301&s=1')).toMatchObject({
      href: '/resident/community/elections/12?open=301',
      societyId: 1,
      unitId: null,
    });
    expect(resolveDeepLink('/pay?s=abc&u=-1')).toMatchObject({ societyId: null, unitId: null });
  });

  it('opens Home for unknown links and never an outside address', () => {
    for (const bad of [
      'https://evil.in/x',
      '//evil.in/x',
      '/\\evil.in',
      'javascript:alert(1)',
      'pay',
      '',
      null,
    ])
      expect(href(bad as string | null), String(bad)).toBe('/resident');
    expect(resolveDeepLink('/nowhere/1')).toMatchObject({ href: '/resident', known: false });
    expect(resolveDeepLink('/nowhere?s=2')).toMatchObject({ href: '/resident', societyId: 2 });
  });
});

describe('QR sticker codes', () => {
  it('tells building issue tokens, parking stickers and unknown codes apart', () => {
    expect(qrKind('AB12CD34EF56')).toBe('BUILDING_ISSUE');
    expect(qrKind('PKS-2026-27-000045')).toBe('PARKING');
    // module 19 number series: prefix / financial year / 6 digits (with slashes), also URL-encoded
    expect(qrKind('PKS/2026-27/000045')).toBe('PARKING');
    expect(qrKind('PKS%2F2026-27%2F000045')).toBe('PARKING');
    expect(qrKind('pks/2026-27/12')).toBe('PARKING');
    expect(qrKind('PKS-ABC')).toBe('UNKNOWN');
    expect(qrKind('%E0%A4')).toBe('UNKNOWN');
    expect(qrKind('PKS12CD34EF5')).toBe('BUILDING_ISSUE');
    expect(qrKind('hello')).toBe('UNKNOWN');
    expect(qrKind('<script>')).toBe('UNKNOWN');
  });
});
