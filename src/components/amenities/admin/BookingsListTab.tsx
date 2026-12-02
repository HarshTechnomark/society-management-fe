'use client';
import { useState } from 'react';
import { downloadBlob } from '@/components/maintenance/ledger/format';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { useToast } from '@/components/ui/Toast';
import { LoadState, Pager, Table, cardTd as td, cardTr as tr } from '@/components/visitors/common';
import { PERMISSIONS } from '@/constants/permissions';
import { useLoad } from '@/hooks/useLoad';
import { usePermission } from '@/hooks/usePermission';
import { todayIST } from '@/lib/indiaDate';
import { inr } from '@/lib/money';
import { amenitiesAdminService } from '@/services/amenitiesAdmin.service';
import {
  BOOKING_STATUSES,
  DAMAGE_STATUSES,
  DEPOSIT_STATUSES,
  type BookingDepositStatus,
  type BookingListQuery,
  type BookingStatus,
  type DamageStatus,
} from '@/types/amenities';
import {
  DAMAGE_LABEL,
  DEPOSIT_LABEL,
  DEPOSIT_TONE,
  STATUS_LABEL,
  STATUS_TONE,
  amenityError,
  dayText,
} from './format';

export interface BookingFilters {
  status: BookingStatus | '';
  amenityId: string;
  from: string;
  to: string;
  depositStatus: BookingDepositStatus | '';
  damageStatus: DamageStatus | '';
  q: string;
  page: number;
}
export const initialBookingFilters: BookingFilters = {
  status: '',
  amenityId: '',
  from: '',
  to: '',
  depositStatus: '',
  damageStatus: '',
  q: '',
  page: 1,
};

/** The 8.10 query of the filters (empty values dropped). */
export function bookingListQuery(f: BookingFilters): BookingListQuery {
  return {
    ...(f.status ? { status: [f.status] } : {}),
    ...(f.amenityId ? { amenityId: Number(f.amenityId) } : {}),
    ...(f.from ? { from: f.from } : {}),
    ...(f.to ? { to: f.to } : {}),
    ...(f.depositStatus ? { depositStatus: f.depositStatus } : {}),
    ...(f.damageStatus ? { damageStatus: f.damageStatus } : {}),
    ...(f.q.trim() ? { q: f.q.trim() } : {}),
    page: f.page,
    limit: 20,
  };
}

