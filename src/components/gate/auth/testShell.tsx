/** Test helpers of the 27.2 screens: a shell around a fake engine and a given session. */
import { render } from '@testing-library/react';
import type { ReactNode } from 'react';
import { vi } from 'vitest';
import { GateShell } from '@/components/gate/shell/GateShell';
import type { FakeEngine, FakeEngineOptions } from '@/lib/gate/fakeEngine';
import { createFakeEngine } from '@/lib/gate/fakeEngine';
import { createSessionStore, type SessionEvent } from '@/lib/gate/sessionState';
import { DEVICE } from '@/lib/gate/session/testUtils';
import type { ConsoleConfig } from '@/types/gate';

export const RAVI = { userId: 31, name: 'Ravi Kumar' };
export const paired: SessionEvent[] = [{ type: 'PAIRED', device: DEVICE }];
export const signedIn: SessionEvent[] = [...paired, { type: 'SIGNED_IN', guard: RAVI }];

export const config = (settings: Partial<ConsoleConfig['settings']> = {}): ConsoleConfig =>
  ({
    serverTime: new Date().toISOString(),
    society: { id: 2, name: 'Sky Heights CHS', timezone: 'Asia/Kolkata', status: 'ACTIVE' },
    device: { id: 14, name: 'Main Gate tablet', gateNodeId: 77, gateName: 'Main Gate' },
    settings: {
      idleLockSeconds: 120,
      offlineMaxHours: 72,
      requireFullscreen: true,
      emergencyContacts: [{ label: 'Society office', number: '02012345678' }],
      ...settings,
    },
    features: {},
    limits: { outboxEvents: 2000, mediaFiles: 300, mediaMegabytes: 60, batchEvents: 50 },
    app: { minAppVersion: '1.0.0', latestAppVersion: '1.0.0' },
  }) as ConsoleConfig;

/** Pretends the console runs as the installed app (no Kiosk Help card). */
export function asInstalledApp(installed = true) {
  vi.stubGlobal('matchMedia', (q: string) => ({
    matches: installed && q.includes('standalone'),
    addEventListener() {},
    removeEventListener() {},
  }));
}

export const shellEngine = (opts: FakeEngineOptions = {}) =>
  createFakeEngine({ cache: { device: DEVICE, config: config() }, ...opts });

export function renderShell(
  events: SessionEvent[],
  opts: FakeEngineOptions = {},
  engine: FakeEngine = shellEngine(opts),
  page: ReactNode = <p>Gate home page</p>,
) {
  const session = createSessionStore();
  events.forEach(e => session.dispatch(e));
  const utils = render(
    <GateShell engine={engine} session={session} boot={false}>
      {page}
    </GateShell>,
  );
  return { ...utils, engine, session };
}

/** Types digits on the console keypad. */
export function typeDigits(getByRole: (role: 'button', o: { name: string }) => HTMLElement, digits: string) {
  for (const d of digits) getByRole('button', { name: d }).click();
}
