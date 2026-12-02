'use client';
import type { ReactNode } from 'react';
import { Chip } from '@/components/ui/Chip';
import { cx } from '@/components/ui/cx';
import type { LookupResult } from '@/services/parking.vehicles';
import { CLASS_LABEL, VEHICLE_STATUS_LABEL, VEHICLE_STATUS_TONE } from './format';

const timeIST = (iso: string) =>
  new Date(iso).toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: 'Asia/Kolkata',
  });

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex justify-between gap-3 border-b border-[var(--line)] py-1.5 text-[14px] last:border-0">
      <dt className="text-muted">{label}</dt>
      <dd className="text-right font-semibold">{children}</dd>
    </div>
  );
}

/**
 * The lookup answer (spec 11.3 guard result card, and the admin lookup box): flat, slots, first name, stickers and the
 * status chip; a BLOCKED vehicle is shown in red. It never shows a phone number (BR-19-59).
 */
export function LookupCard({
  result,
  large,
  offline,
  actions,
}: {
  result: LookupResult;
  large?: boolean;
  /** Served from the device cache: it has no sticker numbers, so that row is left out. */
  offline?: boolean;
  actions?: ReactNode;
}) {
  const plate = (
    <p className={cx('font-mono font-bold tracking-wider', large ? 'text-[26px]' : 'text-[18px]')}>
      {result.regNo}
    </p>
  );
  if (result.kind === 'NONE')
    return (
      <div role="status" className="rounded-2xl bg-[#f6e6c9] p-4 text-[#6f4200]">
        {plate}
        <p className="mt-1 font-semibold">Not registered in this society.</p>
        <p className="text-[13px]">Treat it as a visitor vehicle.</p>
      </div>
    );
  if (result.kind === 'GUEST')
    return (
      <div role="status" className="rounded-2xl bg-[#d8ebf3] p-4 text-[#0a4a63]">
        <div className="flex items-center justify-between gap-2">
          {plate}
          <Chip tone="info">Guest</Chip>
        </div>
        <dl className="mt-2">
          <Row label="Guest">{result.guestName ?? '-'}</Row>
          <Row label="Visiting">{result.hostUnitLabel ?? '-'}</Row>
          <Row label="Slot">{result.slotCode}</Row>
          <Row label="Until">{result.guestEndsAt ? timeIST(result.guestEndsAt) : '-'}</Row>
        </dl>
      </div>
    );
  const blocked = result.status === 'BLOCKED';
  const what = [result.colour, result.make, result.model].filter(Boolean).join(' ');
  return (
    <div
      role="status"
      data-blocked={blocked ? 'true' : undefined}
      className={cx('rounded-2xl p-4', blocked ? 'bg-[#f6dcda] text-[#8a1d17]' : 'bg-white/60')}
    >
      <div className="flex items-center justify-between gap-2">
        {plate}
        <Chip tone={VEHICLE_STATUS_TONE[result.status]}>{VEHICLE_STATUS_LABEL[result.status]}</Chip>
      </div>
      {blocked && <p className="mt-1 font-bold">Blocked: do not allow entry.</p>}
      <dl className="mt-2">
        <Row label="Flat">{result.unitLabel}</Row>
        <Row label="Slot">{result.slots.length ? result.slots.join(', ') : 'No slot'}</Row>
        {result.ownerFirstName && <Row label="Owner">{result.ownerFirstName}</Row>}
        <Row label="Vehicle">{[CLASS_LABEL[result.vehicleClass], what].filter(Boolean).join(' · ')}</Row>
        {!offline && (
          <Row label="Sticker">{result.stickers.length ? result.stickers.join(', ') : 'None'}</Row>
        )}
      </dl>
      {actions && <div className="mt-3 flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}
