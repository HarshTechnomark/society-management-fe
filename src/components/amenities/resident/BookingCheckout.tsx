'use client';
import { useRouter } from 'next/navigation';
import { CheckoutOptions, clockText } from '@/components/payments/CheckoutOptions';
import { TestPaymentPanel, testPanelAllowed } from '@/components/payments/TestPaymentPanel';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { useCountdown } from '@/hooks/useCountdown';
import { inr } from '@/lib/money';
import { mapCheckout } from '@/services/paymentsResidentMappers';
import { paymentsResidentService } from '@/services/paymentsResident.service';
import type { BookingWriteResult } from '@/types/amenities';
import { AMENITY_TEXT } from './format';

/**
 * The module 12 payment step for a held booking: the hold countdown, then the same checkout the Pay screen uses
 * (UPI link, QR, card page, or the test panel on the fake gateway). The browser never decides a payment worked: the
 * gateway payment id goes to the verify call and the person lands on the payment status page.
 */
export function BookingCheckout({ result }: { result: BookingWriteResult }) {
  const router = useRouter();
  const { booking, checkout, paymentError } = result;
  const left = useCountdown(booking.holdExpiresAt);
  if (paymentError)
    return (
      <Alert tone="bad">
        {AMENITY_TEXT[paymentError.code] ?? paymentError.message} The slot stays held until the hold ends.
      </Alert>
    );
  if (!checkout) return null;
  const gw = mapCheckout(checkout.gateway ?? {});
  const goStatus = (failed = false) =>
    router.push(`/resident/pay/status/${checkout.orderId}${failed ? '?failed=1' : ''}`);
  const settle = async (gatewayPaymentId: string, failed = false) => {
    try {
      await paymentsResidentService.verify(checkout.orderId, gatewayPaymentId);
    } catch {
      /* the status page keeps checking; the server settles from the gateway as well */
    }
    goStatus(failed);
  };
  return (
    <section aria-label="Payment" className="grid gap-3">
      <p className="flex justify-between text-[15px] font-bold">
        <span>To pay</span>
        <span className="tabular-nums">{inr(checkout.grossAmountPaise)}</span>
      </p>
      {booking.holdExpiresAt && (
        <p className="text-center text-[13.5px] font-semibold text-[#6f4200]" aria-live="off">
          {left > 0
            ? `Slot held for you for ${clockText(left)}. Pay before it ends.`
            : 'The hold has ended. If you paid, the money is kept as advance for your flat.'}
        </p>
      )}
      {gw.isFake && testPanelAllowed() ? (
        <TestPaymentPanel
          gatewayOrderId={gw.gatewayOrderId}
          onPaid={id => settle(id)}
          onFailed={id => settle(id, true)}
        />
      ) : (
        <CheckoutOptions checkout={gw} expiresAt={checkout.expiresAt || null} />
      )}
      <Button variant="glass" onClick={() => goStatus()}>
        I have paid, check status
      </Button>
    </section>
  );
}
