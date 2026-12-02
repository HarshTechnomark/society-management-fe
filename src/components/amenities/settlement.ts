/**
 * Deposit and damage settlement of a booking (BR-18-39 to 41), shared by the resident booking detail (11.5) and the
 * admin booking drawer (11.3).
 */
import type { Tone } from '@/components/ui/Chip';
import { inr } from '@/lib/money';
import type { BookingDepositStatus, MyBookingDetail } from '@/types/amenities';

/** "11 Nov, 5:00 pm" in India time. */
export function whenText(iso: string | number): string {
  return new Date(iso).toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });
}

/** Wording of the booking's deposit status (6.2); a held deposit with damage under review says so. */
const DEPOSIT_CHIP: Record<BookingDepositStatus, [string, Tone]> = {
  NONE: ['No deposit', 'neutral'],
  AWAITING_PAYMENT: ['Deposit not paid yet', 'warn'],
  HELD: ['Deposit held', 'info'],
  SETTLING: ['Deposit refund in progress', 'warn'],
  REFUNDED: ['Deposit refunded', 'ok'],
  FORFEITED: ['Deposit kept for damage', 'bad'],
  CANCELLED: ['Deposit cancelled', 'neutral'],
};

export interface Settlement {
  chip: [string, Tone];
  lines: { label: string; value: string }[];
  /** The damage note written by the facility manager. */
  note: string | null;
}

export type SettlementInput = Pick<
  MyBookingDetail,
  | 'depositPaise'
  | 'depositStatus'
  | 'depositRefundedPaise'
  | 'depositSettleRequestedAt'
  | 'damage'
  | 'damageChargedPaise'
  | 'damageDeductedPaise'
>;

/**
 * Deposit, damage charged, the part deducted from the deposit, any excess billed to the flat, and the refund (raised or
 * done). A forfeited deposit (module 13 refunded nothing, BR-18-41) reads as kept by the society, never "Refunded ₹0".
 * `audience` only changes "your flat" (resident) to "the flat" (admin). Null when the booking has neither a deposit nor
 * damage.
 */
export function depositSettlement(
  d: SettlementInput,
  audience: 'RESIDENT' | 'ADMIN' = 'RESIDENT',
): Settlement | null {
  const damage = d.damage;
  if (d.depositPaise <= 0 && !damage) return null;
  const chip: [string, Tone] =
    d.depositPaise <= 0
      ? ['No deposit', 'neutral']
      : d.depositStatus === 'NONE'
        ? ['Deposit not collected yet', 'neutral']
        : d.depositStatus === 'HELD' && damage?.status === 'PROPOSED'
          ? ['Deposit held: damage under review', 'warn']
          : (DEPOSIT_CHIP[d.depositStatus] ?? [d.depositStatus, 'neutral']);
  const lines: Settlement['lines'] = [];
  if (d.depositPaise > 0) lines.push({ label: 'Deposit', value: inr(d.depositPaise) });
  if (damage?.status === 'PROPOSED')
    lines.push({ label: 'Damage reported', value: inr(damage.proposedPaise) });
  if (damage?.status === 'WAIVED') lines.push({ label: 'Damage', value: 'Waived, nothing charged' });
  if (damage?.status === 'CHARGED') {
    lines.push({ label: 'Damage charged', value: inr(d.damageChargedPaise) });
    if (d.depositPaise > 0) lines.push({ label: 'Deducted from deposit', value: inr(d.damageDeductedPaise) });
    const excess = d.damageChargedPaise - d.damageDeductedPaise;
    if (excess > 0)
      lines.push({
        label: audience === 'ADMIN' ? 'Billed to the flat' : 'Billed to your flat',
        value: inr(excess),
      });
  }
  if (d.depositPaise > 0) {
    if (d.depositStatus === 'SETTLING')
      lines.push({
        label: 'To be refunded',
        value: inr(Math.max(0, d.depositPaise - d.damageDeductedPaise)),
      });
    if (d.depositStatus === 'REFUNDED') lines.push({ label: 'Refunded', value: inr(d.depositRefundedPaise) });
    if (d.depositStatus === 'FORFEITED') {
      lines.push({
        label: 'Forfeited',
        value: `${inr(d.depositPaise - d.depositRefundedPaise)} kept by the society`,
      });
      if (d.depositRefundedPaise > 0) lines.push({ label: 'Refunded', value: inr(d.depositRefundedPaise) });
    }
    if (d.depositSettleRequestedAt && ['SETTLING', 'REFUNDED'].includes(d.depositStatus))
      lines.push({ label: 'Refund raised', value: whenText(d.depositSettleRequestedAt) });
    if (d.depositSettleRequestedAt && d.depositStatus === 'FORFEITED')
      lines.push({ label: 'Settled', value: whenText(d.depositSettleRequestedAt) });
  }
  return { chip, lines, note: damage?.note ?? null };
}
