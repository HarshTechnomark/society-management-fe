'use client';
/**
 * F17 Amenity check-in (spec 27 5.7, BE README 9.8, module 18). Check-in is ONLINE ONLY: the booking QR (camera,
 * `BarcodeDetector`) or the booking number plus flat. Today's list is stored (sealed) for offline reading, replaced
 * on every fetch and refetched after a check-in. `Idempotency-Key` is made once per attempt.
 */
import { useState } from 'react';
import { PERMISSIONS } from '@/constants/permissions';
import { useActionKey } from './actionKey';
import { useT } from '@/lib/i18n';
import { gateDailyService } from '@/services/gate/daily.service';
import type { BootstrapUnit } from '@/types/gate';
import { useGatePermission, useOnline } from '../home/hooks';
import { failureOf } from '../visitors/errorText';
import { FlatPicker } from '../visitors/FlatPicker';
import { useUnits } from '../visitors/useUnits';
import { DailyScreen, ErrorNote, Field, Row, SourceNote, useClock, type ShownError } from './DailyScreen';
import { dailyCodeKey } from './errorText';
import { useCachedList } from './listCache';
import { amenityToken, normaliseBookingNo } from './rules';
import { ScanButton, type ScanOptions } from './ScanButton';
import type { AmenityBooking, AmenityCheckInResult } from './types';

const P = PERMISSIONS.gate.amenities;

export function AmenityScreen(props: ScanOptions = {}) {
  return (
    <DailyScreen
      titleKey="gate.daily.amenity.title"
      feature="amenityCheckIn"
      perm={P.view}
      testId="gate-amenity"
    >
      <AmenityBody {...props} />
    </DailyScreen>
  );
}

function AmenityBody(scan: ScanOptions) {
  const { t } = useT();
  const online = useOnline();
  const canEdit = useGatePermission(P.edit);
  const time = useClock();
  const { units } = useUnits();
  const list = useCachedList<AmenityBooking[]>('amenityToday', () => gateDailyService.amenityToday());
  const [bookingNo, setBookingNo] = useState('');
  const [unit, setUnit] = useState<BootstrapUnit | null>(null);
  const keys = useActionKey();
  const [done, setDone] = useState<AmenityCheckInResult | null>(null);
  const [error, setError] = useState<ShownError | null>(null);
  const [busy, setBusy] = useState(false);

  const checkIn = async (body: { qrToken: string } | { bookingNo: string; unitLabel: string }) => {
    setBusy(true);
    setError(null);
    setDone(null);
    try {
      setDone(await gateDailyService.amenityCheckIn(body, keys.keyFor('amenity.checkIn', body)));
      keys.done();
      setBookingNo('');
      setUnit(null);
      void list.reload();
    } catch (e) {
      const f = failureOf(e);
      setError({
        key: f.code === 'OFFLINE' ? 'gate.daily.onlineOnly' : dailyCodeKey(f.code),
        requestId: f.requestId,
      });
    } finally {
      setBusy(false);
    }
  };

  const byNumber = () => {
    const no = normaliseBookingNo(bookingNo);
    if (!no || !unit) return setError({ key: 'gate.daily.amenity.err.number' });
    void checkIn({ bookingNo: no, unitLabel: unit.label });
  };

  const rows = list.data ?? [];
  return (
    <div className="flex min-w-0 flex-col gap-4">
      {canEdit &&
        (online ? (
          <section
            className="flex min-w-0 flex-col gap-3"
            aria-label={t('gate.daily.amenity.checkIn')}
            data-testid="gate-amenity-form"
          >
            <h2 className="text-[1.25rem] font-bold">{t('gate.daily.amenity.checkIn')}</h2>
            <ScanButton
              {...scan}
              disabled={busy}
              onResult={text => {
                const token = amenityToken(text);
                if (token) void checkIn({ qrToken: token });
                else setError({ key: 'gate.daily.err.bookingNotFound' });
              }}
            />
            <Field
              id="am-no"
              label={t('gate.daily.amenity.bookingNo')}
              value={bookingNo}
              onChange={setBookingNo}
              placeholder="BKG/2026-27/000123"
              maxLength={24}
            />
            <span className="text-[1.125rem] font-semibold">{t('gate.visitor.flat.label')}</span>
            <FlatPicker units={units} value={unit?.id ?? null} onChange={setUnit} />
            <button type="button" className="g-btn g-btn-primary max-w-md" disabled={busy} onClick={byNumber}>
              ✓ {t('gate.daily.amenity.checkInSave')}
            </button>
          </section>
        ) : (
          <p role="status" className="g-tone-amber rounded-2xl p-4" data-testid="gate-daily-online-only">
            ⚠ {t('gate.daily.amenity.offline')}
          </p>
        ))}
      {done && (
        <p role="status" className="g-tone-ok rounded-2xl p-3 font-semibold" data-testid="gate-amenity-done">
          ✓{' '}
          {t('gate.daily.amenity.done', {
            amenity: done.amenityName,
            flat: done.unitLabel,
            slot: done.slotLabel ?? '',
          })}
        </p>
      )}
      <ErrorNote error={error} />
      <h2 className="text-[1.25rem] font-bold">{t('gate.daily.amenity.today')}</h2>
      <SourceNote source={list.source} at={list.at} />
      {list.source === 'loading' ? (
        <p>{t('gate.daily.loading')}</p>
      ) : rows.length === 0 ? (
        list.source !== 'none' && <p data-testid="gate-amenity-empty">{t('gate.daily.amenity.empty')}</p>
      ) : (
        <ul className="flex min-w-0 flex-col gap-[var(--g-gap)]" aria-label={t('gate.daily.amenity.today')}>
          {rows.map(b => (
            <Row key={b.id} testId="gate-amenity-row">
              <div className="min-w-0 flex-1 basis-[12rem]">
                <p className="text-[1.25rem] font-semibold break-words">
                  {b.amenityName} · {b.unitLabel}
                </p>
                <p className="text-[var(--g-muted)] break-words">
                  {time(b.startAt)}–{time(b.endAt)} · {b.bookingNo}
                  {b.bookerFirstName && ` · ${b.bookerFirstName}`}
                  {b.headcount ? ` · ${t('gate.daily.amenity.people', { count: b.headcount })}` : ''}
                </p>
              </div>
              <span className={`g-chip ${b.status === 'CHECKED_IN' ? 'g-tone-ok' : ''}`}>
                {b.status === 'CHECKED_IN'
                  ? `✓ ${t('gate.daily.amenity.checkedIn')}`
                  : b.status === 'CONFIRMED'
                    ? `◷ ${t('gate.daily.amenity.booked')}`
                    : `– ${t('gate.daily.amenity.closed')}`}
              </span>
            </Row>
          ))}
        </ul>
      )}
    </div>
  );
}
