'use client';
/**
 * Security › Sync health (spec 27 11.3, 8.7, 8.8; gate-console README 3.5, 3.6, 11.4 D25).
 *
 * - Banner per gate device that has not synced for more than 24 hours (`data.devices[].notSynced`).
 * - Filters of 8.7 (device, status, from / to society days up to 90 days, only batches with failed events, sort),
 *   the four summary tiles, the batch table and its pages.
 * - The device rows (app version, last seen, queue size, last synced).
 * - A drawer with the per-event results (type, status, code); no personal data comes from the server.
 * - Deep link from the `gate.sync_rejected` notification: `/security?tab=sync&batchId=<id>` opens the drawer.
 */
import { useState } from 'react';
import { ErrorState } from '@/components/common/ErrorState';
import { KV, Section } from '@/components/residents/common';
import { Alert } from '@/components/ui/Alert';
import { Checkbox } from '@/components/ui/Checkbox';
import { Chip, type Tone } from '@/components/ui/Chip';
import { Drawer } from '@/components/ui/Drawer';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { useLoad } from '@/hooks/useLoad';
import {
  securitySyncService,
  type SyncBatchQuery,
  type SyncDeviceHealth,
} from '@/services/securitySync.service';
import type { BatchStatus } from '@/types/gate';
import { Kpi, LoadState, Pager, Table, td, tr } from '@/components/visitors/common';
import { plainError, shortDateTime } from '@/components/visitors/format';

export const BATCH_LABEL: Record<BatchStatus, string> = {
  PROCESSING: 'Processing',
  COMPLETED: 'Completed',
  PARTIAL: 'Some failed',
  FAILED: 'Failed',
};
export const BATCH_TONE: Record<BatchStatus, Tone> = {
  PROCESSING: 'info',
  COMPLETED: 'ok',
  PARTIAL: 'warn',
  FAILED: 'bad',
};
const RESULT_TONE: Record<string, Tone> = {
  APPLIED: 'ok',
  DUPLICATE: 'neutral',
  CONFLICT: 'warn',
  REJECTED: 'bad',
};
const RESULT_LABEL: Record<string, string> = {
  APPLIED: 'Applied',
  DUPLICATE: 'Already received',
  CONFLICT: 'Conflict',
  REJECTED: 'Rejected',
};
/** Event types in plain words (spec 27 8.9). */
const TYPE_LABEL: Record<string, string> = {
  VISITOR_ENTRY_CREATE: 'Walk-in visitor',
  VISITOR_ENTRY_DECISION: 'Phone decision',
  VISITOR_ENTRY_CHECK_IN: 'Visitor check-in',
  VISITOR_ENTRY_EXIT: 'Visitor exit',
  VISITOR_ENTRY_CANCEL: 'Visit cancelled',
  PASS_ADMIT: 'Pass entry',
  DELIVERY_RECEIVE: 'Parcel received',
  DELIVERY_COLLECT: 'Parcel handed over',
  DELIVERY_RETURN: 'Parcel returned',
  PATROL_SCAN: 'Patrol scan',
  INCIDENT_CREATE: 'Incident',
  SOS_RAISE: 'SOS raised',
  SOS_ACK: 'SOS acknowledged',
  SOS_RESOLVE: 'SOS resolved',
  KEY_ISSUE: 'Key issued',
  KEY_RETURN: 'Key returned',
};

const DAY_MS = 86_400_000;
const MAX_RANGE_DAYS = 90;

/** Client check of the 8.7 date rules (the server answers 400 too). */
export function rangeError(from: string, to: string): string | null {
  if (!from || !to) return null;
  const a = Date.parse(`${from}T00:00:00Z`);
  const b = Date.parse(`${to}T00:00:00Z`);
  if (b < a) return 'The end date must be on or after the start date.';
  if ((b - a) / DAY_MS + 1 > MAX_RANGE_DAYS) return 'Choose at most 90 days.';
  return null;
}

function NotSyncedBanner({ devices }: { devices: SyncDeviceHealth[] }) {
  const stale = devices.filter(d => d.notSynced);
  if (stale.length === 0) return null;
  return (
    <div className="mb-3 flex flex-col gap-2" data-testid="sync-not-synced">
      {stale.map(d => (
        <Alert key={d.deviceId} tone="warn">
          <strong>{d.deviceName}</strong> has not synced for more than 24 hours (last synced:{' '}
          {d.lastSyncedAt ? shortDateTime(d.lastSyncedAt) : 'never'}).
        </Alert>
      ))}
    </div>
  );
}