/** Bookings list tab (spec 11.3): filters, table, Export CSV. */
export function BookingsListTab({
  canExport,
  onOpen,
  reloadKey = 0,
}: {
  canExport: boolean;
  onOpen: (id: number) => void;
  reloadKey?: number;
}) {
  const toast = useToast();
  const [f, setF] = useState<BookingFilters>(initialBookingFilters);
  const [exporting, setExporting] = useState(false);
  const set = (p: Partial<BookingFilters>) => setF(prev => ({ ...prev, page: 1, ...p }));
  const query = bookingListQuery(f);
  const load = useLoad(() => amenitiesAdminService.bookings(query), `${JSON.stringify(query)}-${reloadKey}`);
  // The Accountant has `amenities.bookings.view` but not `amenities.amenities.view`: the filter then takes the calendar
  // lanes of today (active amenities), which need only the bookings right, instead of a list that would be refused.
  const canListAmenities = usePermission(PERMISSIONS.amenities.amenities.view);
  const amenities = useLoad(
    () =>
      (canListAmenities
        ? amenitiesAdminService.list({ limit: 100 }).then(r => r.items)
        : amenitiesAdminService.calendar({ from: todayIST(), to: todayIST() }).then(r => r.amenities)
      ).catch(() => []),
    `list-amenities-${canListAmenities}`,
  );

  const exportCsv = async () => {
    setExporting(true);
    try {
      const blob = await amenitiesAdminService.exportCsv({ ...query, page: undefined, limit: undefined });
      downloadBlob(blob, `bookings-${todayIST()}.csv`);
    } catch (e) {
      toast.show(amenityError(e), 'error');
    } finally {
      setExporting(false);
    }
  };

  return (
    <div>
      <div className="mb-2 grid grid-cols-2 gap-x-3 md:grid-cols-4">
        <Select
          label="Status"
          value={f.status}
          onChange={e => set({ status: e.target.value as BookingStatus | '' })}
          options={[
            { value: '', label: 'All statuses' },
            ...BOOKING_STATUSES.map(s => ({ value: s, label: STATUS_LABEL[s] })),
          ]}
        />
        <Select
          label="Amenity"
          value={f.amenityId}
          onChange={e => set({ amenityId: e.target.value })}
          options={[
            { value: '', label: 'All amenities' },
            ...(amenities.data ?? []).map(a => ({ value: String(a.id), label: a.name })),
          ]}
        />
        <Input label="From" type="date" value={f.from} onChange={e => set({ from: e.target.value })} />
        <Input label="To" type="date" value={f.to} onChange={e => set({ to: e.target.value })} />
        <Select
          label="Deposit"
          value={f.depositStatus}
          onChange={e => set({ depositStatus: e.target.value as BookingDepositStatus | '' })}
          options={[
            { value: '', label: 'Any deposit' },
            ...DEPOSIT_STATUSES.map(s => ({ value: s, label: DEPOSIT_LABEL[s] })),
          ]}
        />
        <Select
          label="Damage"
          value={f.damageStatus}
          onChange={e => set({ damageStatus: e.target.value as DamageStatus | '' })}
          options={[
            { value: '', label: 'Any' },
            ...DAMAGE_STATUSES.map(s => ({ value: s, label: DAMAGE_LABEL[s] })),
          ]}
        />
        <Input
          label="Search"
          type="search"
          placeholder="Booking number or flat"
          value={f.q}
          onChange={e => set({ q: e.target.value })}
        />
        <div className="flex items-end pb-4">
          {canExport && (
            <Button variant="glass" loading={exporting} onClick={() => void exportCsv()}>
              Export CSV
            </Button>
          )}
        </div>
      </div>
      <LoadState
        load={load}
        feature="Amenity bookings"
        isEmpty={d => d.items.length === 0}
        empty={{ title: 'No bookings', text: 'Bookings that match the filters show here.' }}
      >
        {data => (
          <>
            <Table
              cards
              caption="Bookings"
              head={['Booking no', 'Amenity', 'Unit', 'Date', 'Slot', 'Status', 'Fee', 'Deposit', '']}
            >
              {data.items.map(b => (
                <tr key={b.id} className={tr}>
                  <td data-label="Booking no" className={`${td} font-semibold`}>
                    {b.bookingNo}
                  </td>
                  <td data-label="Amenity" className={td}>
                    {b.amenityName}
                  </td>
                  <td data-label="Unit" className={td}>
                    {b.bookedFor === 'SOCIETY' ? 'Society event' : (b.unitLabel ?? '-')}
                  </td>
                  <td data-label="Date" className={td}>
                    {dayText(b.localDate)}
                  </td>
                  <td data-label="Slot" className={td}>
                    {b.slotLabel}
                  </td>
                  <td data-label="Status" className={td}>
                    <Chip tone={STATUS_TONE[b.status] ?? 'neutral'}>
                      {STATUS_LABEL[b.status] ?? b.status}
                    </Chip>
                  </td>
                  <td data-label="Fee" className={td}>
                    {inr(b.chargeTotalPaise || b.feePaise)}
                  </td>
                  <td data-label="Deposit" className={td}>
                    {b.depositStatus === 'NONE' ? (
                      '-'
                    ) : (
                      <Chip tone={DEPOSIT_TONE[b.depositStatus] ?? 'neutral'}>
                        {DEPOSIT_LABEL[b.depositStatus] ?? b.depositStatus}
                      </Chip>
                    )}
                  </td>
                  <td data-label="" className={`${td} text-right`}>
                    <Button
                      size="xs"
                      variant="glass"
                      onClick={() => onOpen(b.id)}
                      aria-label={`Open ${b.bookingNo}`}
                    >
                      Open
                    </Button>
                  </td>
                </tr>
              ))}
            </Table>
            <Pager
              page={f.page}
              totalPages={data.totalPages}
              onPage={p => setF(prev => ({ ...prev, page: p }))}
              label="Pages of bookings"
            />
          </>
        )}
      </LoadState>
    </div>
  );
}
