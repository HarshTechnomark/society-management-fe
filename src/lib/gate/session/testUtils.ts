/** Shared fixtures of the 27.2 tests (not shipped in any screen). */
import type { DeviceFacts } from '../engine.types';
import type { GuardTile, PairResult, ShiftLoginResult } from '@/types/gate';

export const DEVICE: DeviceFacts = {
  deviceId: 14,
  societyId: 2,
  societyName: 'Sky Heights CHS',
  timezone: 'Asia/Kolkata',
  gateId: 77,
  gateName: 'Main Gate',
  passPublicKey: 'pk',
  offlineSalt: null,
};

export const pairResult = (societyId = 2, name = 'Sky Heights CHS'): PairResult => ({
  deviceId: 14,
  name: 'Main Gate tablet',
  society: { id: societyId, name, timezone: 'Asia/Kolkata' },
  gate: { id: 77, name: 'Main Gate' },
  passPublicKey: 'pk',
});

export const tile = (userId: number, name: string, p: Partial<GuardTile> = {}): GuardTile => ({
  userId,
  name,
  photoUrl: null,
  hasPin: true,
  pinLocked: false,
  rosteredNow: false,
  ...p,
});

export const loginResult = (id = 31, name = 'Ravi Kumar'): ShiftLoginResult => ({
  shift: {
    id: 500,
    status: 'ON_DUTY',
    gate: { id: 77, name: 'Main Gate' },
    plannedStart: null,
    plannedEnd: null,
    startedAt: '2026-12-16T08:00:00.000Z',
  },
  me: { id, name },
  pendingHandover: null,
});
