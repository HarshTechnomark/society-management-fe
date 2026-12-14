'use client';
/**
 * RSVP panel of the event detail (spec 26 section 11.3, 6.4, BR-26-31 to 36): Going / Maybe / Not going, the guests
 * stepper (0 to `maxGuestsPerRsvp`), "2 heads × ₹250 = ₹500, billed to B-1204", a fee confirmation before Going on a
 * per-head event, the waitlist notice and position, "Cancel RSVP" until the deadline (a billed fee is cancelled or
 * credited), the flat picker for people with more than one flat, and the error codes of 8.17.
 */
import Link from 'next/link';
import { useState, useSyncExternalStore } from 'react';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { cx } from '@/components/ui/cx';
import { Modal } from '@/components/ui/Modal';
import { Select } from '@/components/ui/Select';
import { useLoad } from '@/hooks/useLoad';
import { useT } from '@/lib/i18n';
import { residentHref } from '@/lib/resident/routes';
import { unitsStore } from '@/lib/resident/units';
import { communityErrorText, isWriteBlocked } from '@/services/community/errors';
import { eventsService } from '@/services/community/events.service';
import type { CommunityConfig, CommunityEvent, RsvpInput, RsvpResult } from '@/types/community';
import { formatDate, formatDateTime, rupees } from '../../format';
import { ACTIVE_RSVP, rsvpClosesAt, rsvpLine, rsvpOpen } from './eventUtil';

type Choice = RsvpInput['status'];

/** Flat labels from the module 25 flats store (no extra call; falls back to "Flat <id>"). */
function useUnitLabel() {
  const s = useSyncExternalStore(unitsStore.subscribe, unitsStore.get, unitsStore.get);
  return (id: number | null | undefined) =>
    id == null ? null : (s.units?.find(u => u.unitId === id)?.label ?? null);
}

