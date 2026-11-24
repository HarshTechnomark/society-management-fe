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
import type { PassStatus, VisitorPass } from '@/types/visitors';
import { LoadState, Pager, Table, cardTd as td, cardTr as tr } from './common';
import { PASS_LABEL, PASS_TONE, TYPE_LABEL, WEEKDAY_LABEL, gateError, shortDateTime } from './format';
import { NewPassModal } from './NewPassModal';

type StatusKey = PassStatus | 'ALL';

export function passWindow(p: VisitorPass): string {
  if (p.passType === 'ONE_TIME') return `${shortDateTime(p.validFrom)} to ${shortDateTime(p.validUntil)}`;
  const days = p.daysOfWeek.length === 7 ? 'Every day' : p.daysOfWeek.map(d => WEEKDAY_LABEL[d]).join(', ');
  return `${days} ${p.windowStart ?? ''}-${p.windowEnd ?? ''} · ${p.startDate ?? ''} to ${p.endDate ?? ''}`;
}

/** Passes tab (spec 11.1): table, New pass, Cancel. */
export function PassesTab({ canEdit }: { canEdit: boolean }) {
  const toast = useToast();
  const [status, setStatus] = useState<StatusKey>('ACTIVE');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [creating, setCreating] = useState(false);
  const [cancelling, setCancelling] = useState<VisitorPass | null>(null);
  const query = { status: status === 'ALL' ? undefined : status, q: q.trim() || undefined, page, limit: 20 };
  const load = useLoad(() => visitorsService.passes(query), JSON.stringify(query));
  return (
    <div>
      <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
        <Segments
          label="Pass status"
          options={[
            { key: 'ACTIVE' as const, label: 'Active' },
            { key: 'USED' as const, label: 'Used' },
            { key: 'EXPIRED' as const, label: 'Expired' },
            { key: 'CANCELLED' as const, label: 'Cancelled' },
            { key: 'ALL' as const, label: 'All' },
          ]}
          value={status}
          onChange={k => {
            setStatus(k);
            setPage(1);
          }}
        />
        {canEdit && <Button onClick={() => setCreating(true)}>New pass</Button>}
      </div>
      <Input
        label="Search"
        type="search"
        placeholder="Visitor name or flat"
        value={q}
        onChange={e => {
          setQ(e.target.value);
          setPage(1);
        }}
      />
      <LoadState
        load={load}
        feature="Visitor passes"
        isEmpty={d => d.items.length === 0}
        empty={{
          title: 'No passes',
          text: 'Passes let a guest walk in with a code or QR.',
          action: canEdit ? <Button onClick={() => setCreating(true)}>New pass</Button> : undefined,
        }}
      >
        {data => (
          <>
            <Table
              cards
              caption="Visitor passes"
              head={['Visitor', 'Flat', 'Type', 'Window', 'Uses', 'Status', '']}
            >
              {data.items.map(p => (
                <tr key={p.id} className={tr}>
                  <td data-label="Visitor" className={td}>
                    <span className="block font-semibold">{p.visitorName}</span>
                    <span className="block text-[12.5px] text-muted">
                      {[TYPE_LABEL[p.visitorType], p.visitorMobileMasked, p.purpose]
                        .filter(Boolean)
                        .join(' · ')}
                    </span>
                  </td>
                  <td data-label="Flat" className={td}>
                    {p.hostType === 'SOCIETY' ? 'Society event' : (p.unitLabel ?? '-')}
                  </td>
                  <td data-label="Type" className={td}>
                    {p.passType === 'ONE_TIME' ? 'One time' : 'Recurring'}
                  </td>
                  <td data-label="Window" className={`${td} text-[13px]`}>
                    {passWindow(p)}
                  </td>
                  <td data-label="Uses" className={td}>
                    {p.maxEntries != null ? `${p.entriesUsed} of ${p.maxEntries}` : p.entriesUsed}
                  </td>
                  <td data-label="Status" className={td}>
                    <Chip tone={PASS_TONE[p.status]}>{PASS_LABEL[p.status]}</Chip>
                  </td>
                  <td data-label="" className={`${td} text-right`}>
                    {canEdit && p.status === 'ACTIVE' && (
                      <Button size="xs" variant="danger-soft" onClick={() => setCancelling(p)}>
                        Cancel
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </Table>
            <Pager page={page} totalPages={data.totalPages} onPage={setPage} label="Pages of passes" />
          </>
        )}
      </LoadState>
      {creating && (
        <NewPassModal
          onClose={() => setCreating(false)}
          onCreated={() => {
            setCreating(false);
            load.reload();
          }}
        />
      )}
      <ConfirmReason
        open={cancelling != null}
        title="Cancel pass"
        description={cancelling ? `The pass for ${cancelling.visitorName} stops working at once.` : undefined}
        confirmLabel="Cancel pass"
        minLength={0}
        onCancel={() => setCancelling(null)}
        onConfirm={async reason => {
          if (!cancelling) return;
          try {
            await visitorsService.cancelPass(cancelling.id, {
              ...(reason ? { reason } : {}),
              version: cancelling.version,
            });
            toast.show('Pass cancelled');
            setCancelling(null);
            load.reload();
          } catch (e) {
            toast.show(gateError(e), 'error');
          }
        }}
      />
    </div>
  );
}