function DevicesBlock({ devices }: { devices: SyncDeviceHealth[] }) {
  if (devices.length === 0) return null;
  return (
    <Section title="Gate devices">
      <Table
        caption="Sync of each gate device"
        head={['Device', 'App version', 'Last seen', 'Waiting events', 'Last synced', 'Sync']}
      >
        {devices.map(d => (
          <tr key={d.deviceId} className={tr} data-testid="sync-device-row">
            <td className={`${td} font-semibold`}>{d.deviceName}</td>
            <td className={td}>{d.appVersion ?? '-'}</td>
            <td className={td}>{d.lastSeenAt ? shortDateTime(d.lastSeenAt) : '-'}</td>
            <td className={td}>{d.pendingQueueSize ?? '-'}</td>
            <td className={td}>{d.lastSyncedAt ? shortDateTime(d.lastSyncedAt) : 'Never'}</td>
            <td className={td}>
              {d.notSynced ? (
                <Chip tone="warn">Not synced over 24 h</Chip>
              ) : (
                <Chip tone="ok">Up to date</Chip>
              )}
            </td>
          </tr>
        ))}
      </Table>
    </Section>
  );
}

export function SyncBatchDrawer({ id, onClose }: { id: number; onClose: () => void }) {
  const load = useLoad(() => securitySyncService.detail(id), id);
  const b = load.data;
  return (
    <Drawer open onClose={onClose} title={`Sync batch #${id}`}>
      {load.error != null ? (
        <ErrorState error={plainError(load.error)} />
      ) : !b ? (
        <div className="skeleton h-40 w-full" aria-busy="true" aria-label="Loading" />
      ) : (
        <div data-testid="sync-batch-drawer">
          <dl className="mb-4">
            <KV label="Status">
              <Chip tone={BATCH_TONE[b.status]}>{BATCH_LABEL[b.status] ?? b.status}</Chip>
            </KV>
            <KV label="Device">{b.deviceName ?? `#${b.deviceId}`}</KV>
            <KV label="Sent by">{b.senderName ?? '-'}</KV>
            <KV label="Received">{shortDateTime(b.receivedAt)}</KV>
            <KV label="Finished">{b.completedAt ? shortDateTime(b.completedAt) : '-'}</KV>
            <KV label="Events">
              {b.eventCount} · {b.appliedCount} applied · {b.duplicateCount} repeats · {b.conflictCount}{' '}
              conflicts · {b.rejectedCount} rejected
            </KV>
            <KV label="Tries">{b.attemptCount}</KV>
            <KV label="App version">{b.appVersion ?? '-'}</KV>
            <KV label="Event times">
              {b.oldestEventAt ? shortDateTime(b.oldestEventAt) : '-'} to{' '}
              {b.newestEventAt ? shortDateTime(b.newestEventAt) : '-'}
            </KV>
            {b.clockOffsetMs != null && (
              <KV label="Tablet clock">
                {Math.abs(b.clockOffsetMs) < 1000
                  ? 'Correct'
                  : `${Math.round(Math.abs(b.clockOffsetMs) / 1000)} s ${b.clockOffsetMs > 0 ? 'ahead' : 'behind'}`}
              </KV>
            )}
            {b.firstSeq != null && (
              <KV label="Sequence">
                {b.firstSeq} to {b.lastSeq}
              </KV>
            )}
            {b.recoveredFromQuarantine && <KV label="Recovered">From a revoked tablet</KV>}
          </dl>
          <Section title="Results per event">
            {b.resultSummary.length === 0 ? (
              <p className="text-[14px] text-muted">
                {b.status === 'PROCESSING' ? 'Still being processed.' : 'No results.'}
              </p>
            ) : (
              <Table caption="Results per event" head={['#', 'Event', 'Result', 'Code', 'Record']}>
                {b.resultSummary.map(r => (
                  <tr key={r.i} className={tr} data-testid="sync-result-row">
                    <td className={td}>{r.i + 1}</td>
                    <td className={td}>{TYPE_LABEL[r.type] ?? r.type}</td>
                    <td className={td}>
                      <Chip tone={RESULT_TONE[r.status] ?? 'neutral'}>
                        {RESULT_LABEL[r.status] ?? r.status}
                      </Chip>
                    </td>
                    <td className={`${td} font-mono text-[12.5px]`}>{r.code ?? '-'}</td>
                    <td className={td}>
                      {r.entityType && r.entityId ? `${r.entityType} #${r.entityId}` : '-'}
                    </td>
                  </tr>
                ))}
              </Table>
            )}
          </Section>
        </div>
      )}
    </Drawer>
  );
}

