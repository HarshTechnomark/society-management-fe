'use client';
import { useEffect, useState, type FormEvent } from 'react';
import { EmptyState } from '@/components/common/EmptyState';
import { ErrorState } from '@/components/common/ErrorState';
import { Card, Page, PageHead } from '@/components/common/PageHead';
import { Gate } from '@/components/setup/Gate';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Input } from '@/components/ui/Input';
import { cx } from '@/components/ui/cx';
import { PERMISSIONS } from '@/constants/permissions';
import { useLoad } from '@/hooks/useLoad';
import { usePermission } from '@/hooks/usePermission';
import { ApiError } from '@/lib/apiClient';
import {
  amenitiesGateService as svc,
  type GateCheckInInput,
  type GateCheckInResult,
} from '@/services/amenitiesGate.service';
import type { GateBooking } from '@/types/amenities';
import { STATUS_CHIP, clockIST } from '../resident/format';
import { QrScanner } from './QrScanner';

const TOKEN = /^[A-Z2-7]{32}$/;
const BOOKING_NO = /^BKG\/\d{4}-\d{2}\/\d{4,8}$/;
const REFRESH_MS = 60_000;

type Outcome = { tone: 'ok' | 'warn' | 'bad'; title: string; text?: string };

const GATE_TEXT: Record<string, string> = {
  CHECKIN_TOKEN_INVALID: 'Booking not found. Check the number and the flat.',
  INVALID_STATE: 'Cancelled or closed booking. Do not allow entry.',
  BOOKING_NOT_FOUND: 'Booking not found.',
  DEVICE_NOT_PAIRED: 'This browser is not a paired gate device. Ask the office to pair it.',
  DEVICE_REVOKED: 'This gate device was switched off by the office.',
  RATE_LIMITED: 'Too many tries. Wait a moment and try again.',
  PERMISSION_DENIED: 'You are not allowed to check in bookings.',
  FEATURE_NOT_IN_PLAN: 'Amenity check-in is not part of the society’s plan.',
  VALIDATION_FAILED: 'Enter the booking number like BKG/2026-27/000123 and the flat.',
  STALE_VERSION: 'The booking changed. Refresh the list and try again.',
};

/** Maps the check-in answer to the three result banners of spec 11.6. */
export function outcomeOf(e: unknown): Outcome {
  if (!(e instanceof ApiError))
    return { tone: 'bad', title: 'No connection', text: 'Check-in needs a connection. Try again.' };
  if (e.code === 'CHECKIN_WINDOW_CLOSED') {
    const d = (e.errors?.[0] ?? {}) as Record<string, unknown>;
    const from = typeof d.allowedFrom === 'string' ? d.allowedFrom : null;
    const until = typeof d.allowedUntil === 'string' ? d.allowedUntil : null;
    if (from && Date.parse(from) > Date.now())
      return { tone: 'warn', title: `Too early, allowed from ${clockIST(from)}` };
    if (until) return { tone: 'bad', title: `Too late, the booking ended at ${clockIST(until)}` };
    return { tone: 'warn', title: 'Outside the check-in time' };
  }
  return { tone: 'bad', title: GATE_TEXT[e.code] ?? e.message };
}

const BANNER: Record<Outcome['tone'], string> = {
  ok: 'bg-[#dcefe5] text-[#14583a]',
  warn: 'bg-[#f6e6c9] text-[#6f4200]',
  bad: 'bg-[#f6dcda] text-[#8a1d17]',
};

/** Spec 11.6 guard amenity check-in (module 27 hosts it later): today's list, Scan QR, booking number fallback. */
export function GateAmenitiesScreen() {
  return (
    <Gate view={PERMISSIONS.gate.amenities.view} title="amenity check-in">
      <Inner />
    </Gate>
  );
}