export function RsvpPanel({
  event: e,
  config,
  onSaved,
  onConfigStale,
}: {
  event: CommunityEvent;
  config: CommunityConfig | null;
  /** Called with the PUT answer; the detail reloads the event. */
  onSaved: (r: RsvpResult) => void;
  /** A write-blocked answer (no flat, role, ban): the frame reloads `/community/config`. */
  onConfigStale: () => void;
}) {
  const { t } = useT();
  const unitLabel = useUnitLabel();
  const mine = e.myRsvp;
  const billed = !!mine && mine.feeState !== 'NONE' && mine.feeState !== 'CANCELLED' && mine.feePaise > 0;
  // a per-head fee stays BILLED on the RSVP after payment: ask the bill itself (a failure keeps the billed text)
  const billId = billed && mine.feeState === 'BILLED' && mine.invoiceId != null ? mine.invoiceId : null;
  const bill = useLoad(
    () => (billId != null ? eventsService.feeInvoiceStatus(billId).catch(() => null) : Promise.resolve(null)),
    billId,
  );
  const paid = billed && (mine.feeState === 'PAID' || bill.data === 'PAID');
  const [guests, setGuests] = useState(mine?.status === 'GOING' ? mine.guestCount : 0);
  const [unitId, setUnitId] = useState<number | null>(config?.defaultUnitId ?? config?.unitIds[0] ?? null);
  const [busy, setBusy] = useState<Choice | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<RsvpResult | null>(null);
  const [confirm, setConfirm] = useState<'fee' | 'cancel' | null>(null);

  const open = rsvpOpen(e);
  const canWrite = config?.canWrite ?? false;
  const heads = guests + 1;
  const perHead = e.fee.mode === 'PER_HEAD' ? (e.fee.perHeadPaise ?? 0) : 0;
  const isGoing = mine?.status === 'GOING';
  const guestsLocked = isGoing && billed;
  const guestsChanged = isGoing && guests !== mine.guestCount;
  const multiFlat = (config?.unitIds.length ?? 0) > 1;
  const flat = unitLabel(unitId) ?? (unitId != null ? t('community.rsvp.flatId', { id: unitId }) : null);
  // seats the caller would need beyond the ones they already hold
  const held = isGoing ? mine.headCount : 0;
  const short = e.seatsLeft != null && heads - held > e.seatsLeft;

  async function send(status: Choice) {
    setConfirm(null);
    setBusy(status);
    setError(null);
    try {
      const body: RsvpInput = { status };
      if (status === 'GOING') body.guestCount = guests;
      if (multiFlat && unitId != null && !billed) body.unitId = unitId;
      const r = await eventsService.rsvp(e.id, body);
      setResult(r);
      onSaved(r);
    } catch (err) {
      setError(communityErrorText(err));
      if (isWriteBlocked(err)) onConfigStale();
    } finally {
      setBusy(null);
    }
  }

  function going() {
    if (isGoing && !guestsChanged) return;
    if (perHead > 0 && !billed) setConfirm('fee');
    else void send('GOING');
  }
  function notGoing() {
    if (mine && ACTIVE_RSVP.includes(mine.status) && (billed || mine.status !== 'MAYBE'))
      setConfirm('cancel');
    else void send('NOT_GOING');
  }

  const choice = (status: Choice, label: string, onClick: () => void, disabled: boolean) => (
    <Button
      variant={mine?.status === status ? 'primary' : 'glass'}
      size="sm"
      aria-pressed={mine?.status === status}
      loading={busy === status}
      disabled={!!busy || disabled}
      onClick={onClick}
      className="flex-1"
    >
      {label}
    </Button>
  );

  return (
    <section className="glass flex flex-col gap-3 p-4" aria-labelledby="rsvp-title" data-testid="rsvp-panel">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="rsvp-title" className="text-[16px] font-bold">
          {t('community.rsvp.title')}
        </h2>
        {mine && mine.status !== 'NOT_GOING' && mine.status !== 'CANCELLED' && (
          <span className="text-[13px] font-semibold" data-testid="rsvp-current">
            {rsvpLine(mine.status, mine.headCount, mine.waitlistPosition, t)}
          </span>
        )}
      </div>

      {mine?.status === 'WAITLISTED' && (
        <Alert tone="warn">
          {mine.waitlistPosition != null
            ? t('community.rsvp.waitlistNotice', { n: mine.waitlistPosition })
            : t('community.rsvp.waitlistNoticeNoPos')}
        </Alert>
      )}

      {!open ? (
        <p className="text-[13.5px] text-muted" data-testid="rsvp-closed">
          {e.status === 'PUBLISHED' ? t('community.rsvp.closed') : t('community.rsvp.notOpen')}
        </p>
      ) : (
        <>
          <div className="flex gap-2">
            {choice(
              'GOING',
              guestsChanged ? t('community.rsvp.saveGuests') : t('community.status.GOING'),
              going,
              !canWrite,
            )}
            {choice('MAYBE', t('community.status.MAYBE'), () => void send('MAYBE'), !canWrite)}
            {choice('NOT_GOING', t('community.status.NOT_GOING'), notGoing, false)}
          </div>

          {e.maxGuestsPerRsvp > 0 && (
            <div className="flex flex-wrap items-center gap-3">
              <span className="text-[13.5px] font-semibold" id="guests-label">
                {t('community.rsvp.guests')}
              </span>
              <div className="flex items-center gap-2" role="group" aria-labelledby="guests-label">
                <Stepper
                  label={t('community.rsvp.fewerGuests')}
                  disabled={guestsLocked || guests <= 0}
                  onClick={() => setGuests(g => Math.max(0, g - 1))}
                >
                  −
                </Stepper>
                <output className="min-w-[2ch] text-center text-[16px] font-bold" data-testid="guest-count">
                  {guests}
                </output>
                <Stepper
                  label={t('community.rsvp.moreGuests')}
                  disabled={guestsLocked || guests >= e.maxGuestsPerRsvp}
                  onClick={() => setGuests(g => Math.min(e.maxGuestsPerRsvp, g + 1))}
                >
                  +
                </Stepper>
              </div>
              <span className="text-[12.5px] text-muted">
                {t('community.rsvp.guestsMax', { n: e.maxGuestsPerRsvp })}
              </span>
            </div>
          )}
          {guestsLocked && <p className="text-[12.5px] text-muted">{t('community.rsvp.guestsLocked')}</p>}

          {perHead > 0 && (
            <p className="text-[13.5px]" data-testid="rsvp-fee-line">
              {flat
                ? t('community.rsvp.feeLine', {
                    n: heads,
                    each: rupees(perHead),
                    total: rupees(perHead * heads),
                    flat,
                  })
                : t('community.rsvp.feeLineNoFlat', {
                    n: heads,
                    each: rupees(perHead),
                    total: rupees(perHead * heads),
                  })}
            </p>
          )}
          {short && !isGoing && (
            <p className="text-[12.5px] text-muted">
              {e.allowWaitlist ? t('community.rsvp.willWaitlist') : t('community.rsvp.notEnough')}
            </p>
          )}
          {multiFlat && !billed && (
            <Select
              label={t('community.rsvp.flat')}
              value={unitId != null ? String(unitId) : ''}
              onChange={ev => setUnitId(Number(ev.target.value))}
              options={(config?.unitIds ?? []).map(id => ({
                value: String(id),
                label: unitLabel(id) ?? t('community.rsvp.flatId', { id }),
              }))}
            />
          )}
          <p className="text-[12.5px] text-muted">
            {t('community.rsvp.closesAt', { date: formatDateTime(rsvpClosesAt(e)) })}
          </p>
        </>
      )}

      {billed && mine && (
        <p className="text-[13px]" data-testid="rsvp-billed">
          {mine.feeState === 'CREDITED'
            ? t('community.rsvp.credited', { amount: rupees(mine.feePaise) })
            : paid
              ? t('community.rsvp.paid', { amount: rupees(mine.feePaise) })
              : t('community.rsvp.billed', { amount: rupees(mine.feePaise) })}{' '}
          {mine.invoiceId != null ? (
            <Link href={residentHref(`/pay/invoices/${mine.invoiceId}`)} className="font-semibold underline">
              {t('community.rsvp.viewBill')}
            </Link>
          ) : (
            <Link href={residentHref('/pay/invoices')} className="font-semibold underline">
              {t('community.rsvp.viewBills')}
            </Link>
          )}
        </p>
      )}

      {result && <RsvpResultNote result={result} />}
      {error && (
        <p role="alert" className="text-[13px] font-medium text-bad" data-testid="rsvp-error">
          {error}
        </p>
      )}

      <Modal
        open={confirm === 'fee'}
        onClose={() => setConfirm(null)}
        title={t('community.rsvp.feeConfirmTitle')}
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="glass" onClick={() => setConfirm(null)}>
              {t('community.action.cancel')}
            </Button>
            <Button onClick={() => void send('GOING')}>{t('community.rsvp.feeConfirm')}</Button>
          </div>
        }
      >
        <p className="text-[14px]" data-testid="fee-confirm-text">
          {flat
            ? t('community.rsvp.feeLine', {
                n: heads,
                each: rupees(perHead),
                total: rupees(perHead * heads),
                flat,
              })
            : t('community.rsvp.feeLineNoFlat', {
                n: heads,
                each: rupees(perHead),
                total: rupees(perHead * heads),
              })}
        </p>
        {e.fee.dueDate && (
          <p className="mt-1 text-[13px] text-muted">
            {t('community.rsvp.feeDue', { date: formatDate(e.fee.dueDate) })}
          </p>
        )}
        <p className="mt-2 text-[13px] text-muted">{t('community.rsvp.feeNote')}</p>
      </Modal>

      <Modal
        open={confirm === 'cancel'}
        onClose={() => setConfirm(null)}
        title={t('community.rsvp.cancelTitle')}
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="glass" onClick={() => setConfirm(null)}>
              {t('community.rsvp.keep')}
            </Button>
            <Button variant="danger" onClick={() => void send('NOT_GOING')}>
              {t('community.rsvp.cancelConfirm')}
            </Button>
          </div>
        }
      >
        <p className="text-[14px]">
          {billed && mine
            ? t('community.rsvp.cancelFee', { amount: rupees(mine.feePaise) })
            : mine?.status === 'WAITLISTED'
              ? t('community.rsvp.cancelWaitlist')
              : t('community.rsvp.cancelText')}
        </p>
      </Modal>
    </section>
  );
}