/** Sync health tab. `initialBatchId` comes from `?batchId=` (notification deep link). */
export function SyncHealthTab({ initialBatchId = null }: { initialBatchId?: number | null }) {
  const [deviceId, setDeviceId] = useState('');
  const [status, setStatus] = useState<BatchStatus | ''>('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [hasRejected, setHasRejected] = useState(false);
  const [sort, setSort] = useState<'receivedAt' | 'eventCount' | 'rejectedCount'>('receivedAt');
  const [page, setPage] = useState(1);
  const [openId, setOpenId] = useState<number | null>(initialBatchId);
  const range = rangeError(from, to);
  const query: SyncBatchQuery = {
    ...(deviceId ? { deviceId: Number(deviceId) } : {}),
    ...(status ? { status } : {}),
    ...(!range && from ? { from } : {}),
    ...(!range && to ? { to } : {}),
    ...(hasRejected ? { hasRejected: true } : {}),
    sortBy: sort,
    sortOrder: 'desc',
    page,
    limit: 20,
  };
  const list = useLoad(() => securitySyncService.list(query), JSON.stringify(query));
  const devices = list.data?.devices ?? [];
  const set =
    <T,>(fn: (v: T) => void) =>
    (v: T) => {
      fn(v);
      setPage(1);
    };

  return (
    <div data-testid="sync-health">
      <NotSyncedBanner devices={devices} />
      <div className="mb-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <Select
          label="Device"
          value={deviceId}
          onChange={e => set(setDeviceId)(e.target.value)}
          options={[
            { value: '', label: 'All devices' },
            ...devices.map(d => ({ value: String(d.deviceId), label: d.deviceName })),
          ]}
        />
        <Select
          label="Status"
          value={status}
          onChange={e => set(setStatus)(e.target.value as BatchStatus | '')}
          options={[
            { value: '', label: 'Any status' },
            ...(Object.keys(BATCH_LABEL) as BatchStatus[]).map(s => ({ value: s, label: BATCH_LABEL[s] })),
          ]}
        />
        <Select
          label="Sort by"
          value={sort}
          onChange={e => set(setSort)(e.target.value as typeof sort)}
          options={[
            { value: 'receivedAt', label: 'Newest first' },
            { value: 'eventCount', label: 'Most events' },
            { value: 'rejectedCount', label: 'Most rejected' },
          ]}
        />
        <Input label="From" type="date" value={from} onChange={e => set(setFrom)(e.target.value)} />
        <Input
          label="To"
          type="date"
          value={to}
          onChange={e => set(setTo)(e.target.value)}
          error={range ?? undefined}
        />
        <div className="flex items-end pb-2">
          <Checkbox
            label="Only batches with rejected events"
            checked={hasRejected}
            onChange={e => set(setHasRejected)(e.target.checked)}
          />
        </div>
      </div>
      {list.data && (
        <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4" data-testid="sync-summary">
          <Kpi label="Batches" value={list.data.summary.batches} />
          <Kpi label="Events" value={list.data.summary.events} />
          <Kpi
            label="Rejected events"
            value={list.data.summary.rejected}
            tone={list.data.summary.rejected > 0 ? 'bad' : undefined}
          />
          <Kpi
            label="Oldest pending (hours)"
            value={list.data.summary.oldestPendingAgeHours ?? '-'}
            tone={list.data.summary.oldestPendingAgeHours != null ? 'warn' : undefined}
          />
        </div>
      )}
      <LoadState
        load={list}
        feature="Offline guard console"
        isEmpty={d => d.items.length === 0}
        empty={{
          title: 'No sync batches',
          text: 'Gate tablets send a batch when they come back online after working offline.',
        }}
      >
        {data => (
          <>
            <Table
              caption="Sync batches"
              head={[
                'Received',
                'Device',
                'Events',
                'Applied',
                'Conflicts',
                'Rejected',
                'Status',
                'App version',
              ]}
            >
              {data.items.map(b => (
                <tr
                  key={b.id}
                  className={`${tr} cursor-pointer hover:bg-white/40`}
                  onClick={() => setOpenId(b.id)}
                  data-testid="sync-batch-row"
                >
                  <td className={td}>
                    <button
                      type="button"
                      className="text-left font-semibold underline-offset-2 hover:underline"
                      onClick={e => {
                        e.stopPropagation();
                        setOpenId(b.id);
                      }}
                    >
                      {shortDateTime(b.receivedAt)}
                    </button>
                  </td>
                  <td className={td}>
                    {b.deviceName ?? `#${b.deviceId}`}
                    {b.senderName && <span className="block text-[12.5px] text-muted">{b.senderName}</span>}
                  </td>
                  <td className={td}>{b.eventCount}</td>
                  <td className={td}>{b.appliedCount + b.duplicateCount}</td>
                  <td className={td}>{b.conflictCount}</td>
                  <td className={`${td} ${b.rejectedCount > 0 ? 'font-bold text-bad' : ''}`}>
                    {b.rejectedCount}
                  </td>
                  <td className={td}>
                    <Chip tone={BATCH_TONE[b.status]}>{BATCH_LABEL[b.status] ?? b.status}</Chip>
                  </td>
                  <td className={td}>{b.appVersion ?? '-'}</td>
                </tr>
              ))}
            </Table>
            <Pager page={page} totalPages={data.totalPages} onPage={setPage} label="Pages of sync batches" />
          </>
        )}
      </LoadState>
      <div className="mt-4">
        <DevicesBlock devices={devices} />
      </div>
      {openId != null && <SyncBatchDrawer id={openId} onClose={() => setOpenId(null)} />}
    </div>
  );
}
