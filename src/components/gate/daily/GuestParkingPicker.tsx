'use client';
/**
 * F18 guest parking inside the walk-in and pass-admit flows (BR-27-49, BE README 9.9): `guestParking: { slotId?,
 * hours? }` travels inside the entry payload, online or queued. Hours chips always; online, the free guest slots of
 * `GET /gate/parking/guest-slots` as chips (no choice = the server picks a free slot). Offline: hours only.
 */
import { useEffect, useState } from 'react';
import { useT } from '@/lib/i18n';
import type { GuestParking } from '@/types/gate';
import { gateDailyService } from '@/services/gate/daily.service';
import { useOnline } from '../home/hooks';
import type { GuestSlots } from './types';

export const PARKING_HOURS = [1, 2, 4, 8] as const;

export function GuestParkingPicker({
  value,
  onChange,
}: {
  value: GuestParking | null;
  onChange: (v: GuestParking | null) => void;
}) {
  const { t } = useT();
  const online = useOnline();
  const [free, setFree] = useState<GuestSlots['free'] | null>(null);
  const on = value !== null;

  useEffect(() => {
    if (!on || !online) return;
    let live = true;
    gateDailyService
      .guestSlots()
      .then(s => live && setFree(s.free))
      .catch(() => live && setFree(null));
    return () => {
      live = false;
    };
  }, [on, online]);

  return (
    <section
      className="flex min-w-0 flex-col gap-2"
      aria-label={t('gate.visitor.parking.label')}
      data-testid="gate-guest-parking"
    >
      <span className="text-[1.125rem] font-semibold">{t('gate.visitor.parking.label')}</span>
      <div className="flex min-w-0 flex-wrap gap-[var(--g-gap)]">
        <button
          type="button"
          aria-pressed={!on}
          className={`g-btn ${!on ? 'g-tone-blue' : ''}`}
          onClick={() => onChange(null)}
        >
          {t('gate.visitor.parking.none')}
        </button>
        {PARKING_HOURS.map(h => (
          <button
            key={h}
            type="button"
            aria-pressed={value?.hours === h}
            className={`g-btn ${value?.hours === h ? 'g-tone-blue' : ''}`}
            onClick={() => onChange({ ...(value?.slotId ? { slotId: value.slotId } : {}), hours: h })}
          >
            {t('gate.visitor.parking.hours', { hours: h })}
          </button>
        ))}
      </div>
      {on && online && free && (
        <div className="flex min-w-0 flex-col gap-2">
          <span>{free.length ? t('gate.daily.parking.pickSlot') : t('gate.daily.parking.noFree')}</span>
          <div className="flex min-w-0 flex-wrap gap-[var(--g-gap)]">
            {free.map(s => (
              <button
                key={s.id}
                type="button"
                aria-pressed={value?.slotId === s.id}
                className={`g-btn ${value?.slotId === s.id ? 'g-tone-blue' : ''}`}
                onClick={() =>
                  onChange(
                    value?.slotId === s.id ? { hours: value.hours } : { hours: value?.hours, slotId: s.id },
                  )
                }
              >
                🅿 {s.slotCode}
              </button>
            ))}
          </div>
        </div>
      )}
      {on && !online && <p className="text-[var(--g-muted)]">{t('gate.daily.parking.slotLater')}</p>}
    </section>
  );
}

/** The payload part, without empty keys. */
export const guestParkingOf = (v: GuestParking | null): { guestParking?: GuestParking } =>
  v && (v.hours || v.slotId)
    ? { guestParking: { ...(v.slotId ? { slotId: v.slotId } : {}), ...(v.hours ? { hours: v.hours } : {}) } }
    : {};
