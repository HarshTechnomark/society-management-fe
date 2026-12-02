'use client';
import Link from 'next/link';
import { useState } from 'react';
import { EmptyState } from '@/components/common/EmptyState';
import { ErrorState } from '@/components/common/ErrorState';
import { Page, PageHead } from '@/components/common/PageHead';
import { Gate } from '@/components/setup/Gate';
import { AMENITY_FEATURE } from './AmenityPlanGate';
import { Button, buttonClasses } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Select } from '@/components/ui/Select';
import { cx } from '@/components/ui/cx';
import { PERMISSIONS } from '@/constants/permissions';
import { useLoad } from '@/hooks/useLoad';
import { inr } from '@/lib/money';
import { amenitiesResidentService as svc } from '@/services/amenitiesResident.service';
import type { MyAmenity } from '@/types/amenities';
import { TYPE_LABEL, notEligibleText, plainAmenityError, rateText } from './format';
import { useMyUnits } from './useMyUnits';

/** Spec 11.5 Amenities: one card per amenity with my rate, approval and deposit badges; not-eligible cards greyed. */
export function AmenitiesScreen() {
  return (
    <Gate view={PERMISSIONS.resident.amenities.view} feature={AMENITY_FEATURE} readable title="Amenities">
      <Inner />
    </Gate>
  );
}

function AmenityCard({ a, unitId }: { a: MyAmenity; unitId: number | null }) {
  const body = (
    <>
      <div className="flex items-start gap-3">
        {a.coverPhotoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={a.coverPhotoUrl} alt="" className="h-12 w-12 shrink-0 rounded-2xl object-cover" />
        ) : (
          <div
            aria-hidden="true"
            className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[rgba(201,169,97,0.3)] text-[18px] font-bold text-gold-ink"
          >
            {a.name.slice(0, 1).toUpperCase()}
          </div>
        )}
        <div className="min-w-0 flex-1">
          <p className="text-[16px] font-bold">{a.name}</p>
          <p className="text-[13px] text-muted">
            {TYPE_LABEL[a.amenityType] ?? a.amenityType}
            {a.location?.pathLabel ? ` · ${a.location.pathLabel}` : ''}
          </p>
        </div>
        <p className="shrink-0 text-[15px] font-bold tabular-nums">{rateText(a)}</p>
      </div>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {a.requiresApproval && <Chip tone="info">Needs approval</Chip>}
        {a.depositPaise > 0 && <Chip tone="gold">Deposit {inr(a.depositPaise)}</Chip>}
        {a.paymentMode === 'CHARGE_TO_UNIT' && <Chip>Added to your bill</Chip>}
        {a.bookingMode === 'SHARED' && <Chip>Up to {a.capacity} people</Chip>}
      </div>
      {!a.eligible && (
        <p className="mt-2 text-[13px] font-semibold text-muted">
          {a.notEligibleText ?? notEligibleText(a.notEligibleReason)}
        </p>
      )}
    </>
  );
  const cls = 'block rounded-2xl bg-white/60 p-3.5';
  return (
    <li>
      {a.eligible ? (
        <Link
          href={`/resident/amenities/${a.id}${unitId ? `?unitId=${unitId}` : ''}`}
          className={cx(cls, 'hover:bg-white/90')}
          aria-label={`${a.name}, ${rateText(a)}`}
        >
          {body}
        </Link>
      ) : (
        <div className={cx(cls, 'opacity-60')} aria-disabled="true">
          {body}
        </div>
      )}
    </li>
  );
}

function Inner() {
  const { units } = useMyUnits();
  const [picked, setPicked] = useState<number | null>(null);
  const unitId = picked ?? units[0]?.unitId ?? null;
  const list = useLoad(() => svc.amenities(unitId ?? undefined), `amenities-${unitId ?? 0}`);
  const items = list.data ?? [];
  return (
    <Page>
      <PageHead
        title="Amenities"
        sub="Book the clubhouse, courts, guest room and more."
        actions={
          <Link href="/resident/bookings" className={buttonClasses('glass', 'sm')}>
            My bookings
          </Link>
        }
      />
      {units.length > 1 && (
        <div className="mb-3 max-w-xs">
          <Select
            label="Booking for flat"
            value={String(unitId ?? '')}
            onChange={e => setPicked(Number(e.target.value))}
            options={units.map(u => ({ value: String(u.unitId), label: u.unitLabel }))}
          />
        </div>
      )}
      {list.loading ? (
        <div className="grid gap-2.5">
          <div className="skeleton h-24 w-full" />
          <div className="skeleton h-24 w-full" />
        </div>
      ) : list.error ? (
        <ErrorState
          error={plainAmenityError(list.error)}
          action={<Button onClick={list.reload}>Try again</Button>}
        />
      ) : items.length === 0 ? (
        <EmptyState title="No amenities yet" text="Your society has not listed any amenities for booking." />
      ) : (
        <ul className="grid gap-2.5 sm:grid-cols-2">
          {items.map(a => (
            <AmenityCard key={a.id} a={a} unitId={unitId} />
          ))}
        </ul>
      )}
    </Page>
  );
}