function Stepper({
  label,
  disabled,
  onClick,
  children,
}: {
  label: string;
  disabled: boolean;
  onClick: () => void;
  children: string;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className={cx(
        'inline-flex h-10 w-10 items-center justify-center rounded-full bg-white/70 text-[18px] font-bold',
        'border border-white/80 hover:bg-white disabled:opacity-40',
      )}
    >
      {children}
    </button>
  );
}

/** What happened after the PUT: going (+ bill link), waitlisted with the position, maybe, cancelled. */
function RsvpResultNote({ result: r }: { result: RsvpResult }) {
  const { t } = useT();
  const text =
    r.status === 'GOING'
      ? r.feePaise > 0 && r.feeState === 'BILLED'
        ? t('community.rsvp.savedGoingFee', { n: r.headCount, amount: rupees(r.feePaise) })
        : t('community.rsvp.savedGoing', { n: r.headCount })
      : r.status === 'WAITLISTED'
        ? r.waitlistPosition != null
          ? t('community.rsvp.savedWaitlisted', { n: r.waitlistPosition })
          : t('community.rsvp.waitlistNoticeNoPos')
        : r.status === 'MAYBE'
          ? t('community.rsvp.savedMaybe')
          : t('community.rsvp.savedNotGoing');
  return (
    <p role="status" className="text-[13.5px] font-medium text-[#14583a]" data-testid="rsvp-result">
      {text}{' '}
      {r.invoiceId != null && r.status === 'GOING' && (
        <Link href={residentHref(`/pay/invoices/${r.invoiceId}`)} className="font-semibold underline">
          {t('community.rsvp.viewBill')}
        </Link>
      )}
    </p>
  );
}
