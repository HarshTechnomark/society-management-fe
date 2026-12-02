'use client';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { QrCode } from '@/components/auth/QrCode';
import { EmptyState } from '@/components/common/EmptyState';
import { ErrorState } from '@/components/common/ErrorState';
import { Page, PageHead } from '@/components/common/PageHead';
import { clockText } from '@/components/payments/CheckoutOptions';
import { Gate } from '@/components/setup/Gate';
import { AMENITY_FEATURE } from './AmenityPlanGate';
import { Alert } from '@/components/ui/Alert';
import { Button, buttonClasses } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Input } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { useToast } from '@/components/ui/Toast';
import { cx } from '@/components/ui/cx';
import { PERMISSIONS } from '@/constants/permissions';
import { useCountdown } from '@/hooks/useCountdown';
import { useFeature } from '@/hooks/useFeature';
import { useLoad } from '@/hooks/useLoad';
import { usePermission } from '@/hooks/usePermission';
import { useMe } from '@/lib/auth';
import { inr } from '@/lib/money';
import { amenitiesResidentService as svc } from '@/services/amenitiesResident.service';
import type { BookingShort, BookingWriteResult, MyBookingDetail } from '@/types/amenities';
import { BookingCheckout } from './BookingCheckout';
import { BookingDetailDialog } from './BookingDetailDialog';
import { amenityError, dayText, plainAmenityError, statusChip } from './format';
import { qrCache, type CachedPass } from './qrCache';

type Scope = 'UPCOMING' | 'PAST';
const CANCELLABLE = new Set(['WAITLISTED', 'PENDING_APPROVAL', 'HELD', 'CONFIRMED']);
const HAS_QR = new Set(['CONFIRMED', 'CHECKED_IN']);

/** Spec 11.5 My bookings: Upcoming and Past, QR (kept on the device for offline use), Pay now, Accept offer, Cancel, Add to calendar. */
export function MyBookingsScreen() {
  return (
    <Gate view={PERMISSIONS.resident.amenities.view} feature={AMENITY_FEATURE} readable title="My bookings">
      <Inner />
    </Gate>
  );
}

function passOf(d: MyBookingDetail): CachedPass | null {
  return d.checkInToken
    ? {
        bookingId: d.id,
        token: d.checkInToken,
        bookingNo: d.bookingNo,
        amenityName: d.amenityName,
        slotLabel: d.slotLabel,
        localDate: d.localDate,
        unitLabel: d.unitLabel,
        endAt: d.endAt,
      }
    : null;
}

function PassView({ pass, offline }: { pass: CachedPass; offline?: boolean }) {
  return (
    <div className="flex flex-col items-center gap-1.5 text-center">
      <QrCode value={pass.token} label={`Check-in QR code for ${pass.bookingNo}`} />
      <p className="text-[15px] font-bold">{pass.bookingNo}</p>
      <p className="text-[13.5px] text-muted">
        {pass.amenityName} · {dayText(pass.localDate)} · {pass.slotLabel}
        {pass.unitLabel ? ` · ${pass.unitLabel}` : ''}
      </p>
      <p className="text-[12.5px] text-muted">
        {offline ? 'Saved on this device. ' : ''}Show this at the facility. The guard can also use the booking
        number and your flat.
      </p>
    </div>
  );
}

function OfferCountdown({ until }: { until: string | null }) {
  const left = useCountdown(until);
  if (!until) return null;
  return (
    <span className="text-[13px] font-semibold text-[#6f4200]">
      {left > 0 ? `Offer ends in ${clockText(left)}` : 'Offer ended'}
    </span>
  );
}

type Dialog =
  | { kind: 'QR'; booking: BookingShort }
  | { kind: 'DETAIL'; id: number; booking?: BookingShort }
  | { kind: 'CANCEL'; booking: BookingShort }
  | { kind: 'PAY'; result: BookingWriteResult }
  | { kind: 'OFFER'; booking: BookingShort };

