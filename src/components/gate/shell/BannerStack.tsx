'use client';
/**
 * Persistent banners in the spec 27 11.1 order. The first slot is the 27.6 safety layer: the emergency broadcast
 * banner (BR-27-68) and the SOS line / takeover (F11), both polling only with the guard's server session.
 */
import { SafetyLayer } from '@/components/gate/safety/SafetyLayer';
import { useMe } from '@/lib/auth';
import { bannersFor } from '@/lib/gate/banners';
import { RUNNING_VERSION, updateStatus } from '@/lib/gate/behaviour/updateStatus';
import { useConsoleConfig } from '@/components/gate/home/hooks';
import { useBattery, useUpdateAvailable } from '@/lib/gate/device';
import { useEngineState, useGateSession } from '@/lib/gate/GateProvider';
import { useT } from '@/lib/i18n';

const ICON = { red: '!', amber: '!', blue: 'i' };

export function BannerStack({ showEmergency = true }: { showEmergency?: boolean }) {
  const { t } = useT();
  const state = useEngineState();
  const { phase, guard } = useGateSession();
  const { me } = useMe(false);
  // the emergency poll needs the guard's server session: only once `/auth/me` confirmed it (no 401 before sign-in)
  const serverSession =
    !!me && !me.offline && me.session.clientApp === 'GATE' && me.user.id === guard?.userId;
  const battery = useBattery();
  const waiting = useUpdateAvailable();
  const app = useConsoleConfig()?.app;
  // 27.8 (BR-27-66): a waiting worker, or the running version below `latestAppVersion`
  const updateAvailable = updateStatus(RUNNING_VERSION, app, waiting).available;
  const list = bannersFor({ phase, engine: state, updateAvailable, battery, storage: state.storage });
  return (
    <div data-testid="gate-banners">
      <SafetyLayer enabled={showEmergency && serverSession} signedIn={showEmergency} />
      {list.map(b => (
        <div
          key={b.id}
          role={b.tone === 'red' ? 'alert' : 'status'}
          data-banner={b.id}
          className={`flex items-center gap-2 px-4 py-2 text-[1rem] font-semibold g-tone-${b.tone}`}
        >
          <span aria-hidden="true">{ICON[b.tone]}</span>
          {t(b.key, b.values)}
        </div>
      ))}
    </div>
  );
}
