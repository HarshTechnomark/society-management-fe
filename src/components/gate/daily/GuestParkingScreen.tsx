'use client';
/**
 * F18 Guest parking at the gate (BE README 9.9, module 19). Guests parked now (with Check out), free slots and
 * today's bookings from `GET /gate/parking/guest-slots` (stored for offline reading). Check-out is a lane B
 * `GUEST_PARKING_CHECK_OUT` item (outbox first, `Idempotency-Key` = `clientEventId`, no `version` so a queued item
 * never goes stale). Parking a guest who is already inside is ONLINE ONLY (`POST /gate/parking/guest-sessions`,
 * blocked while the society is suspended: plain message, never queued). At the gate, guest parking normally rides
 * inside the walk-in or pass admit.
 */
import { useEffect, useMemo, useState } from 'react';
import { PERMISSIONS } from '@/constants/permissions';
import { useActionKey } from './actionKey';
import { useT, type MessageKey } from '@/lib/i18n';
import { gateDailyService } from '@/services/gate/daily.service';
import { gateVisitorsService } from '@/services/gate/visitors.service';
import type { EntryDto } from '@/types/gate';
import { useGatePermission, useOnline } from '../home/hooks';
import { failureOf } from '../visitors/errorText';
import { normaliseVehicle } from '../visitors/normalise';
import {
  DailyScreen,
  ErrorNote,
  Field,
  Row,
  SavedNote,
  SourceNote,
  useClock,
  type ShownError,
} from './DailyScreen';
import { dailyCodeKey } from './errorText';
import { useActor, useOutbox } from './hooks';
import { useCachedList } from './listCache';
import { PARKING_HOURS } from './GuestParkingPicker';
import type { GuestSlots } from './types';
import { useResubmit } from '@/lib/gate/resubmit';

const P = PERMISSIONS.gate;

export function GuestParkingScreen() {
  return (
    <DailyScreen
      titleKey="gate.daily.parking.title"
      feature="guestParking"
      perm={P.visitors.view}
      testId="gate-parking"
    >
      <ParkingBody />
    </DailyScreen>
  );
}

const shown = (e: unknown): ShownError => {
  const f = failureOf(e);
  return {
    key: f.code === 'OFFLINE' ? 'gate.daily.onlineOnly' : dailyCodeKey(f.code),
    requestId: f.requestId,
  };
};

