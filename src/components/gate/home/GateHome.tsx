'use client';
/**
 * Gate Home (spec 27 11.2): big tiles, live counters and the SOS tile. Counters come from `GET /gate/summary`
 * (every 30 seconds while online; the last answer is kept for offline) plus what this tablet has not sent yet.
 */
import { useEffect, useState } from 'react';
import { useEngineState, useGateEngine } from '@/lib/gate/GateProvider';
import { gateConsoleService } from '@/services/gate/console.service';
import type { GateSummary } from '@/types/gate';
import { useT, type MessageKey } from '@/lib/i18n';
import { EndShiftButton } from '../auth/EndShiftButton';
import { HandoverInboxCard } from '../records/HandoverInboxCard';
import { homeCounters, localDelta, type LocalDelta } from './counters';
import { useConsoleConfig, useDeviceFacts, useGatePermissionCheck, useOnline } from './hooks';
import { GateLink } from '../shell/GateLink';
import { SosTile } from './SosTile';
import { MAIN_TILES, MORE_TILES, visibleTiles, type TileDef } from './tiles';

export const SUMMARY_POLL_MS = 30_000;

/** Last summary of this browser session (cached counters offline). */
let lastSummary: { at: number; data: GateSummary } | null = null;
export const resetHomeSummary = () => {
  lastSummary = null;
};

function Tile({ tile, soon }: { tile: TileDef; soon: string }) {
  const { t } = useT();
  const body = (
    <>
      <span aria-hidden="true" className="text-[2.5rem] leading-none">
        {tile.icon}
      </span>
      <span className="text-[1.25rem] font-bold">{t(tile.titleKey)}</span>
      {!tile.href && <span className="g-chip g-tone-muted">{soon}</span>}
    </>
  );
  return tile.href ? (
    <GateLink href={tile.href} className="g-tile" data-testid={`gate-tile-${tile.id}`}>
      {body}
    </GateLink>
  ) : (
    <button
      type="button"
      className="g-tile opacity-80"
      aria-disabled="true"
      data-testid={`gate-tile-${tile.id}`}
      aria-label={`${t(tile.titleKey)}. ${soon}`}
    >
      {body}
    </button>
  );
}

export function GateHome() {
  const { t } = useT();
  const engine = useGateEngine();
  const state = useEngineState();
  const online = useOnline();
  const config = useConsoleConfig();
  const device = useDeviceFacts();
  const has = useGatePermissionCheck();
  const [summary, setSummary] = useState(lastSummary);
  const [delta, setDelta] = useState<LocalDelta>({ entered: 0, exited: 0, sos: 0 });
  const [more, setMore] = useState(false);

  useEffect(() => {
    if (!online) return;
    let live = true;
    const load = () =>
      gateConsoleService
        .summary()
        .then(data => {
          lastSummary = { at: Date.now(), data };
          if (live) setSummary(lastSummary);
        })
        .catch(() => undefined);
    void load();
    const id = setInterval(load, SUMMARY_POLL_MS);
    return () => {
      live = false;
      clearInterval(id);
    };
  }, [online]);

  const queued = state.counts.queued;
  useEffect(() => {
    let live = true;
    void engine
      .listOutbox()
      .then(items => live && setDelta(localDelta(items)))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [engine, queued]);

  const features = config?.features ?? null;
  const main = visibleTiles(MAIN_TILES, features, has);
  const extra = visibleTiles(MORE_TILES, features, has);
  const c = homeCounters(summary?.data ?? null, delta);
  const soon = t('gate.home.soon');
  const counters: { key: MessageKey; value: number | null; id: string }[] = [
    { id: 'inside', key: 'gate.home.count.inside', value: c.insideNow },
    { id: 'waiting', key: 'gate.home.count.waiting', value: c.waitingNow },
    { id: 'overstay', key: 'gate.home.count.overstay', value: c.overstayNow },
    { id: 'parcels', key: 'gate.home.count.parcels', value: c.parcelsAtGate },
    { id: 'sos', key: 'gate.home.count.sos', value: c.openSos },
  ];
  const updated =
    summary &&
    new Intl.DateTimeFormat('en-IN', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
      numberingSystem: 'latn',
      timeZone: device?.timezone ?? 'Asia/Kolkata',
    }).format(summary.at);

  return (
    <main className="mx-auto flex max-w-6xl flex-col gap-5 p-4 md:p-6" data-testid="gate-home">
      <h1 className="sr-only">{t('gate.home.title')}</h1>
      <HandoverInboxCard />
      <section aria-label={t('gate.home.counters')} aria-live="polite">
        <ul className="flex flex-wrap gap-[var(--g-gap)]">
          {counters.map(x => (
            <li
              key={x.id}
              data-testid={`gate-count-${x.id}`}
              className="flex min-w-[9rem] flex-col rounded-2xl border-[length:var(--g-border-w)] border-[var(--g-line)] bg-[var(--g-surface)] px-4 py-2"
            >
              <span className="text-[2rem] font-bold tabular-nums">{x.value ?? '–'}</span>
              <span className="text-[var(--g-muted)]">{t(x.key)}</span>
            </li>
          ))}
          {queued > 0 && (
            <li
              data-testid="gate-count-queued"
              className="g-tone-amber flex min-w-[9rem] flex-col rounded-2xl px-4 py-2"
            >
              <span className="text-[2rem] font-bold tabular-nums">{queued}</span>
              <span>◷ {t('gate.home.count.queued')}</span>
            </li>
          )}
        </ul>
        {(!online || !summary) && (
          <p className="mt-2 text-[var(--g-muted)]" data-testid="gate-count-note">
            {updated ? t('gate.home.countsCached', { time: updated }) : t('gate.home.countsUnknown')}
          </p>
        )}
      </section>

      <nav aria-label={t('gate.home.tiles')} className="g-grid">
        <SosTile />
        {main.map(tile => (
          <Tile key={tile.id} tile={tile} soon={soon} />
        ))}
        {extra.length > 0 && (
          <button
            type="button"
            className="g-tile"
            aria-expanded={more}
            aria-controls="gate-more"
            data-testid="gate-tile-more"
            onClick={() => setMore(m => !m)}
          >
            <span aria-hidden="true" className="text-[2.5rem] leading-none">
              ⋯
            </span>
            <span className="text-[1.25rem] font-bold">
              {t(more ? 'gate.home.tile.less' : 'gate.home.tile.more')}
            </span>
          </button>
        )}
      </nav>
      {more && (
        <nav id="gate-more" aria-label={t('gate.home.tile.more')} className="g-grid" data-testid="gate-more">
          {extra.map(tile => (
            <Tile key={tile.id} tile={tile} soon={soon} />
          ))}
        </nav>
      )}
      <footer className="flex justify-end">
        <EndShiftButton />
      </footer>
    </main>
  );
}