function Inner() {
  const canEdit = usePermission(PERMISSIONS.gate.amenities.edit);
  const canNoShow = usePermission(PERMISSIONS.amenities.bookings.edit);
  const list = useLoad(() => svc.today(), 'gate-amenities');
  const [rows, setRows] = useState<GateBooking[] | null>(null);
  const [scanning, setScanning] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [no, setNo] = useState('');
  const [flat, setFlat] = useState('');
  const [heads, setHeads] = useState('');
  const [now, setNow] = useState(() => Date.now());

  // quiet refresh so bookings made during the shift appear
  useEffect(() => {
    const t = setInterval(() => {
      setNow(Date.now());
      svc
        .today()
        .then(setRows)
        .catch(() => {});
    }, REFRESH_MS);
    return () => clearInterval(t);
  }, []);
  const items = rows ?? list.data ?? [];

  const refresh = () => {
    setRows(null);
    list.reload();
  };
  const run = async (key: string, body: GateCheckInInput) => {
    setBusy(key);
    setOutcome(null);
    try {
      const r: GateCheckInResult = await svc.checkIn(body);
      const people = r.actualHeadcount ?? r.headcount;
      setOutcome({
        tone: 'ok',
        title: 'Checked in',
        text: `${r.amenityName} · ${r.unitLabel ?? ''} · ${r.slotLabel} · ${people} ${people === 1 ? 'person' : 'people'}`,
      });
      setNo('');
      setFlat('');
      setHeads('');
      refresh();
    } catch (e) {
      setOutcome(outcomeOf(e));
    } finally {
      setBusy(null);
    }
  };
  const headcount = () =>
    /^\d+$/.test(heads) && Number(heads) > 0 ? { actualHeadcount: Number(heads) } : {};
  const scanned = (text: string) => {
    setScanning(false);
    const token = text.trim().toUpperCase();
    if (!TOKEN.test(token)) {
      setOutcome({ tone: 'bad', title: 'This QR code is not a booking pass' });
      return;
    }
    void run('qr', { qrToken: token, ...headcount() });
  };
  const byNumber = (e: FormEvent) => {
    e.preventDefault();
    void run('form', { bookingNo: no.trim().toUpperCase(), unitLabel: flat.trim(), ...headcount() });
  };
  const noShow = async (b: GateBooking) => {
    setBusy(`ns-${b.id}`);
    setOutcome(null);
    try {
      await svc.noShow(b.id);
      setOutcome({ tone: 'warn', title: `${b.bookingNo} marked no-show` });
      refresh();
    } catch (e) {
      setOutcome(outcomeOf(e));
    } finally {
      setBusy(null);
    }
  };
  const numberOk = BOOKING_NO.test(no.trim().toUpperCase()) && flat.trim().length > 0;

  return (
    <Page>
      <PageHead
        title="Amenity check-in"
        sub="Today’s bookings. Scan the resident’s QR code or enter the booking number with the flat."
        actions={
          <Button variant="glass" size="sm" onClick={refresh}>
            Refresh
          </Button>
        }
      />
      {outcome && (
        <div
          role={outcome.tone === 'ok' ? 'status' : 'alert'}
          className={cx('mb-4 rounded-2xl px-4 py-4 text-center', BANNER[outcome.tone])}
        >
          <p className="text-[22px] font-bold">{outcome.title}</p>
          {outcome.text && <p className="mt-1 text-[15px]">{outcome.text}</p>}
        </div>
      )}
      {canEdit && (
        <Card className="mb-4">
          {scanning ? (
            <QrScanner onResult={scanned} onClose={() => setScanning(false)} />
          ) : (
            <Button
              block
              loading={busy === 'qr'}
              onClick={() => setScanning(true)}
              className="h-16 text-[18px]"
            >
              Scan QR
            </Button>
          )}
          <form
            onSubmit={byNumber}
            aria-label="Enter booking number"
            className="mt-4 grid gap-2 sm:grid-cols-[2fr_1fr_1fr_auto] sm:items-end"
          >
            <Input
              label="Booking number"
              value={no}
              placeholder="BKG/2026-27/000123"
              autoCapitalize="characters"
              onChange={e => setNo(e.target.value)}
            />
            <Input
              label="Flat"
              value={flat}
              placeholder="A-1203"
              maxLength={20}
              onChange={e => setFlat(e.target.value)}
            />
            <Input
              label="People (optional)"
              inputMode="numeric"
              value={heads}
              onChange={e => setHeads(e.target.value.replace(/\D/g, ''))}
            />
            <Button type="submit" loading={busy === 'form'} disabled={!numberOk}>
              Check in
            </Button>
          </form>
        </Card>
      )}
      <Card title="Today">
        {list.loading && !rows ? (
          <div className="skeleton h-32 w-full" />
        ) : list.error && !rows ? (
          <ErrorState error={list.error} action={<Button onClick={refresh}>Try again</Button>} />
        ) : items.length === 0 ? (
          <EmptyState title="No bookings today" text="Confirmed amenity bookings for today show here." />
        ) : (
          <ul aria-label="Today’s bookings" className="grid gap-2">
            {items.map(b => {
              const [label, tone] = STATUS_CHIP[b.status] ?? [b.status, 'neutral'];
              return (
                <li key={b.id} className="flex flex-wrap items-center gap-3 rounded-2xl bg-white/60 p-3">
                  <p className="w-[110px] shrink-0 text-[17px] font-bold tabular-nums">
                    {clockIST(b.startAt)}–{clockIST(b.endAt)}
                  </p>
                  <div className="min-w-0 flex-1">
                    <p className="text-[16px] font-bold">
                      {b.amenityName} · {b.unitLabel ?? 'Society'}
                    </p>
                    <p className="text-[13.5px] text-muted">
                      {b.bookerFirstName ?? ''}
                      {b.bookerFirstName ? ' · ' : ''}
                      {b.headcount} {b.headcount === 1 ? 'person' : 'people'} · {b.bookingNo}
                    </p>
                  </div>
                  <Chip tone={tone}>{label}</Chip>
                  {canEdit && b.status === 'CONFIRMED' && b.unitLabel && (
                    <Button
                      size="sm"
                      loading={busy === `row-${b.id}`}
                      aria-label={`Check in ${b.bookingNo}`}
                      onClick={() =>
                        void run(`row-${b.id}`, { bookingNo: b.bookingNo, unitLabel: b.unitLabel! })
                      }
                    >
                      Check in
                    </Button>
                  )}
                  {canNoShow && b.status === 'CONFIRMED' && Date.parse(b.startAt) <= now && (
                    <Button
                      size="sm"
                      variant="danger-soft"
                      loading={busy === `ns-${b.id}`}
                      aria-label={`Mark no-show ${b.bookingNo}`}
                      onClick={() => void noShow(b)}
                    >
                      No-show
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </Page>
  );
}
