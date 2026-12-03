'use client';
import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { useToast } from '@/components/ui/Toast';
import { LoadState, Pager, Table, cardTd as td, cardTr as tr } from '@/components/visitors/common';
import { PERMISSIONS } from '@/constants/permissions';
import { useFeature } from '@/hooks/useFeature';
import { useLoad } from '@/hooks/useLoad';
import { usePermission } from '@/hooks/usePermission';
import { inr } from '@/lib/money';
import {
  STICKER_STATUSES,
  TAG_TYPES,
  parkingVehiclesService as svc,
  type Sticker,
  type StickerListQuery,
  type StickerStatus,
  type TagType,
} from '@/services/parking.vehicles';
import {
  PARKING_FEATURE,
  STICKER_STATUS_LABEL,
  STICKER_STATUS_TONE,
  TAG_LABEL,
  dayText,
  plainParkingError,
} from '../vehicles/format';
import { IssueStickerDialog } from './IssueStickerDialog';
import {
  STICKER_ACTION_LABEL,
  StickerActionDialog,
  stickerActions,
  type StickerAction,
} from './StickerActions';

export interface StickerFilters {
  status: StickerStatus | 'ALL';
  tagType: TagType | '';
  expiring: '' | '30' | '60' | '90';
  q: string;
  page: number;
}
export const initialStickerFilters: StickerFilters = {
  status: 'ISSUED',
  tagType: '',
  expiring: '',
  q: '',
  page: 1,
};

/** The 8.13 query of the filters ("All" sends every status; the API default is ISSUED). */
export function stickerListQuery(f: StickerFilters): StickerListQuery {
  return {
    status: f.status === 'ALL' ? [...STICKER_STATUSES] : [f.status],
    ...(f.tagType ? { tagType: f.tagType } : {}),
    ...(f.expiring ? { expiringWithinDays: Number(f.expiring) } : {}),
    ...(f.q.trim() ? { q: f.q.trim() } : {}),
    page: f.page,
    limit: 20,
  };
}

/** Admin › Parking › Stickers (spec 11.1): number, type, plate, flat, issued, valid to, status; Issue and the row actions. */
export function StickersTab() {
  const canEdit = usePermission(PERMISSIONS.parking.vehicles.edit);
  const stickersOn = useFeature(PARKING_FEATURE.stickers);
  const renewalOn = useFeature(PARKING_FEATURE.renewal);
  const toast = useToast();
  const [f, setF] = useState<StickerFilters>(initialStickerFilters);
  const [tick, setTick] = useState(0);
  const [issuing, setIssuing] = useState(false);
  const [acting, setActing] = useState<{ sticker: Sticker; action: StickerAction } | null>(null);
  const set = (p: Partial<StickerFilters>) => setF(prev => ({ ...prev, page: 1, ...p }));
  const query = stickerListQuery(f);
  const load = useLoad(
    () =>
      svc.stickers(query).catch(e => {
        throw plainParkingError(e);
      }),
    `${JSON.stringify(query)}-${tick}`,
  );
  const changed = () => setTick(t => t + 1);
  const write = canEdit && stickersOn;

  return (
    <div>
      <div className="mb-2 grid grid-cols-2 gap-x-3 md:grid-cols-4">
        <Select
          label="Status"
          value={f.status}
          onChange={e => set({ status: e.target.value as StickerFilters['status'] })}
          options={[
            ...STICKER_STATUSES.map(s => ({ value: s, label: STICKER_STATUS_LABEL[s] })),
            { value: 'ALL', label: 'All statuses' },
          ]}
        />
        <Select
          label="Type"
          value={f.tagType}
          onChange={e => set({ tagType: e.target.value as TagType | '' })}
          options={[
            { value: '', label: 'Any type' },
            ...TAG_TYPES.map(t => ({ value: t, label: TAG_LABEL[t] })),
          ]}
        />
        {renewalOn && (
          <Select
            label="Valid to"
            value={f.expiring}
            onChange={e => set({ expiring: e.target.value as StickerFilters['expiring'] })}
            options={[
              { value: '', label: 'Any date' },
              { value: '30', label: 'Ends within 30 days' },
              { value: '60', label: 'Ends within 60 days' },
              { value: '90', label: 'Ends within 90 days' },
            ]}
          />
        )}
        <Input
          label="Search"
          type="search"
          placeholder="Sticker number"
          value={f.q}
          maxLength={30}
          onChange={e => set({ q: e.target.value })}
        />
        <div className="flex items-end pb-4">
          {write && <Button onClick={() => setIssuing(true)}>Issue sticker</Button>}
        </div>
      </div>
      <LoadState
        load={load}
        feature="Stickers and RFID tags"
        isEmpty={d => d.items.length === 0}
        empty={{
          title: 'No stickers issued',
          text: 'Stickers and tags of active vehicles show here.',
          action: write ? <Button onClick={() => setIssuing(true)}>Issue sticker</Button> : undefined,
        }}
      >
        {data => (
          <>
            <Table
              cards
              caption="Stickers"
              head={['Number', 'Type', 'Vehicle', 'Flat', 'Issued', 'Valid to', 'Fee', 'Status', '']}
            >
              {data.items.map(s => {
                const actions = write ? stickerActions(s, renewalOn) : [];
                return (
                  <tr key={s.id} className={tr}>
                    <td data-label="Number" className={`${td} font-semibold`}>
                      {s.stickerNo}
                    </td>
                    <td data-label="Type" className={td}>
                      {TAG_LABEL[s.tagType]}
                    </td>
                    <td data-label="Vehicle" className={`${td} font-mono`}>
                      {s.regNo ?? '-'}
                    </td>
                    <td data-label="Flat" className={td}>
                      {s.unitLabel}
                    </td>
                    <td data-label="Issued" className={td}>
                      {dayText(s.issuedOn)}
                    </td>
                    <td data-label="Valid to" className={td}>
                      {s.validTo ? dayText(s.validTo) : 'No end'}
                    </td>
                    <td data-label="Fee" className={td}>
                      {s.feePaise ? inr(s.feePaise) : '-'}
                    </td>
                    <td data-label="Status" className={td}>
                      <Chip tone={STICKER_STATUS_TONE[s.status]}>{STICKER_STATUS_LABEL[s.status]}</Chip>
                    </td>
                    <td data-label="" className={`${td} text-right`}>
                      <div className="flex flex-wrap justify-end gap-1">
                        {actions.map(a => (
                          <Button
                            key={a}
                            size="xs"
                            variant={a === 'REVOKE' ? 'danger-soft' : 'glass'}
                            onClick={() => setActing({ sticker: s, action: a })}
                            aria-label={`${STICKER_ACTION_LABEL[a]} ${s.stickerNo}`}
                          >
                            {STICKER_ACTION_LABEL[a]}
                          </Button>
                        ))}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </Table>
            <Pager
              page={f.page}
              totalPages={data.totalPages}
              onPage={p => setF(prev => ({ ...prev, page: p }))}
              label="Pages of stickers"
            />
          </>
        )}
      </LoadState>
      {issuing && (
        <IssueStickerDialog
          onClose={() => setIssuing(false)}
          onDone={() => {
            setIssuing(false);
            changed();
          }}
        />
      )}
      {acting && (
        <StickerActionDialog
          sticker={acting.sticker}
          action={acting.action}
          onClose={() => setActing(null)}
          onError={m => toast.show(m, 'error')}
          onDone={m => {
            setActing(null);
            toast.show(m);
            changed();
          }}
        />
      )}
    </div>
  );
}