function ParkingBody() {
  const { t } = useT();
  const resubmit = useResubmit();
  const actor = useActor();
  const online = useOnline();
  const time = useClock();
  const canEdit = useGatePermission(P.visitors.edit);
  const canCreate = useGatePermission(P.visitors.create);
  const outbox = useOutbox();
  const list = useCachedList<GuestSlots>('guestSlots', () => gateDailyService.guestSlots());
  const [notice, setNotice] = useState<MessageKey | null>(null);
  const [error, setError] = useState<ShownError | null>(null);
  const [parking, setParking] = useState(false);

  const out = useMemo(() => {
    const s = new Set<number>();
    for (const o of outbox.items)
      if (
        o.type === 'GUEST_PARKING_CHECK_OUT' &&
        o.targetId &&
        !['REJECTED', 'DISCARDED', 'EXPIRED'].includes(o.status)
      )
        s.add(o.targetId);
    return s;
  }, [outbox.items]);
  const active = (list.data?.active ?? []).filter(a => !out.has(a.id));

  const checkOut = async (id: number) => {
    setError(null);
    setNotice(null);
    try {
      const r = await resubmit.record('GUEST_PARKING_CHECK_OUT', {}, { targetId: id, ...actor });
      if (r.status === 'REJECTED') return setError(shown(r.error));
      setNotice(
        r.status === 'PENDING' || r.status === 'HELD' ? 'gate.queue.saved' : 'gate.daily.parking.checkedOut',
      );
      outbox.refresh();
      void list.reload();
    } catch (e) {
      setError(shown(e));
    }
  };

  if (parking)
    return (
      <ParkGuest
        free={list.data?.free ?? []}
        onDone={k => {
          setParking(false);
          setNotice(k);
          void list.reload();
        }}
        onCancel={() => setParking(false)}
      />
    );

  return (
    <div className="flex min-w-0 flex-col gap-4">
      {notice && <SavedNote keyName={notice} />}
      <ErrorNote error={error} />
      <SourceNote source={list.source} at={list.at} />
      {canCreate && (
        <button
          type="button"
          className="g-btn g-btn-primary w-full max-w-md"
          disabled={!online}
          onClick={() => {
            setNotice(null);
            setParking(true);
          }}
        >
          🅿 {t('gate.daily.parking.park')}
        </button>
      )}
      {canCreate && !online && <p className="text-[var(--g-muted)]">{t('gate.daily.onlineOnly')}</p>}
      <h2 className="text-[1.25rem] font-bold">{t('gate.daily.parking.active', { count: active.length })}</h2>
      {list.source === 'loading' ? (
        <p>{t('gate.daily.loading')}</p>
      ) : active.length === 0 ? (
        <p data-testid="gate-parking-empty">{t('gate.daily.parking.noneActive')}</p>
      ) : (
        <ul className="flex min-w-0 flex-col gap-[var(--g-gap)]" aria-label={t('gate.daily.parking.title')}>
          {active.map(a => (
            <Row key={a.id} testId="gate-parking-row">
              <div className="min-w-0 flex-1 basis-[12rem]">
                <p className="text-[1.25rem] font-semibold break-words">
                  🅿 {a.slotCode} · {a.guestRegNo}
                </p>
                <p className="text-[var(--g-muted)] break-words">
                  {a.guestName}
                  {a.hostUnitLabel && ` · ${a.hostUnitLabel}`}
                  {a.guestEndsAt && ` · ${t('gate.daily.parking.until', { time: time(a.guestEndsAt) })}`}
                </p>
              </div>
              {a.overstay && <span className="g-chip g-tone-red">⏰ {t('gate.daily.parking.overstay')}</span>}
              {canEdit && (
                <button
                  type="button"
                  className="g-btn min-w-[8rem]"
                  aria-label={t('gate.daily.parking.checkOutOne', { regNo: a.guestRegNo })}
                  onClick={() => void checkOut(a.id)}
                >
                  ⇥ {t('gate.daily.parking.checkOut')}
                </button>
              )}
            </Row>
          ))}
        </ul>
      )}
      {list.data && (
        <p className="text-[var(--g-muted)]" data-testid="gate-parking-free">
          {t('gate.daily.parking.freeCount', { count: list.data.free.length })}
        </p>
      )}
      {(list.data?.bookingsToday.length ?? 0) > 0 && (
        <>
          <h2 className="text-[1.25rem] font-bold">{t('gate.daily.parking.bookings')}</h2>
          <ul className="flex min-w-0 flex-col gap-[var(--g-gap)]">
            {list.data!.bookingsToday.map(b => (
              <Row key={b.id} testId="gate-parking-booking">
                <p className="min-w-0 flex-1 break-words">
                  🅿 {b.slotCode} · {b.guestRegNo} · {b.guestName}
                  {b.hostUnitLabel && ` · ${b.hostUnitLabel}`} · {time(b.guestStartsAt)}–{time(b.guestEndsAt)}
                </p>
              </Row>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

function ParkGuest({
  free,
  onDone,
  onCancel,
}: {
  free: GuestSlots['free'];
  onDone: (k: MessageKey) => void;
  onCancel: () => void;
}) {
  const { t } = useT();
  const [inside, setInside] = useState<EntryDto[] | null>(null);
  const [entry, setEntry] = useState<EntryDto | null>(null);
  const [regNo, setRegNo] = useState('');
  const [slotId, setSlotId] = useState<number | null>(null);
  const [hours, setHours] = useState<number>(2);
  const keys = useActionKey();
  const [error, setError] = useState<ShownError | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    gateVisitorsService
      .listEntries({ status: ['INSIDE'], limit: 100, sortBy: 'checkedInAt', sortOrder: 'desc' })
      .then(r => live && setInside(r.data))
      .catch(e => live && (setInside([]), setError(shown(e))));
    return () => {
      live = false;
    };
  }, []);

  const send = async () => {
    const v = normaliseVehicle(regNo || entry?.vehicleNumber || '');
    if (!entry) return setError({ key: 'gate.daily.parking.err.visitor' });
    if (!v) return setError({ key: 'gate.visitor.err.vehicle' });
    setBusy(true);
    setError(null);
    try {
      const body = {
        visitorEntryId: entry.id,
        hostUnitId: entry.unitId,
        regNo: v,
        guestName: entry.visitor.name,
        ...(slotId ? { slotId } : {}),
        hours,
      };
      await gateDailyService.guestCheckIn(body, keys.keyFor('parking.guestCheckIn', body));
      keys.done();
      onDone('gate.daily.parking.parked');
    } catch (e) {
      setError(shown(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="flex min-w-0 flex-col gap-4" data-testid="gate-parking-park">
      <h2 className="text-[1.5rem] font-bold">{t('gate.daily.parking.park')}</h2>
      <span className="text-[1.125rem] font-semibold">{t('gate.daily.parking.visitor')}</span>
      {inside === null ? (
        <p>{t('gate.daily.loading')}</p>
      ) : inside.length === 0 ? (
        <p>{t('gate.inside.empty')}</p>
      ) : (
        <div className="grid min-w-0 grid-cols-1 gap-[var(--g-gap)] sm:grid-cols-2">
          {inside.map(e => (
            <button
              key={e.id}
              type="button"
              aria-pressed={entry?.id === e.id}
              className={`g-btn min-w-0 justify-start text-left break-words ${entry?.id === e.id ? 'g-tone-blue' : ''}`}
              onClick={() => {
                setEntry(e);
                setRegNo(e.vehicleNumber ?? '');
              }}
            >
              {e.visitor.name} · {e.unitLabel ?? '–'}
            </button>
          ))}
        </div>
      )}
      <Field id="gp-reg" label={t('gate.visitor.vehicle')} value={regNo} onChange={setRegNo} maxLength={16} />
      <div className="flex min-w-0 flex-wrap gap-[var(--g-gap)]">
        {PARKING_HOURS.map(h => (
          <button
            key={h}
            type="button"
            aria-pressed={hours === h}
            className={`g-btn ${hours === h ? 'g-tone-blue' : ''}`}
            onClick={() => setHours(h)}
          >
            {t('gate.visitor.parking.hours', { hours: h })}
          </button>
        ))}
      </div>
      {free.length > 0 && (
        <div
          className="flex min-w-0 flex-wrap gap-[var(--g-gap)]"
          aria-label={t('gate.daily.parking.pickSlot')}
        >
          {free.map(s => (
            <button
              key={s.id}
              type="button"
              aria-pressed={slotId === s.id}
              className={`g-btn ${slotId === s.id ? 'g-tone-blue' : ''}`}
              onClick={() => setSlotId(id => (id === s.id ? null : s.id))}
            >
              🅿 {s.slotCode}
            </button>
          ))}
        </div>
      )}
      <ErrorNote error={error} />
      <div className="flex flex-wrap gap-[var(--g-gap)]">
        <button
          type="button"
          className="g-btn g-btn-primary min-w-[12rem]"
          disabled={busy}
          onClick={() => void send()}
        >
          🅿 {t('gate.daily.parking.parkSave')}
        </button>
        <button type="button" className="g-btn min-w-[8rem]" onClick={onCancel}>
          {t('gate.visitor.cancel')}
        </button>
      </div>
    </section>
  );
}
