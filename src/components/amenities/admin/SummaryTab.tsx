'use client';
import { useState } from 'react';
import { Input } from '@/components/ui/Input';
import { LoadState, Table, td, tr } from '@/components/visitors/common';
import { useLoad } from '@/hooks/useLoad';
import { addDaysIST, monthIST } from '@/lib/indiaDate';
import { inr } from '@/lib/money';
import { amenitiesAdminService } from '@/services/amenitiesAdmin.service';
import type { SummaryRow } from '@/types/amenities';

/** First and last day of a `YYYY-MM` month. */
export function monthRange(month: string): { from: string; to: string } {
  const [y, m] = month.split('-').map(Number);
  const from = `${month}-01`;
  const next = m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, '0')}-01`;
  return { from, to: addDaysIST(next, -1) };
}

function Row({ r, total }: { r: SummaryRow; total?: boolean }) {
  const cls = `${td} ${total ? 'font-bold' : ''}`;
  return (
    <tr className={tr}>
      <th scope="row" className={`${td} text-left ${total ? 'font-bold' : 'font-semibold'}`}>
        {r.name}
      </th>
      <td className={cls}>{r.bookings}</td>
      <td className={cls}>{r.completed}</td>
      <td className={cls}>{r.cancelled}</td>
      <td className={cls}>{r.noShows}</td>
      <td className={cls}>{r.bookedHours.toLocaleString('en-IN', { maximumFractionDigits: 1 })}</td>
      <td className={cls}>{inr(r.feeBilledPaise)}</td>
      <td className={cls}>{inr(r.creditedPaise)}</td>
      <td className={cls}>{inr(r.damageChargedPaise)}</td>
      <td className={cls}>{inr(r.depositsHeldPaise)}</td>
    </tr>
  );
}

/** Summary tab (spec 11.3, 8.18): one month, per amenity, with a total row. */
export function SummaryTab({ initialMonth }: { initialMonth?: string }) {
  const [month, setMonth] = useState(initialMonth ?? monthIST());
  const range = monthRange(month);
  const load = useLoad(() => amenitiesAdminService.summary(range), `summary-${month}`);
  return (
    <div>
      <div className="max-w-[220px]">
        <Input
          label="Month"
          type="month"
          value={month}
          onChange={e => e.target.value && setMonth(e.target.value)}
        />
      </div>
      <LoadState
        load={load}
        feature="The booking revenue report"
        isEmpty={d => d.rows.length === 0}
        empty={{ title: 'No bookings this month' }}
      >
        {data => (
          <Table
            caption="Bookings summary"
            head={[
              'Amenity',
              'Bookings',
              'Completed',
              'Cancelled',
              'No-shows',
              'Hours',
              'Fee billed',
              'Credited',
              'Damage',
              'Deposits held',
            ]}
          >
            {data.rows.map(r => (
              <Row key={r.amenityId ?? r.name} r={r} />
            ))}
            <Row r={data.totals} total />
          </Table>
        )}
      </LoadState>
      <p className="mt-3 text-[12.5px] text-muted">
        Revenue figures are informational; the accounts are the books.
      </p>
    </div>
  );
}