function Inner() {
  const { me } = useMe();
  const userId = me?.user.id ?? 0;
  const canAct = usePermission(PERMISSIONS.resident.amenities.create);
  const ics = useFeature('amenities.calendar_sync');
  const toast = useToast();
  const [scope, setScope] = useState<Scope>('UPCOMING');
  const [page, setPage] = useState(1);
  const list = useLoad(() => svc.bookings({ scope, page, limit: 20 }), `${scope}|${page}`);
  const params = useSearchParams();
  const linked = Number(params?.get('booking'));
  /** A notification or approval link (`/resident/bookings?booking=<id>`) opens that booking's detail. */
  const [dialog, setDialog] = useState<Dialog | null>(
    Number.isInteger(linked) && linked > 0 ? { kind: 'DETAIL', id: linked } : null,
  );
  const [busyId, setBusyId] = useState<number | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const saved = qrCache.list(userId);

  const pay = async (b: BookingShort) => {
    setBusyId(b.id);
    setProblem(null);
    try {
      const r = await svc.pay(b.id);
      if (r.booking.status === 'CONFIRMED') {
        toast.show('Payment received. Booking confirmed.');
        list.reload();
      } else setDialog({ kind: 'PAY', result: r });
    } catch (e) {
      setProblem(amenityError(e));
      list.reload();
    } finally {
      setBusyId(null);
    }
  };
  const addToCalendar = async (b: BookingShort) => {
    try {
      const blob = await svc.ics(b.id);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${b.bookingNo.replace(/\//g, '-')}.ics`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      setProblem(amenityError(e));
    }
  };

  const tab = (s: Scope, label: string) => (
    <button
      role="tab"
      aria-selected={scope === s}
      onClick={() => {
        setScope(s);
        setPage(1);
      }}
      className={cx(
        'rounded-full px-4 py-2 text-[14px] font-semibold',
        scope === s ? 'bg-navy text-[#FDF8EE]' : 'bg-white/60 hover:bg-white/90',
      )}
    >
      {label}
    </button>
  );
  const items = list.data?.items ?? [];

  return (
    <Page>
      <PageHead
        title="My bookings"
        sub="Your flat’s amenity bookings."
        actions={
          <Link href="/resident/amenities" className={buttonClasses('primary', 'sm')}>
            Book an amenity
          </Link>
        }
      />
      <div role="tablist" aria-label="Bookings" className="mb-3 flex gap-1.5">
        {tab('UPCOMING', 'Upcoming')}
        {tab('PAST', 'Past')}
      </div>
      {problem && <Alert tone="bad">{problem}</Alert>}
      {list.loading ? (
        <div className="skeleton h-32 w-full" />
      ) : list.error ? (
        <>
          <ErrorState
            error={plainAmenityError(list.error)}
            action={<Button onClick={list.reload}>Try again</Button>}
          />
          {saved.length > 0 && (
            <section aria-label="Saved QR codes" className="glass mt-3 grid gap-4 p-4">
              <h2 className="text-[17px] font-bold">Saved QR codes</h2>
              {saved.map(p => (
                <PassView key={p.bookingId} pass={p} offline />
              ))}
            </section>
          )}
        </>
      ) : items.length === 0 ? (
        <EmptyState
          title={scope === 'UPCOMING' ? 'No upcoming bookings' : 'No past bookings'}
          text="Book the clubhouse, courts or guest room from Amenities."
        />
      ) : (
        <ul className="grid gap-2.5">
          {items.map(b => {
            const [label, tone] = statusChip(b);
            const offer = b.status === 'HELD' && b.holdReason === 'OFFER';
            const payNow = b.status === 'HELD' && b.holdReason === 'PAYMENT';
            return (
              <li key={b.id} className="glass p-3.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-[16px] font-bold">{b.amenityName}</p>
                    <p className="text-[13.5px] text-muted">
                      {dayText(b.localDate)} · {b.slotLabel}
                      {b.unitLabel ? ` · ${b.unitLabel}` : ''}
                    </p>
                    <p className="text-[12.5px] text-muted">
                      {b.bookingNo} · {b.headcount} {b.headcount === 1 ? 'person' : 'people'}
                      {b.feePaise > 0 ? ` · Fee ${inr(b.feePaise)}` : ''}
                    </p>
                  </div>
                  <Chip tone={tone}>{label}</Chip>
                </div>
                {offer && <OfferCountdown until={b.holdExpiresAt} />}
                <div className="mt-2.5 flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    variant="glass"
                    onClick={() => setDialog({ kind: 'DETAIL', id: b.id, booking: b })}
                  >
                    Details
                  </Button>
                  {HAS_QR.has(b.status) && (
                    <Button size="sm" onClick={() => setDialog({ kind: 'QR', booking: b })}>
                      Show QR
                    </Button>
                  )}
                  {canAct && payNow && (
                    <Button size="sm" loading={busyId === b.id} onClick={() => void pay(b)}>
                      Pay now
                    </Button>
                  )}
                  {canAct && offer && (
                    <Button size="sm" variant="gold" onClick={() => setDialog({ kind: 'OFFER', booking: b })}>
                      Accept offer
                    </Button>
                  )}
                  {ics && HAS_QR.has(b.status) && (
                    <Button size="sm" variant="glass" onClick={() => void addToCalendar(b)}>
                      Add to calendar
                    </Button>
                  )}
                  {canAct && scope === 'UPCOMING' && CANCELLABLE.has(b.status) && (
                    <Button
                      size="sm"
                      variant="danger-soft"
                      onClick={() => setDialog({ kind: 'CANCEL', booking: b })}
                    >
                      Cancel
                    </Button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {(list.data?.totalPages ?? 1) > 1 && (
        <div className="mt-3 flex items-center justify-between">
          <Button size="sm" variant="glass" disabled={page <= 1} onClick={() => setPage(p => p - 1)}>
            Previous
          </Button>
          <span className="text-[13px] text-muted">
            Page {page} of {list.data?.totalPages}
          </span>
          <Button
            size="sm"
            variant="glass"
            disabled={page >= (list.data?.totalPages ?? 1)}
            onClick={() => setPage(p => p + 1)}
          >
            Next
          </Button>
        </div>
      )}
      {dialog?.kind === 'QR' && (
        <QrDialog booking={dialog.booking} userId={userId} onClose={() => setDialog(null)} />
      )}
      {dialog?.kind === 'DETAIL' && (
        <BookingDetailDialog id={dialog.id} booking={dialog.booking} onClose={() => setDialog(null)} />
      )}
      {dialog?.kind === 'CANCEL' && (
        <CancelDialog
          booking={dialog.booking}
          onClose={() => setDialog(null)}
          onDone={msg => {
            qrCache.remove(userId, dialog.booking.id);
            setDialog(null);
            toast.show(msg);
            list.reload();
          }}
        />
      )}
      {dialog?.kind === 'OFFER' && (
        <OfferDialog
          booking={dialog.booking}
          onClose={() => setDialog(null)}
          onDone={r => {
            list.reload();
            if (r.booking.status === 'HELD' && r.booking.holdReason === 'PAYMENT')
              setDialog({ kind: 'PAY', result: r });
            else {
              setDialog(null);
              toast.show(r.message ?? 'Offer accepted');
            }
          }}
        />
      )}
      {dialog?.kind === 'PAY' && (
        <Modal
          open
          onClose={() => {
            setDialog(null);
            list.reload();
          }}
          title="Complete your payment"
          description={`${dialog.result.booking.amenityName} · ${dialog.result.booking.slotLabel}`}
        >
          <BookingCheckout result={dialog.result} />
        </Modal>
      )}
    </Page>
  );
}

/** Loads the detail (with `checkInToken`) and keeps the pass on the device; offline, the saved pass is shown. */
function QrDialog({
  booking,
  userId,
  onClose,
}: {
  booking: BookingShort;
  userId: number;
  onClose: () => void;
}) {
  const d = useLoad(async () => {
    try {
      const detail = await svc.booking(booking.id);
      const pass = passOf(detail);
      if (pass) qrCache.save(userId, pass);
      return { pass, offline: false };
    } catch (e) {
      const cached = qrCache.get(userId, booking.id);
      if (cached) return { pass: cached, offline: true };
      throw e;
    }
  }, `qr-${booking.id}`);
  return (
    <Modal open onClose={onClose} title="Booking QR code" description={booking.amenityName}>
      {d.loading ? (
        <div className="skeleton mx-auto h-[192px] w-[192px]" />
      ) : d.error ? (
        <Alert tone="bad">{amenityError(d.error)}</Alert>
      ) : d.data?.pass ? (
        <PassView pass={d.data.pass} offline={d.data.offline} />
      ) : (
        <Alert tone="info">This booking has no QR code now.</Alert>
      )}
    </Modal>
  );
}

/** Cancel with the refund preview of the detail (8.11 `refundPreview`). */
function CancelDialog({
  booking,
  onClose,
  onDone,
}: {
  booking: BookingShort;
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const d = useLoad(() => svc.booking(booking.id), `cancel-${booking.id}`);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const detail = d.data;
  const rp = detail?.refundPreview ?? null;
  const reasonOk = reason.trim() === '' || reason.trim().length >= 5;
  const go = async () => {
    if (!detail) return;
    setBusy(true);
    setProblem(null);
    try {
      const r = await svc.cancel(booking.id, {
        version: detail.version,
        ...(reason.trim() ? { reason: reason.trim() } : {}),
      });
      onDone(
        r.creditedPaise > 0
          ? `Booking cancelled. ${inr(r.creditedPaise)} credited to your flat.`
          : 'Booking cancelled.',
      );
    } catch (e) {
      setProblem(amenityError(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      open
      onClose={() => {
        if (!busy) onClose();
      }}
      title="Cancel booking"
      description={`${booking.amenityName} · ${dayText(booking.localDate)} · ${booking.slotLabel}`}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Keep booking
          </Button>
          <Button
            variant="danger"
            loading={busy}
            disabled={!detail || !reasonOk || (detail.status === 'CONFIRMED' && !rp)}
            onClick={() => void go()}
          >
            Cancel booking
          </Button>
        </>
      }
    >
      {problem && <Alert tone="bad">{problem}</Alert>}
      {d.loading ? (
        <div className="skeleton h-20 w-full" />
      ) : d.error ? (
        <Alert tone="bad">{amenityError(d.error)}</Alert>
      ) : detail ? (
        <div className="grid gap-3">
          {detail.status === 'CONFIRMED' && !rp ? (
            <Alert tone="warn">It is too late to cancel this booking.</Alert>
          ) : rp ? (
            <Alert tone="info">
              {rp.creditPaise > 0
                ? `You get ${inr(rp.creditPaise)} back (${Math.round(Number(rp.refundPct))} % of the fee), credited to your flat.`
                : Number(rp.refundPct) > 0
                  ? `Refund ${Math.round(Number(rp.refundPct))} % (nothing was charged yet).`
                  : 'No refund of the fee at this point.'}
            </Alert>
          ) : (
            <Alert tone="info">Nothing has been charged; cancelling frees the slot.</Alert>
          )}
          {detail.depositPaise > 0 && detail.depositStatus === 'HELD' && (
            <p className="text-[13.5px] text-muted">
              Your deposit of {inr(detail.depositPaise)} is refunded separately by the society office.
            </p>
          )}
          <Input
            label="Reason (optional)"
            value={reason}
            maxLength={500}
            error={reasonOk ? undefined : 'Write 5 or more letters, or leave it empty.'}
            onChange={e => setReason(e.target.value)}
          />
        </div>
      ) : null}
    </Modal>
  );
}

/** Accept a waitlist offer (8.13); the purpose is asked only when the API says it is needed. */
function OfferDialog({
  booking,
  onClose,
  onDone,
}: {
  booking: BookingShort;
  onClose: () => void;
  onDone: (r: BookingWriteResult) => void;
}) {
  const [purpose, setPurpose] = useState('');
  const [askPurpose, setAskPurpose] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const go = async () => {
    setBusy(true);
    setProblem(null);
    try {
      const r = await svc.acceptOffer(booking.id, {
        version: booking.version,
        ...(purpose.trim() ? { purpose: purpose.trim() } : {}),
      });
      onDone(r);
    } catch (e) {
      const err = e as { code?: string; errors?: { field: string }[] };
      if (err.code === 'VALIDATION_FAILED' && err.errors?.some(x => x.field === 'purpose')) {
        setAskPurpose(true);
        setProblem('Tell the committee the purpose of this booking.');
      } else setProblem(amenityError(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      open
      onClose={() => {
        if (!busy) onClose();
      }}
      title="Accept the offer"
      description={`${booking.amenityName} · ${dayText(booking.localDate)} · ${booking.slotLabel}`}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Not now
          </Button>
          <Button loading={busy} disabled={askPurpose && purpose.trim().length < 3} onClick={() => void go()}>
            Accept offer
          </Button>
        </>
      }
    >
      {problem && <Alert tone="bad">{problem}</Alert>}
      <p className="mb-2 text-[14px]">
        The slot you waited for is free. Accept it before the offer ends
        {booking.feePaise > 0 ? `; the fee is ${inr(booking.feePaise)}` : ''}.
      </p>
      <OfferCountdown until={booking.holdExpiresAt} />
      {askPurpose && (
        <Input label="Purpose" value={purpose} maxLength={200} onChange={e => setPurpose(e.target.value)} />
      )}
    </Modal>
  );
}
