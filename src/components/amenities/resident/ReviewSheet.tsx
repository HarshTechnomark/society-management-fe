'use client';
import Link from 'next/link';
import { useState } from 'react';
import { Alert } from '@/components/ui/Alert';
import { Button, buttonClasses } from '@/components/ui/Button';
import { Checkbox } from '@/components/ui/Checkbox';
import { Input } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { useToast } from '@/components/ui/Toast';
import { useLoad } from '@/hooks/useLoad';
import { ApiError } from '@/lib/apiClient';
import { inr } from '@/lib/money';
import { amenitiesResidentService as svc } from '@/services/amenitiesResident.service';
import type { BookingWriteResult, MyAmenity, Quote, QuoteInput } from '@/types/amenities';
import { BookingCheckout } from './BookingCheckout';
import { amenityError, isDues, problemText, tiersInWords, waitlistOffered } from './format';

const WAITLIST_CODES = new Set(['BOOKING_SLOT_TAKEN', 'BOOKING_CAPACITY_FULL']);

function Line({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <li className={`flex justify-between gap-3 py-1.5 ${strong ? 'text-[15px] font-bold' : ''}`}>
      <span>{label}</span>
      <span className="tabular-nums">{value}</span>
    </li>
  );
}

/** The amount and what happens to it, from the quote. */
function Breakdown({ q }: { q: Quote }) {
  const rate = q.rateType === 'GUEST' ? 'Guest rate' : 'Member rate';
  return (
    <ul aria-label="Price" className="divide-y divide-[var(--line)] text-[14px]">
      {q.feePaise === 0 ? (
        <Line label="Booking fee" value="Free" />
      ) : (
        <>
          <Line label={`${rate} (${inr(q.ratePaise)})`} value={inr(q.baseFeePaise)} />
          {q.surchargePaise > 0 && (
            <Line label="Weekend or holiday surcharge" value={inr(q.surchargePaise)} />
          )}
          {q.gstEstimatePaise > 0 && <Line label="GST (estimate)" value={inr(q.gstEstimatePaise)} />}
        </>
      )}
      {q.depositPaise > 0 && <Line label="Refundable deposit" value={inr(q.depositPaise)} />}
      <Line label="Total" value={inr(q.estimatedTotalPaise)} strong />
    </ul>
  );
}

/** What the main button does, in its own words. */
function actionLabel(q: Quote | null, joinWaitlist: boolean): string {
  if (joinWaitlist) return 'Join waitlist';
  if (!q) return 'Book';
  if (q.requiresApproval) return 'Send for approval';
  if (q.paymentMode === 'PAY_NOW' && q.estimatedTotalPaise > 0) return `Pay ${inr(q.estimatedTotalPaise)}`;
  return 'Book';
}

/**
 * Spec 11.5 Review and pay (bottom sheet on phones): the quote's price breakdown, GST estimate, deposit, cancellation
 * tiers in words, house rules checkbox and Book / Pay; after a HELD booking, the hold countdown and the module 12 checkout.
 */
