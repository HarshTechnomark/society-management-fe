'use client';
import { useState } from 'react';
import { Chip } from '@/components/ui/Chip';
import { Input } from '@/components/ui/Input';
import { LoadState, Pager, Table, cardTd, cardTr } from '@/components/visitors/common';
import { useLoad } from '@/hooks/useLoad';
import { monthIST } from '@/lib/indiaDate';
import { inr } from '@/lib/money';
import { parkingSlotsService } from '@/services/parking.slots';
import type { ReconcileRow } from '@/types/parking.slots';
import { CHARGE_MODE_LABEL, plainError } from '../format';

/** Monthly invoice rows whose invoiced amount does not match what is expected. */
export function adhocGap(r: ReconcileRow): number {
  const adhoc = r.allotments
    .filter(a => a.chargeMode === 'MONTHLY_ADHOC')
    .reduce((s, a) => s + a.monthlyChargePaise, 0);
  return adhoc - r.adhocInvoicedPaise;
}

/**
 * "Charges check" (spec 11.1, 8.10): per flat, the allotments active on the billing day of the month, the amount
 * expected and what the monthly invoices raised. The treasurer compares billing-rule rows with the PARKING lines.
 */
export function ChargesCheck() {
  const [month, setMonth] = useState(monthIST());
  const [page, setPage] = useState(1);
  const valid = /^\d{4}-(0[1-9]|1[0-2])$/.test(month);
  const load = useLoad(
    () => (valid ? parkingSlotsService.reconcile({ month, page, limit: 50 }) : Promise.resolve(null)),
    `${month}-${page}`,
  );
  return (
    <div>
      <div className="max-w-[220px]">
        <Input
          label="Month"
          type="month"
          value={month}
          onChange={e => {
            setMonth(e.target.value);
            setPage(1);
          }}
          error={valid ? undefined : 'Choose a month.'}
        />
      </div>
      <p className="mb-3 text-[13px] text-muted">
        Billing rule rows are billed with maintenance: compare them with the PARKING lines of the bills.
        Monthly invoice rows are raised here on the billing day.
      </p>
      {valid && (
        <LoadState
          load={{ ...load, error: load.error == null ? null : plainError(load.error) }}
          feature="Parking charges"
          isEmpty={d => !d || d.items.length === 0}
          empty={{ title: 'No charged allotments in this month' }}
        >
          {d =>
            d && (
              <>
                <Table
                  caption="Charges check"
                  cards
                  head={['Flat', 'Slots', 'Expected', 'Monthly invoices', 'Check']}
                >
                  {d.items.map(r => {
                    const gap = adhocGap(r);
                    return (
                      <tr key={r.unitId} className={cardTr}>
                        <td className={cardTd} data-label="Flat">
                          <span className="font-semibold">{r.unitLabel}</span>
                        </td>
                        <td className={cardTd} data-label="Slots">
                          <ul>
                            {r.allotments.map(a => (
                              <li key={a.allotmentId} className="text-[13.5px]">
                                {a.slotCode} · {CHARGE_MODE_LABEL[a.chargeMode] ?? a.chargeMode}
                                {a.chargeMode !== 'NONE' ? ` · ${inr(a.monthlyChargePaise)}` : ''}
                              </li>
                            ))}
                          </ul>
                        </td>
                        <td className={cardTd} data-label="Expected">
                          {inr(r.expectedPaise)}
                        </td>
                        <td className={cardTd} data-label="Monthly invoices">
                          {inr(r.adhocInvoicedPaise)}
                        </td>
                        <td className={cardTd} data-label="Check">
                          {gap > 0 ? (
                            <Chip tone="warn">{inr(gap)} not invoiced yet</Chip>
                          ) : (
                            <Chip tone="ok">Matches</Chip>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </Table>
                <Pager
                  page={page}
                  totalPages={d.totalPages}
                  onPage={setPage}
                  label="Pages of the charges check"
                />
              </>
            )
          }
        </LoadState>
      )}
    </div>
  );
}
