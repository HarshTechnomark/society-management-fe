import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { offlineHash } from '@/lib/gate/crypto';
import type { BootstrapBlacklistItem, BootstrapUnit } from '@/types/gate';
import { admitOptions, mobileRequired, photoRequired } from './admitModes';
import { matchBlacklist } from './blacklist';
import { groupUnits, labelPrefix, searchUnits, visibleRows } from './flatPicker';
import { maskMobile, normaliseMobile, normaliseVehicle } from './normalise';

const unit = (id: number, label: string, buildingId: number | null, floor: number | null): BootstrapUnit => ({
  id,
  label,
  buildingId,
  floor,
  approverCount: 1,
});

describe('flat picker grouping (BR-27-60)', () => {
  it('groups by tower, then floor (unknown last), flats in natural order', () => {
    const towers = groupUnits([
      unit(1, 'B-102', 2, 1),
      unit(2, 'A-1002', 1, 10),
      unit(3, 'A-201', 1, 2),
      unit(4, 'A-202', 1, 2),
      unit(5, 'A-101', 1, 1),
      unit(6, 'A-G1', 1, null),
      unit(7, 'Shop 3', null, null),
      unit(8, 'A-210', 1, 2),
    ]);
    expect(towers.map(t => [t.name, t.count, t.index])).toEqual([
      ['A', 6, 1],
      ['B', 1, 2],
      ['Shop', 1, 3],
    ]);
    const a = towers[0];
    expect(a.floors.map(f => f.floor)).toEqual([1, 2, 10, null]);
    expect(a.floors[1].units.map(u => u.label)).toEqual(['A-201', 'A-202', 'A-210']);
  });

  it('names towers from label prefixes, or none when labels have no prefix', () => {
    expect(labelPrefix('A-1203')).toBe('A');
    expect(labelPrefix('Tower B 402')).toBe('Tower B');
    expect(labelPrefix('1203')).toBeNull();
    expect(groupUnits([unit(1, '101', 5, 1), unit(2, '102', 5, 1)])[0].name).toBeNull();
  });

  it('handles 2,000 flats quickly and windows the rows', () => {
    const many: BootstrapUnit[] = [];
    for (let b = 1; b <= 10; b++)
      for (let f = 1; f <= 20; f++)
        for (let n = 1; n <= 10; n++)
          many.push(unit(many.length + 1, `T${b}-${f}${String(n).padStart(2, '0')}`, b, f));
    const started = performance.now();
    const towers = groupUnits(many);
    expect(performance.now() - started).toBeLessThan(300);
    expect(towers).toHaveLength(10);
    expect(towers[1].name).toBe('T2');
    expect(towers[0].floors).toHaveLength(20);
    expect(visibleRows({ scrollTop: 0, viewport: 400, rowHeight: 100, total: 200 })).toEqual({
      start: 0,
      end: 8,
    });
    expect(visibleRows({ scrollTop: 1000, viewport: 400, rowHeight: 100, total: 200 })).toEqual({
      start: 6,
      end: 18,
    });
    expect(visibleRows({ scrollTop: 0, viewport: 0, rowHeight: 100, total: 5 })).toEqual({
      start: 0,
      end: 5,
    });
  });

  it('searches labels ignoring spaces and dashes, exact first', () => {
    const list = [unit(1, 'A-1203', 1, 12), unit(2, 'B-1203', 2, 12), unit(3, 'A-203', 1, 2)];
    expect(searchUnits(list, 'a1203').map(u => u.id)).toEqual([1]);
    expect(searchUnits(list, '203').map(u => u.label)).toEqual(['A-203', 'A-1203', 'B-1203']);
    expect(searchUnits(list, ' ')).toEqual([]);
  });
});

describe('mobile and vehicle rules (BR-17-14, BR-17-15, BR-27-67)', () => {
  it('normalises like module 17 and masks', () => {
    expect(normaliseMobile('+91 98765-43210')).toBe('9876543210');
    expect(normaliseMobile('09876543210')).toBe('9876543210');
    expect(normaliseMobile('12345')).toBeNull();
    expect(normaliseVehicle('mh 12-ab 1234')).toBe('MH12AB1234');
    expect(normaliseVehicle('x')).toBeNull();
    expect(maskMobile('9876543678')).toBe('98XXXXX678');
    expect(maskMobile(null)).toBeNull();
  });
});