export function ReviewSheet({
  amenity,
  input,
  joinWaitlist,
  onClose,
  onBooked,
}: {
  amenity: MyAmenity;
  input: QuoteInput;
  joinWaitlist: boolean;
  onClose: () => void;
  onBooked: () => void;
}) {
  const toast = useToast();
  const quote = useLoad(() => svc.quote(input), JSON.stringify(input));
  const q = quote.data;
  const [purpose, setPurpose] = useState('');
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<{ text: string; dues: boolean; waitlist: boolean } | null>(null);
  const [result, setResult] = useState<BookingWriteResult | null>(null);

  const needsPurpose = q?.requiresApproval ?? amenity.requiresApproval;
  const terms = q ? q.termsText : amenity.termsText;
  // a taken slot is the reason to join the waitlist, not a problem
  const problems = (q?.problems ?? []).filter(p => !(joinWaitlist && WAITLIST_CODES.has(p.code)));
  const blocked = !!q && problems.length > 0;
  const purposeOk = !needsPurpose || purpose.trim().length >= 3;
  const canSubmit = !!q && !blocked && purposeOk && (!terms || agreed);

  const submit = async (waitlist: boolean) => {
    setBusy(true);
    setProblem(null);
    try {
      const r = await svc.create({
        ...input,
        ...(needsPurpose && purpose.trim() ? { purpose: purpose.trim() } : {}),
        ...(waitlist ? { joinWaitlist: true } : {}),
      });
      setResult(r);
      onBooked();
      if (!r.checkout) toast.show(r.message ?? 'Booking saved');
    } catch (e) {
      setProblem({
        text: amenityError(e),
        dues: e instanceof ApiError && isDues(e.code),
        waitlist: waitlistOffered(e) && !waitlist,
      });
    } finally {
      setBusy(false);
    }
  };

  const title = result ? 'Booking' : joinWaitlist ? 'Join the waitlist' : 'Review booking';
  const footer = result ? (
    <Link href="/resident/bookings" className={buttonClasses('primary', 'md')}>
      Go to my bookings
    </Link>
  ) : (
    <>
      <Button variant="ghost" onClick={onClose} disabled={busy}>
        Back
      </Button>
      <Button loading={busy} disabled={!canSubmit} onClick={() => void submit(joinWaitlist)}>
        {actionLabel(q, joinWaitlist)}
      </Button>
    </>
  );

  return (
    <Modal
      open
      onClose={() => {
        if (!busy) onClose();
      }}
      title={title}
      description={`${amenity.name} · ${q?.slotLabel ?? input.date}`}
      footer={footer}
    >
      {result ? (
        <ResultView result={result} />
      ) : quote.loading ? (
        <div className="skeleton h-40 w-full" />
      ) : quote.error ? (
        <Alert tone="bad">{amenityError(quote.error)}</Alert>
      ) : q ? (
        <div className="grid gap-3">
          {problem && (
            <Alert tone="bad">
              <span>
                {problem.text}{' '}
                {problem.dues && (
                  <Link className="font-bold underline" href={`/resident/pay?unitId=${input.unitId ?? ''}`}>
                    Pay dues
                  </Link>
                )}
                {problem.waitlist && (
                  <button type="button" className="font-bold underline" onClick={() => void submit(true)}>
                    Join waitlist
                  </button>
                )}
              </span>
            </Alert>
          )}
          {problems.length > 0 && (
            <Alert tone="bad">
              <ul className="grid gap-1">
                {problems.map(p => (
                  <li key={p.code}>
                    {problemText(p)}{' '}
                    {isDues(p.code) && (
                      <Link
                        className="font-bold underline"
                        href={`/resident/pay?unitId=${input.unitId ?? ''}`}
                      >
                        Pay dues
                      </Link>
                    )}
                  </li>
                ))}
              </ul>
            </Alert>
          )}
          {joinWaitlist && (
            <Alert tone="info">
              This slot is taken. If it frees up you get an offer to accept within a short time.
            </Alert>
          )}
          <Breakdown q={q} />
          <p className="text-[13.5px] text-muted">
            {q.requiresApproval ? 'The committee approves this booking first. ' : ''}
            {q.paymentMode === 'CHARGE_TO_UNIT' && q.feePaise > 0
              ? 'The fee is added to your flat’s bill.'
              : q.paymentMode === 'PAY_NOW' && q.estimatedTotalPaise > 0
                ? q.requiresApproval
                  ? 'You pay after approval.'
                  : 'Pay now to confirm. The slot is held for you while you pay.'
                : 'Nothing to pay.'}
          </p>
          {q.limits.month && (
            <p className="text-[13px] text-muted">
              Used {q.limits.month.used} of {q.limits.month.limit} bookings this month.
            </p>
          )}
          <section aria-label="Cancellation">
            <h3 className="text-[14px] font-bold">If you cancel</h3>
            <ul className="mt-1 grid gap-0.5 text-[13.5px]">
              {tiersInWords(q.cancellationTiers, q.startAt, q.cancelCutoffMinutes).map(t => (
                <li key={t}>{t}</li>
              ))}
            </ul>
          </section>
          {needsPurpose && (
            <Input
              label="Purpose"
              value={purpose}
              maxLength={200}
              onChange={e => setPurpose(e.target.value)}
              hint="For example: birthday party, 3 or more letters"
            />
          )}
          {terms && (
            <div className="grid gap-1.5">
              <p className="whitespace-pre-line rounded-[14px] bg-white/60 p-3 text-[13.5px]">{terms}</p>
              <Checkbox
                label="I agree to the house rules"
                checked={agreed}
                onChange={e => setAgreed(e.target.checked)}
              />
            </div>
          )}
        </div>
      ) : null}
    </Modal>
  );
}

function ResultView({ result }: { result: BookingWriteResult }) {
  const b = result.booking;
  const head =
    b.status === 'WAITLISTED'
      ? 'You are on the waitlist.'
      : b.status === 'PENDING_APPROVAL'
        ? 'Sent for approval. You will be told when the committee decides.'
        : b.status === 'CONFIRMED'
          ? 'Booking confirmed.'
          : b.status === 'HELD'
            ? 'Booking held. Complete the payment to confirm it.'
            : (result.message ?? 'Booking saved.');
  return (
    <div className="grid gap-3">
      <Alert tone={b.status === 'CONFIRMED' ? 'ok' : 'info'}>
        {head} Booking number {b.bookingNo}.
      </Alert>
      {b.status === 'HELD' && <BookingCheckout result={result} />}
    </div>
  );
}
