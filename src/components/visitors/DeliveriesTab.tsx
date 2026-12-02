'use client';
import { useState } from 'react';
import { ConfirmReason } from '@/components/common/ConfirmReason';
import { Segments } from '@/components/residents/common';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Input } from '@/components/ui/Input';
import { useToast } from '@/components/ui/Toast';
import { useLoad } from '@/hooks/useLoad';
import { visitorsService } from '@/services/visitors.service';
import type { Delivery, DeliveryStatus } from '@/types/visitors';
import { LoadState, Pager, Table, cardTd as td, cardTr as tr } from './common';
import { DELIVERY_LABEL, DELIVERY_TONE, gateError, hoursText, shortDateTime } from './format';

type StatusKey = DeliveryStatus | 'ALL';

/** Deliveries tab (spec 11.1): parcel register with age, shelf, status and Mark returned. */
export function DeliveriesTab({ canEdit }: { canEdit: boolean }) {
  const toast = useToast();
  const [status, setStatus] = useState<StatusKey>('AT_GATE');
  const [courier, setCourier] = useState('');
  const [page, setPage] = useState(1);
  const [returning, setReturning] = useState<Delivery | null>(null);
  const query = {
    status: status === 'ALL' ? undefined : status,
    courierName: courier.trim() || undefined,
    page,
    limit: 20,
  };
  const load = useLoad(() => visitorsService.deliveries(query), JSON.stringify(query));
  return (
    <div>
      <Segments
        label="Parcel status"
        options={[
          { key: 'AT_GATE' as const, label: 'At the gate' },
          { key: 'COLLECTED' as const, label: 'Collected' },
          { key: 'RETURNED' as const, label: 'Returned' },
          { key: 'ALL' as const, label: 'All' },
        ]}
        value={status}
        onChange={k => {
          setStatus(k);
          setPage(1);
        }}
      />
      <Input
        label="Courier"
        type="search"
        placeholder="Amazon, Flipkart, Swiggy"
        value={courier}
        onChange={e => {
          setCourier(e.target.value);
          setPage(1);
        }}
      />
      <LoadState
        load={load}
        feature="Parcels at the gate"
        isEmpty={d => d.items.length === 0}
        empty={{ title: 'No parcels', text: 'Parcels the guards keep at the gate show here.' }}
      >
        {data => (
          <>
            <Table
              cards
              caption="Parcel register"
              head={['Flat', 'Courier', 'Received', 'Age', 'Shelf', 'Status', '']}
            >
              {data.items.map(d => (
                <tr key={d.id} className={tr}>
                  <td data-label="Flat" className={`${td} font-semibold`}>
                    {d.unitLabel}
                  </td>
                  <td data-label="Courier" className={td}>
                    {d.courierName}
                    <span className="block text-[12.5px] text-muted">
                      {[
                        d.packageCount > 1 ? `${d.packageCount} packages` : null,
                        d.isPerishable ? 'Perishable' : null,
                        d.recipientName,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </span>
                  </td>
                  <td data-label="Received" className={td}>
                    {shortDateTime(d.receivedAt)}
                  </td>
                  <td data-label="Age" className={td}>
                    {d.status === 'AT_GATE' ? (
                      <span className={d.ageHours >= 168 ? 'font-semibold text-bad' : ''}>
                        {hoursText(d.ageHours)}
                      </span>
                    ) : (
                      '-'
                    )}
                  </td>
                  <td data-label="Shelf" className={td}>
                    {d.shelfLabel ?? '-'}
                  </td>
                  <td data-label="Status" className={td}>
                    <Chip tone={DELIVERY_TONE[d.status]}>{DELIVERY_LABEL[d.status]}</Chip>
                  </td>
                  <td data-label="" className={`${td} text-right`}>
                    {canEdit && d.status === 'AT_GATE' && (
                      <Button size="xs" variant="glass" onClick={() => setReturning(d)}>
                        Mark returned
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </Table>
            <Pager page={page} totalPages={data.totalPages} onPage={setPage} label="Pages of parcels" />
          </>
        )}
      </LoadState>
      <ConfirmReason
        open={returning != null}
        title="Return to courier"
        description={
          returning ? `The ${returning.courierName} parcel for ${returning.unitLabel} goes back.` : undefined
        }
        confirmLabel="Mark returned"
        variant="primary"
        minLength={3}
        onCancel={() => setReturning(null)}
        onConfirm={async reason => {
          if (!returning) return;
          try {
            await visitorsService.returnDelivery(returning.id, { reason, version: returning.version });
            toast.show('Parcel marked returned');
            setReturning(null);
            load.reload();
          } catch (e) {
            toast.show(gateError(e), 'error');
          }
        }}
      />
    </div>
  );
}
