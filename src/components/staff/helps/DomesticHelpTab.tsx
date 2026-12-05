'use client';
import { useState } from 'react';
import { ConfirmReason } from '@/components/common/ConfirmReason';
import { Segments } from '@/components/residents/common';
import { LoadState, Pager, Table, cardTd as td, cardTr as tr } from '@/components/visitors/common';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { useToast } from '@/components/ui/Toast';
import { useLoad } from '@/hooks/useLoad';
import { domesticHelpService as svc } from '@/services/staff.helps';
import {
  HELP_TYPES,
  VERIFICATION_STATUSES,
  type Help,
  type HelpType,
  type PersonVerificationStatus,
} from '@/types/staff';
import {
  HELP_STATUS_CHIP,
  HELP_TYPE_LABEL,
  VERIFICATION_CHIP,
  isStale,
  plainStaffError,
  ratingLabel,
  staffError,
} from '../format';
import { useStaffCaps } from '../hooks';
import { HelpDrawer } from './HelpDrawer';
import { AddHelpDialog } from './HelpDialogs';
import { helpListQuery, initialHelpFilters, type HelpFilters, type HelpSegment } from './helpForm';

/** "A-1203, B-0402" for the Flats cell; ended or rejected links are left out. */
const liveUnits = (h: Help) =>
  h.units.filter(u => u.status === 'ACTIVE' || u.status === 'PENDING_APPROVAL').map(u => u.unitLabel);

/**
 * Admin › Staff › Domestic help (spec 11.1): segments All, Pending approval (count), Active, Inactive, Blocked, Rejected;
 * search and filters (8.9); table Name, Type, Flats (count, labels on hover), Rating, Verification, Inside;
 * Approve / Reject on pending rows; row → Help drawer; Add help.
 */
