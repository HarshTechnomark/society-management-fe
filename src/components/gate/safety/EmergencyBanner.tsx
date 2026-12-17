'use client';
/**
 * Emergency broadcast banner (spec 27 BR-27-68, 11.1, T27-41): polls `GET /gate/emergency-broadcasts/active` every
 * 15 s, only with the guard's server session (the route needs the paired device too). Each active broadcast is a red
 * line pinned under the status strip on every screen: type, title, DRILL when a drill, start time. The line opens the
 * roll-call. The last answer is also kept sealed on the tablet (`drafts` `__daily:broadcasts`, wiped with the other
 * reference data), so after a reload without internet the banner still shows until the server says the emergency
 * ended. The list is kept in memory for the roll-call screen.
 */
import { useEffect, useSyncExternalStore } from 'react';
import { useGateEngine } from '@/lib/gate/GateProvider';
import { loadList, saveList } from '../daily/listCache';
import { useT, type MessageKey } from '@/lib/i18n';
import { gateSafetyService, type GateBroadcast } from '@/services/gate/safety.service';
import { useDeviceFacts } from '@/components/gate/home/hooks';
import { BANNER_POLL_MS, sortBroadcasts } from './rollCall';
import { hhmm } from './text';
import { usePoll } from './usePoll';
import { GateLink } from '../shell/GateLink';

let current: GateBroadcast[] = [];
const listeners = new Set<() => void>();

/** Active broadcasts as last read (memory only). */
export const broadcastStore = {
  get: () => current,
  set(list: GateBroadcast[]) {
    current = sortBroadcasts(list);
    listeners.forEach(l => l());
  },
  subscribe(fn: () => void) {
    listeners.add(fn);
    return () => void listeners.delete(fn);
  },
};

export const useBroadcasts = () =>
  useSyncExternalStore(broadcastStore.subscribe, broadcastStore.get, () => current);

export const rollCallPath = (id: number) => `/gate/emergency?broadcast=${id}`;

/**
 * `enabled`: poll (the guard's server session). `show`: a guard is signed in on the console, also offline (default
 * `enabled`); without an answer yet the stored copy is shown.
 */
export function EmergencyBanner({ enabled, show = enabled }: { enabled: boolean; show?: boolean }) {
  const { t } = useT();
  const engine = useGateEngine();
  const tz = useDeviceFacts()?.timezone;
  const list = useBroadcasts();
  usePoll(
    async () => {
      const fresh = await gateSafetyService.activeBroadcasts();
      broadcastStore.set(fresh);
      void saveList(engine, 'broadcasts', fresh).catch(() => undefined);
    },
    BANNER_POLL_MS,
    enabled,
  );
  useEffect(() => {
    if (!show || current.length > 0) return;
    let live = true;
    void loadList<GateBroadcast[]>(engine, 'broadcasts')
      .then(stored => {
        if (live && stored && current.length === 0 && stored.value.length > 0)
          broadcastStore.set(stored.value);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [engine, show]);

  if (!show || list.length === 0) return null;
  return (
    <div role="alert" aria-live="assertive" data-testid="gate-emergency-banner" className="g-tone-red">
      {list.map(b => (
        <div
          key={b.id}
          data-banner="emergency"
          className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2 text-[1rem] font-semibold"
        >
          <span aria-hidden="true">⚠</span>
          {b.isDrill && <span className="g-chip bg-white !text-black">{t('gate.safety.banner.drill')}</span>}
          <span className="min-w-0 flex-1 break-words">
            {t(`gate.safety.type.${b.type}` as MessageKey)} · {b.title} · {hhmm(b.startedAt, tz)}
          </span>
          {b.collectResponses && (
            <GateLink href={rollCallPath(b.id)} className="g-btn min-w-0 !min-h-[3rem]">
              {t('gate.safety.banner.rollCall')}
            </GateLink>
          )}
        </div>
      ))}
    </div>
  );
}
