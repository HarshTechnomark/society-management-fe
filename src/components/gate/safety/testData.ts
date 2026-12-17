/** Test fixtures of the 27.6 screens (used only by `*.test.ts(x)`). */
import type { SosActiveItem } from '@/services/gate/safety.service';

export const sos = (over: Partial<SosActiveItem> = {}): SosActiveItem => ({
  id: 9001,
  sosId: 9001,
  status: 'RAISED',
  category: 'MEDICAL',
  unitId: 41,
  unitLabel: 'A-101',
  buildingName: 'Tower A',
  floor: 1,
  locationName: null,
  raisedByName: 'Riya Shah',
  raisedByMobile: '9812345678',
  note: 'Fell in the lobby',
  escalationLevel: 0,
  acknowledgedByName: null,
  responderStatus: null,
  createdAt: '2026-12-16T06:00:00.000Z',
  raisedVia: 'RESIDENT_APP',
  acknowledgedByUserId: null,
  acknowledgedAt: null,
  responderUpdatedAt: null,
  ...over,
});
