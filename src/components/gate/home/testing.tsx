/**
 * Test helpers for the part c screens: render a screen inside the console shell with a fake engine and a signed-in
 * session (no boot probe). Used only by `*.test.tsx`.
 */
import { render } from '@testing-library/react';
import type { ReactNode } from 'react';
import { GateShell } from '@/components/gate/shell/GateShell';
import type { DeviceFacts } from '@/lib/gate/engine.types';
import { createFakeEngine, type FakeEngine, type FakeEngineOptions } from '@/lib/gate/fakeEngine';
import { createSessionStore } from '@/lib/gate/sessionState';
import type { ConsoleConfig, ConsoleFeatures, EntryDto, GateVisitorSettings } from '@/types/gate';

export const testDevice: DeviceFacts = {
  deviceId: 14,
  societyId: 2,
  societyName: 'Sky Heights CHS',
  timezone: 'Asia/Kolkata',
  gateId: 77,
  gateName: 'Main Gate',
  passPublicKey: 'pk',
  offlineSalt: 'salt-2026-12-16',
};

export const allFeatures: ConsoleFeatures = {
  offlineConsole: true,
  walkIn: true,
  preApproved: true,
  parcelRoom: true,
  blacklist: true,
  handover: true,
  patrol: true,
  incidents: true,
  keysAndCards: true,
  dashboard: true,
  vehicleLookup: true,
  guestParking: true,
  parkingFines: true,
  staffEntry: true,
  amenityCheckIn: true,
  moves: true,
  renovations: true,
  buildingIssues: true,
  sos: true,
};

export const testConfig = (features: Partial<ConsoleFeatures> = {}): ConsoleConfig => ({
  serverTime: '2026-12-16T06:30:00.000Z',
  society: { id: 2, name: 'Sky Heights CHS', timezone: 'Asia/Kolkata', status: 'ACTIVE' },
  device: { id: 14, name: 'Main Gate tablet', gateNodeId: 77, gateName: 'Main Gate' },
  settings: {
    idleLockSeconds: 120,
    offlineMaxHours: 72,
    requireFullscreen: false,
    emergencyContacts: [{ label: 'Society office', number: '02012345678' }],
  },
  features: { ...allFeatures, ...features },
  limits: { outboxEvents: 2000, mediaFiles: 300, mediaMegabytes: 60, batchEvents: 50 },
  app: { minAppVersion: '1.0.0', latestAppVersion: '1.0.0' },
});

export const testSettings = (over: Partial<GateVisitorSettings> = {}): GateVisitorSettings => ({
  approvalMode: 'RESIDENT_APPROVAL',
  approvalTimeoutSeconds: 180,
  capturePhoto: false,
  deliveryDefault: 'LEAVE_AT_GATE',
  passGraceMinutes: 15,
  overstayMinutes: 240,
  ...over,
});

/** A fake engine with the test device, config and settings in its cache. */
export const testEngine = (opts: FakeEngineOptions = {}): FakeEngine =>
  createFakeEngine({
    online: true,
    respond: async () => ({}),
    ...opts,
    cache: { device: testDevice, config: testConfig(), settings: testSettings(), ...opts.cache },
  });

export function renderGate(
  ui: ReactNode,
  opts: FakeEngineOptions = {},
  engine: FakeEngine = testEngine(opts),
): { engine: FakeEngine; unmount: () => void } {
  const session = createSessionStore();
  session.dispatch({ type: 'PAIRED', device: testDevice });
  session.dispatch({ type: 'SIGNED_IN', guard: { userId: 31, name: 'Ravi Kumar' } });
  const { unmount } = render(
    <GateShell engine={engine} session={session} boot={false}>
      {ui}
    </GateShell>,
  );
  return { engine, unmount };
}

export const testEntry = (over: Partial<EntryDto> = {}): EntryDto => ({
  id: 901,
  status: 'WAITING',
  visitorType: 'GUEST',
  destination: 'UNIT',
  unitId: 12,
  unitLabel: 'A-101',
  visitor: { id: 5, name: 'Rakesh Kumar', mobileMasked: '98XXXXX210', visitCount: 1, lastVisitAt: null },
  purpose: null,
  guestCount: 1,
  vehicleNumber: null,
  source: 'WALK_IN',
  passId: null,
  decisionSource: null,
  decidedByName: null,
  decidedAt: null,
  decisionNote: null,
  approvalExpiresAt: null,
  approvalRequestCount: 1,
  approverCount: 2,
  entryGate: { id: 77, name: 'Main Gate' },
  exitGate: null,
  checkedInAt: null,
  checkedOutAt: null,
  expectedMinutes: null,
  isOvernight: false,
  hasPhoto: false,
  watchlist: null,
  syncConflict: null,
  version: 1,
  createdAt: '2026-12-16T06:30:00.000Z',
  ...over,
});