export function DomesticHelpTab() {
  const caps = useStaffCaps();
  const toast = useToast();
  const [f, setF] = useState<HelpFilters>(initialHelpFilters);
  const [tick, setTick] = useState(0);
  const [open, setOpen] = useState<number | null>(null);
  const [adding, setAdding] = useState(false);
  const [rejecting, setRejecting] = useState<Help | null>(null);
  const [busy, setBusy] = useState<number | null>(null);
  const set = (p: Partial<HelpFilters>) => setF(prev => ({ ...prev, page: 1, ...p }));
  const query = helpListQuery(f);
  const load = useLoad(
    () =>
      svc.list(query).catch(e => {
        throw plainStaffError(e);
      }),
    `${JSON.stringify(query)}-${tick}`,
  );
  const pending = useLoad(
    () =>
      svc
        .list({ status: ['PENDING_APPROVAL'], limit: 1 })
        .then(r => r.pagination?.total ?? r.items.length)
        .catch(() => null),
    `pending-${tick}`,
  );
  const changed = () => setTick(t => t + 1);

  const decide = async (h: Help, fn: () => Promise<unknown>, done: string) => {
    setBusy(h.id);
    try {
      await fn();
      toast.show(done);
      setRejecting(null);
      changed();
    } catch (e) {
      if (isStale(e)) {
        setRejecting(null);
        changed();
      }
      toast.show(staffError(e), 'error');
    } finally {
      setBusy(null);
    }
  };

  const segments: { key: HelpSegment; label: string; count?: number }[] = [
    { key: 'all', label: 'All' },
    { key: 'pending', label: 'Pending approval', ...(pending.data != null ? { count: pending.data } : {}) },
    { key: 'active', label: 'Active' },
    { key: 'inactive', label: 'Inactive' },
    { key: 'blocked', label: 'Blocked' },
    { key: 'rejected', label: 'Rejected' },
  ];
  const addButton = caps.help.create ? <Button onClick={() => setAdding(true)}>Add help</Button> : undefined;
  const filtered = f.segment !== 'all' || !!query.q || !!f.helpType || !!f.verificationStatus;

  return (
    <div>
      <Segments
        label="Help status"
        options={segments}
        value={f.segment}
        onChange={segment => set({ segment })}
      />
      <div className="mb-2 grid grid-cols-2 gap-x-3 md:grid-cols-4">
        <Input
          label="Search"
          type="search"
          placeholder="Name or last 4 digits"
          value={f.q}
          maxLength={60}
          onChange={e => set({ q: e.target.value })}
        />
        <Select
          label="Type"
          value={f.helpType}
          onChange={e => set({ helpType: e.target.value as HelpType | '' })}
          options={[
            { value: '', label: 'Any type' },
            ...HELP_TYPES.map(t => ({ value: t, label: HELP_TYPE_LABEL[t] })),
          ]}
        />
        <Select
          label="Police verification"
          value={f.verificationStatus}
          onChange={e => set({ verificationStatus: e.target.value as PersonVerificationStatus | '' })}
          options={[
            { value: '', label: 'Any' },
            ...VERIFICATION_STATUSES.map(s => ({ value: s, label: VERIFICATION_CHIP[s][0] })),
          ]}
        />
        <Select
          label="Sort by"
          value={f.sortBy}
          onChange={e => set({ sortBy: e.target.value as HelpFilters['sortBy'] })}
          options={[
            { value: 'name', label: 'Name' },
            { value: 'createdAt', label: 'Newest' },
            { value: 'ratingAvg', label: 'Rating' },
          ]}
        />
      </div>
      {addButton && <div className="mb-3 flex justify-end">{addButton}</div>}
      <LoadState
        load={load}
        feature="Domestic help"
        isEmpty={d => d.items.length === 0}
        empty={
          filtered
            ? { title: 'No help matches', text: 'Change the filters or the search.' }
            : {
                title: 'No domestic help yet',
                text: 'Residents add their help from the app.',
                action: addButton,
              }
        }
      >
        {data => (
          <>
            <Table
              cards
              caption="Domestic help"
              head={['Name', 'Type', 'Flats', 'Rating', 'Verification', 'Status', 'Inside', '']}
            >
              {data.items.map(h => {
                const units = liveUnits(h);
                const [sl, st] = HELP_STATUS_CHIP[h.status];
                const [vl, vt] = VERIFICATION_CHIP[h.verificationStatus];
                const pendingRow = h.status === 'PENDING_APPROVAL';
                return (
                  <tr key={h.id} className={tr}>
                    <td data-label="Name" className={`${td} font-semibold`}>
                      {h.name}
                      {h.mobile && (
                        <span className="block text-[12.5px] font-normal text-muted">{h.mobile}</span>
                      )}
                    </td>
                    <td data-label="Type" className={td}>
                      {HELP_TYPE_LABEL[h.helpType]}
                    </td>
                    <td data-label="Flats" className={td}>
                      <span title={units.join(', ') || undefined}>{units.length}</span>
                      {units.length > 0 && <span className="sr-only"> ({units.join(', ')})</span>}
                    </td>
                    <td data-label="Rating" className={td}>
                      {ratingLabel(h.ratingAvg, h.ratingCount)}
                    </td>
                    <td data-label="Verification" className={td}>
                      <Chip tone={vt}>{vl}</Chip>
                    </td>
                    <td data-label="Status" className={td}>
                      <Chip tone={st}>{sl}</Chip>
                    </td>
                    <td data-label="Inside" className={td}>
                      {h.insideNow ? <Chip tone="info">Inside</Chip> : '-'}
                    </td>
                    <td data-label="" className={`${td} text-right`}>
                      <span className="inline-flex flex-wrap justify-end gap-1.5">
                        {pendingRow && caps.help.approve && (
                          <>
                            <Button
                              size="xs"
                              loading={busy === h.id}
                              aria-label={`Approve ${h.name}`}
                              onClick={() =>
                                void decide(
                                  h,
                                  () => svc.approve(h.id, { version: h.version }),
                                  `${h.name} approved.`,
                                )
                              }
                            >
                              Approve
                            </Button>
                            <Button
                              size="xs"
                              variant="danger-soft"
                              aria-label={`Reject ${h.name}`}
                              onClick={() => setRejecting(h)}
                            >
                              Reject
                            </Button>
                          </>
                        )}
                        <Button
                          size="xs"
                          variant="glass"
                          aria-label={`Open ${h.name}`}
                          onClick={() => setOpen(h.id)}
                        >
                          Open
                        </Button>
                      </span>
                    </td>
                  </tr>
                );
              })}
            </Table>
            <Pager
              page={f.page}
              totalPages={data.pagination?.totalPages ?? 1}
              onPage={p => setF(prev => ({ ...prev, page: p }))}
              label="Pages of domestic help"
            />
          </>
        )}
      </LoadState>
      {rejecting && (
        <ConfirmReason
          open
          title={`Reject ${rejecting.name}`}
          description="Her flat links are rejected too and the resident who added her is told."
          confirmLabel="Reject"
          maxLength={300}
          onCancel={() => setRejecting(null)}
          onConfirm={reason =>
            decide(
              rejecting,
              () => svc.reject(rejecting.id, { reason, version: rejecting.version }),
              `${rejecting.name} rejected.`,
            )
          }
        />
      )}
      {open != null && <HelpDrawer id={open} onClose={() => setOpen(null)} onChanged={changed} />}
      {adding && (
        <AddHelpDialog
          onClose={() => setAdding(false)}
          onDone={h => {
            setAdding(false);
            changed();
            setOpen(h.id);
          }}
          onOpenExisting={id => {
            setAdding(false);
            setOpen(id);
          }}
        />
      )}
    </div>
  );
}