describe('blacklist hash match (BR-27-48)', () => {
  const item = (p: Partial<BootstrapBlacklistItem>): BootstrapBlacklistItem => ({
    id: 1,
    action: 'BLOCK',
    mobileHashOffline: null,
    mobileLast4: null,
    vehicleNumber: null,
    personName: null,
    reason: 'Theft',
    ...p,
  });

  it('matches SHA-256(salt:mobile) and the normalised vehicle; BLOCK vs WATCH', async () => {
    const salt = 'salt-2026-12-16';
    const list = [
      item({ id: 1, mobileHashOffline: await offlineHash(salt, '9876543210') }),
      item({ id: 2, action: 'WATCH', vehicleNumber: 'MH 12 AB 1234' }),
    ];
    const hit = await matchBlacklist({ mobile: '+91 98765 43210' }, list, salt);
    expect(hit.block?.id).toBe(1);
    const watch = await matchBlacklist({ mobile: '9999999999', vehicleNumber: 'mh12ab1234' }, list, salt);
    expect(watch.block).toBeNull();
    expect(watch.watch.map(w => w.id)).toEqual([2]);
    // another day's salt does not match
    expect((await matchBlacklist({ mobile: '9876543210' }, list, 'other')).block).toBeNull();
    // no salt: mobile cannot be checked
    expect((await matchBlacklist({ mobile: '9876543210' }, list, null)).block).toBeNull();
  });

  it('a blocked number that never visited is caught offline from the bootstrap hash (server formula)', async () => {
    // the backend writes mobileHashOffline = sha256hex(`${offlineSalt}:${10-digit mobile}`) for every entry
    const salt = 'salt-2026-12-16';
    const serverHash = createHash('sha256').update(`${salt}:9833300099`).digest('hex');
    expect(await offlineHash(salt, '9833300099')).toBe(serverHash);
    const list = [item({ id: 3, mobileHashOffline: serverHash, mobileLast4: '0099', personName: 'Raju' })];
    for (const typed of ['9833300099', '+91 98333 00099', '098333-00099']) {
      const m = await matchBlacklist({ mobile: typed }, list, salt);
      expect(m.block?.id).toBe(3);
    }
    expect((await matchBlacklist({ mobile: '9833300098' }, list, salt)).block).toBeNull();
  });

  it('a name match is only a warning, trimmed and case-insensitive', async () => {
    const list = [item({ id: 3, personName: 'Raju  Patil' })];
    const m = await matchBlacklist({ name: '  raju patil ' }, list, 's');
    expect(m.block).toBeNull();
    expect(m.nameWarnings.map(i => i.id)).toEqual([3]);
  });
});

describe('admit-mode rules (BR-27-25)', () => {
  it('Send for Approval is online only and never for the office', () => {
    const base = {
      destination: 'UNIT' as const,
      approvalMode: 'RESIDENT_APPROVAL' as const,
      walkInFeature: true,
    };
    expect(admitOptions({ ...base, online: true })).toEqual({
      request: 'AVAILABLE',
      phone: true,
      guard: false,
    });
    expect(admitOptions({ ...base, online: false })).toEqual({
      request: 'OFFLINE',
      phone: true,
      guard: false,
    });
    expect(admitOptions({ ...base, online: true, walkInFeature: false }).request).toBe('HIDDEN');
    expect(admitOptions({ ...base, online: true, walkInFeature: null }).request).toBe('AVAILABLE');
    expect(admitOptions({ ...base, online: true, destination: 'SOCIETY_OFFICE' })).toEqual({
      request: 'HIDDEN',
      phone: true,
      guard: true,
    });
  });

  it('Guard Decision only with GUARD_DISCRETION or the office', () => {
    expect(
      admitOptions({
        online: false,
        destination: 'UNIT',
        approvalMode: 'GUARD_DISCRETION',
        walkInFeature: true,
      }).guard,
    ).toBe(true);
    expect(
      admitOptions({ online: false, destination: 'UNIT', approvalMode: null, walkInFeature: true }).guard,
    ).toBe(false);
  });

  it('photo is required online only for GUEST, SERVICE and OTHER; mobile per BR-17-14', () => {
    expect(photoRequired('GUEST', true, true)).toBe(true);
    expect(photoRequired('GUEST', true, false)).toBe(false);
    expect(photoRequired('DELIVERY', true, true)).toBe(false);
    expect(photoRequired('GUEST', false, true)).toBe(false);
    expect(mobileRequired('OTHER')).toBe(false);
    expect(mobileRequired('CAB')).toBe(true);
  });
});
