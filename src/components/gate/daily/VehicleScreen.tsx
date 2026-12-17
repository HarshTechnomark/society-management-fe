'use client';
/**
 * F10 Vehicle Lookup (spec 27 11.2, BR-27-16, module 19). The guard types a number (or part of it) and sees the
 * flat and slot from the engine's encrypted vehicle cache; nothing is sent, so offline works the same (lookups from
 * the cache are not audited). "Data may be outdated" after 24 hours without a vehicle refresh; locked when the
 * reference cache is not FRESH (BR-27-14). An unknown vehicle can be reported (parking violation screen).
 */
import { useEffect, useMemo, useState } from 'react';
import { PERMISSIONS } from '@/constants/permissions';
import { useEngineState, useGateEngine } from '@/lib/gate/GateProvider';
import type { VehicleCacheItem } from '@/lib/gate/engine/net';
import { useT } from '@/lib/i18n';
import { useCacheFresh, useFeature, useGatePermission, useOnline } from '../home/hooks';
import { DailyScreen, Row, useClock } from './DailyScreen';
import { cachedVehicles, refreshVehicles } from './engineCache';
import { correctedNow } from './hooks';
import { normalisePlate, searchVehicles, vehiclesOutdated } from './rules';
import { GateLink } from '../shell/GateLink';

export function VehicleScreen() {
  return (
    <DailyScreen
      titleKey="gate.daily.vehicle.title"
      feature="vehicleLookup"
      perm={PERMISSIONS.gate.vehicles.view}
      testId="gate-vehicles"
    >
      <VehicleBody />
    </DailyScreen>
  );
}

function VehicleBody() {
  const { t } = useT();
  const engine = useGateEngine();
  const state = useEngineState();
  const online = useOnline();
  const fresh = useCacheFresh();
  const time = useClock(true);
  const canReport = useGatePermission(PERMISSIONS.gate.vehicles.create);
  const fines = useFeature('parkingFines');
  const [items, setItems] = useState<VehicleCacheItem[] | null>(null);
  const [q, setQ] = useState('');
  const vehiclesAt = state.cache.vehiclesAt;

  useEffect(() => {
    let live = true;
    const load = async () => {
      let list = await cachedVehicles(engine).catch(() => []);
      if (!list.length && online) {
        await refreshVehicles(engine).catch(() => undefined);
        list = await cachedVehicles(engine).catch(() => []);
      }
      if (live) setItems(list);
    };
    void load();
    return () => {
      live = false;
    };
  }, [engine, online, vehiclesAt]);

  const found = useMemo(() => searchVehicles(items ?? [], q), [items, q]);
  const typed = normalisePlate(q);
  const outdated = vehiclesOutdated(vehiclesAt, correctedNow());

  if (!fresh)
    return (
      <p role="status" className="g-tone-amber rounded-2xl p-4" data-testid="gate-daily-locked">
        ⚠ {t('gate.daily.locked')}
      </p>
    );

  return (
    <div className="flex min-w-0 flex-col gap-4">
      {outdated && (
        <p
          role="status"
          className="g-tone-amber rounded-2xl p-3 font-semibold"
          data-testid="gate-vehicle-outdated"
        >
          ⚠ {t('gate.daily.vehicle.outdated')}
          {vehiclesAt
            ? ` ${t('gate.daily.vehicle.updatedAt', { time: time(new Date(vehiclesAt).toISOString()) })}`
            : ''}
        </p>
      )}
      <input
        type="search"
        inputMode="text"
        autoCapitalize="characters"
        value={q}
        onChange={e => setQ(e.target.value)}
        placeholder={t('gate.daily.vehicle.search')}
        aria-label={t('gate.daily.vehicle.search')}
        className="g-btn w-full max-w-md min-w-0 justify-start text-left text-[1.5rem] font-bold tracking-wider"
      />
      {items === null ? (
        <p>{t('gate.daily.loading')}</p>
      ) : typed.length < 3 ? (
        <p className="text-[var(--g-muted)]">{t('gate.daily.vehicle.hint', { count: items.length })}</p>
      ) : found.length === 0 ? (
        <div
          className="flex min-w-0 flex-col gap-3 g-tone-amber rounded-2xl p-4"
          data-testid="gate-vehicle-unknown"
        >
          <p className="text-[1.25rem] font-semibold">{t('gate.daily.vehicle.unknown', { regNo: typed })}</p>
          {canReport && fines !== false && (
            <GateLink
              href={`/gate/parking/violations?regNo=${encodeURIComponent(typed)}`}
              className="g-btn self-start"
            >
              🚫 {t('gate.daily.vehicle.report')}
            </GateLink>
          )}
        </div>
      ) : (
        <ul className="flex min-w-0 flex-col gap-[var(--g-gap)]" aria-label={t('gate.daily.vehicle.results')}>
          {found.map(v => (
            <Row key={`${v.regNo}:${v.unitLabel}`} testId="gate-vehicle-row">
              <div className="min-w-0 flex-1 basis-[12rem]">
                <p className="text-[1.5rem] font-bold tracking-wider break-words">{v.regNo}</p>
                <p className="text-[var(--g-muted)] break-words">
                  {[v.make, v.colour, v.vehicleClass].filter(Boolean).join(' · ')}
                  {v.ownerFirstName && ` · ${v.ownerFirstName}`}
                </p>
              </div>
              <div className="flex min-w-0 flex-col items-start gap-1">
                <span className="g-chip text-[1.25rem]">🏠 {v.unitLabel}</span>
                <span className="g-chip" data-testid="gate-vehicle-slots">
                  🅿 {v.slots.length ? v.slots.join(', ') : t('gate.daily.vehicle.noSlot')}
                </span>
              </div>
              {v.status !== 'ACTIVE' && (
                <span className="g-chip g-tone-amber">⚠ {t('gate.daily.vehicle.inactive')}</span>
              )}
            </Row>
          ))}
        </ul>
      )}
    </div>
  );
}
