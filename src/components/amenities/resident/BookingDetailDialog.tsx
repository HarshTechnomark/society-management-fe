'use client';
import { Alert } from '@/components/ui/Alert';
import { Chip } from '@/components/ui/Chip';
import { Modal } from '@/components/ui/Modal';
import { useLoad } from '@/hooks/useLoad';
import { inr } from '@/lib/money';
import { amenitiesResidentService as svc } from '@/services/amenitiesResident.service';
import type { BookingShort } from '@/types/amenities';
import { amenityError, dayText, depositSettlement, statusChip } from './format';

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-3 py-1 text-[14px]">
      <dt className="text-muted">{label}</dt>
      <dd className="text-right font-semibold">{value}</dd>
    </div>
  );
}

/**
 * Spec 11.5 booking detail (8.11): summary, fee, and the deposit and damage settlement (BR-18-39 to 41) with the
 * damage note and photos.
 */
export function BookingDetailDialog({
  id,
  booking,
  onClose,
}: {
  id: number;
  /** The list row when known (title while loading); a deep link (`?booking=<id>`) has only the id. */
  booking?: BookingShort;
  onClose: () => void;
}) {
  const d = useLoad(() => svc.booking(id), `detail-${id}`);
  const b = d.data;
  const settlement = b ? depositSettlement(b) : null;
  const head = b ?? booking;
  const [label, tone] = head ? statusChip(head) : ['', 'neutral' as const];
  return (
    <Modal open onClose={onClose} title={head?.amenityName || 'Booking'} description={head?.bookingNo}>
      {d.loading ? (
        <div className="skeleton h-40 w-full" />
      ) : d.error || !b ? (
        <Alert tone="bad">{amenityError(d.error)}</Alert>
      ) : (
        <div className="grid gap-4">
          <div className="flex items-start justify-between gap-2">
            <p className="text-[14px] text-muted">
              {dayText(b.localDate)} · {b.slotLabel}
              {b.unitLabel ? ` · ${b.unitLabel}` : ''}
            </p>
            <Chip tone={tone}>{label}</Chip>
          </div>
          <dl>
            <Row label="People" value={String(b.headcount)} />
            {b.feePaise > 0 && <Row label="Fee" value={inr(b.feePaise)} />}
            {b.chargeTotalPaise > 0 && <Row label="Charged (with GST)" value={inr(b.chargeTotalPaise)} />}
          </dl>
          {settlement && (
            <section aria-label="Deposit and damage" className="grid gap-2">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-[15px] font-bold">Deposit and damage</h3>
                <Chip tone={settlement.chip[1]}>{settlement.chip[0]}</Chip>
              </div>
              <dl>
                {settlement.lines.map(l => (
                  <Row key={l.label} label={l.label} value={l.value} />
                ))}
              </dl>
              {settlement.note && (
                <p className="text-[13.5px]">
                  <span className="font-semibold">Damage note: </span>
                  {settlement.note}
                </p>
              )}
              {b.damage && b.damage.photos.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {b.damage.photos.map((p, i) => (
                    <a key={p.fileId} href={p.url} target="_blank" rel="noreferrer">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={p.url}
                        alt={`Damage photo ${i + 1}`}
                        className="h-20 w-20 rounded-xl object-cover"
                      />
                    </a>
                  ))}
                </div>
              )}
            </section>
          )}
        </div>
      )}
    </Modal>
  );
}
