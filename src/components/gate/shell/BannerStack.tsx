'use client';
/** Persistent banners in the spec 27 11.1 order; the module 16 emergency banner keeps the first slot. */
import { GateEmergencyBanner } from '@/components/communication/gate/GateEmergencyBanner';
import { useMe } from '@/lib/auth';
import { bannersFor } from '@/lib/gate/banners';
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
  const updateAvailable = useUpdateAvailable();
  const list = bannersFor({ phase, engine: state, updateAvailable, battery });
  return (
    <div data-testid="gate-banners">
      {showEmergency && serverSession && <GateEmergencyBanner />}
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
