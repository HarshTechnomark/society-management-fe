'use client';
import { useEffect, useState } from 'react';
import { Pager, useServerList } from '@/components/billing/useServerList';
import { EmptyState } from '@/components/common/EmptyState';
import { ErrorState } from '@/components/common/ErrorState';
import { Segments } from '@/components/residents/common';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { shortDate } from '@/lib/money';
import { metersService } from '@/services/vendors.meters';
import { METER_TYPES, type MeterStatus, type MeterType } from '@/types/vendors';
import { METER_SCOPE_LABEL, METER_STATUS_CHIP, METER_TYPE_LABEL, milliWithUom } from '../format';
import type { VendorsCaps } from '../hooks';
import { MeterDrawer, NewMeterDrawer } from './MeterDrawer';

type Scope = 'LIVE' | 'FAULTY' | 'ALL';
const STATUSES: Record<Scope, MeterStatus[] | undefined> = {
  LIVE: ['ACTIVE', 'FAULTY'],
  FAULTY: ['FAULTY'],
  ALL: undefined,
};
export const METERS_EMPTY = 'No meters. Add the society main meter and flat sub-meters.';

/** S13 meters table (8.8.1): type, status and search filters; Add meter; a row opens the meter drawer. */
export function MetersPanel({ caps, openId }: { caps: VendorsCaps; openId: number | null }) {
  const [scope, setScope] = useState<Scope>('LIVE');
  const [type, setType] = useState<MeterType | ''>('');
  const [text, setText] = useState('');
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<number | 'new' | null>(openId);
  useEffect(() => {
    const t = setTimeout(() => setQ(text.trim()), 250);
    return () => clearTimeout(t);
  }, [text]);
  const list = useServerList(
    page =>
      metersService
        .list({ status: STATUSES[scope], meterType: type || undefined, q: q || undefined, page, limit: 20 })
        .then(r => ({ items: r.items, pagination: r.pagination ?? null })),
    `${scope}:${type}:${q}`,
  );
  const filtered = scope !== 'LIVE' || type !== '' || q !== '';

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-wrap items-end gap-3">
          <Segments
            label="Meter status"
            value={scope}
            onChange={setScope}
            options={[
              { key: 'LIVE', label: 'In use' },
              { key: 'FAULTY', label: 'Faulty' },
              { key: 'ALL', label: 'All' },
            ]}
          />
          <div className="mb-3 w-44">
            <Select
              label="Type"
              value={type}
              onChange={e => setType(e.target.value as MeterType | '')}
              options={[
                { value: '', label: 'All types' },
                ...METER_TYPES.map(t => ({ value: t, label: METER_TYPE_LABEL[t] })),
              ]}
            />
          </div>
          <div className="mb-3 w-52">
            <Input
              label="Search"
              placeholder="Code or serial"
              value={text}
              onChange={e => setText(e.target.value)}
            />
          </div>
        </div>
        {caps.meters.create && (
          <Button size="sm" className="mb-3" onClick={() => setOpen('new')}>
            Add meter
          </Button>
        )}
      </div>

      {list.error ? (
        <ErrorState
          error={list.error}
          action={
            <Button size="sm" onClick={list.reload}>
              Try again
            </Button>
          }
        />
      ) : list.loading ? (
        <div aria-busy="true" aria-label="Loading">
          {[0, 1, 2].map(i => (
            <div key={i} className="skeleton mb-2 h-12 w-full" />
          ))}
        </div>
      ) : list.rows.length === 0 ? (
        <EmptyState
          title={filtered ? 'No meters match' : 'No meters'}
          text={filtered ? 'Try other filters.' : METERS_EMPTY}
          action={
            !filtered && caps.meters.create ? (
              <Button size="sm" onClick={() => setOpen('new')}>
                Add meter
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-[13.5px]" aria-label="Meters">
            <thead className="text-[12px] uppercase tracking-wide text-muted">
              <tr>
                <th className="py-2 pr-3">Code</th>
                <th className="py-2 pr-3">Type</th>
                <th className="py-2 pr-3">Where</th>
                <th className="py-2 pr-3">Last reading</th>
                <th className="py-2 pr-3">Status</th>
              </tr>
            </thead>
            <tbody>
              {list.rows.map(m => {
                const [label, tone] = METER_STATUS_CHIP[m.status];
                return (
                  <tr key={m.id} data-testid={`meter-${m.id}`} className="border-t border-black/5">
                    <td className="py-2 pr-3">
                      <button
                        type="button"
                        className="font-semibold text-navy underline-offset-2 hover:underline"
                        onClick={() => setOpen(m.id)}
                      >
                        {m.meterCode}
                      </button>
                      {m.isBillable && (
                        <Chip tone="gold" className="ml-2">
                          Billable
                        </Chip>
                      )}
                    </td>
                    <td className="py-2 pr-3">{METER_TYPE_LABEL[m.meterType]}</td>
                    <td className="py-2 pr-3">
                      {METER_SCOPE_LABEL[m.scope]}
                      {m.unit ? ` ${m.unit.label}` : ''}
                      {m.asset ? ` ${m.asset.assetCode}` : ''}
                    </td>
                    <td className="py-2 pr-3">
                      {milliWithUom(m.lastReadingMilli, m.uom)}
                      {m.lastReadingDate && (
                        <span className="block text-[12px] text-muted">{shortDate(m.lastReadingDate)}</span>
                      )}
                    </td>
                    <td className="py-2 pr-3">
                      <Chip tone={tone}>{label}</Chip>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <Pager pagination={list.pagination} page={list.page} onPage={list.setPage} />

      {open === 'new' && (
        <NewMeterDrawer
          caps={caps}
          onClose={() => setOpen(null)}
          onSaved={id => {
            setOpen(id);
            list.reload();
          }}
        />
      )}
      {typeof open === 'number' && (
        <MeterDrawer
          meterId={open}
          caps={caps}
          onClose={() => setOpen(null)}
          onChanged={id => {
            if (id && id !== open) setOpen(id);
            list.reload();
          }}
        />
      )}
    </div>
  );
}
