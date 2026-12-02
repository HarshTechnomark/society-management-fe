'use client';
import { useState } from 'react';
import { ConfirmReason } from '@/components/common/ConfirmReason';
import { FormDialog, Segments } from '@/components/residents/common';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { useToast } from '@/components/ui/Toast';
import { useLoad } from '@/hooks/useLoad';
import { visitorsService } from '@/services/visitors.service';
import type { BlacklistAction, BlacklistEntry, BlacklistInput } from '@/types/visitors';
import { LoadState, Pager, Table, cardTd as td, cardTr as tr } from './common';
import {
  fieldErrorsOf,
  gateError,
  last4,
  localToIso,
  normaliseMobile,
  normaliseVehicle,
  shortDateTime,
} from './format';

export interface BlacklistForm {
  personName: string;
  mobile: string;
  vehicleNumber: string;
  action: BlacklistAction;
  reason: string;
  expiresAt: string;
}

/** BR-17-52 and 8.11.5 checks before the call. */
export function blacklistErrors(f: BlacklistForm, editing: boolean): Record<string, string> {
  const e: Record<string, string> = {};
  if (!editing) {
    const name = f.personName.trim();
    const mobile = normaliseMobile(f.mobile);
    const vehicle = normaliseVehicle(f.vehicleNumber);
    if (!name && !mobile && !vehicle) e.personName = 'Enter a name, a mobile or a vehicle number.';
    if (name && (name.length < 2 || name.length > 120)) e.personName = 'Name: 2 to 120 characters.';
    if (mobile && !/^[6-9]\d{9}$/.test(mobile)) e.mobile = 'Enter a 10-digit Indian mobile number.';
    if (vehicle && !/^[A-Z0-9]{4,12}$/.test(vehicle))
      e.vehicleNumber = 'Enter a vehicle number like MH12AB1234.';
    if (!mobile && !vehicle && f.action === 'BLOCK')
      e.action = 'A name-only entry can only be Watch. Add a mobile or vehicle number to block.';
  }
  const reason = f.reason.trim();
  if (reason.length < 5 || reason.length > 300) e.reason = 'Reason: 5 to 300 characters.';
  return e;
}

export function blacklistBody(f: BlacklistForm): BlacklistInput {
  const mobile = normaliseMobile(f.mobile);
  const vehicle = normaliseVehicle(f.vehicleNumber);
  return {
    ...(f.personName.trim() ? { personName: f.personName.trim() } : {}),
    ...(mobile ? { mobile } : {}),
    ...(vehicle ? { vehicleNumber: vehicle } : {}),
    action: f.action,
    reason: f.reason.trim(),
    ...(f.expiresAt ? { expiresAt: localToIso(`${f.expiresAt}T23:59`) } : {}),
  };
}

function BlacklistDialog({
  entry,
  onClose,
  onDone,
}: {
  entry: BlacklistEntry | null;
  onClose: () => void;
  onDone: () => void;
}) {
  const [f, setF] = useState<BlacklistForm>({
    personName: entry?.personName ?? '',
    mobile: '',
    vehicleNumber: entry?.vehicleNumber ?? '',
    action: entry?.action ?? 'BLOCK',
    reason: entry?.reason ?? '',
    expiresAt: entry?.expiresAt ? entry.expiresAt.slice(0, 10) : '',
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const set = (p: Partial<BlacklistForm>) => setF(prev => ({ ...prev, ...p }));
  return (
    <FormDialog
      title={entry ? 'Edit blacklist entry' : 'Add to blacklist'}
      description="Block stops entry at the gate. Watch lets the visitor in and alerts the committee."
      submitLabel={entry ? 'Save' : 'Add'}
      onClose={onClose}
      onDone={onDone}
      onSubmit={async () => {
        if (
          entry &&
          f.action === entry.action &&
          f.reason.trim() === (entry.reason ?? '').trim() &&
          f.expiresAt === (entry.expiresAt ? entry.expiresAt.slice(0, 10) : '')
        )
          return { error: 'Nothing changed.' };
        const e = blacklistErrors(f, !!entry);
        setErrors(e);
        if (Object.keys(e).length) return { error: 'Check the highlighted fields.' };
        try {
          if (entry)
            await visitorsService.updateBlacklist(entry.id, {
              action: f.action,
              reason: f.reason.trim(),
              expiresAt: f.expiresAt ? localToIso(`${f.expiresAt}T23:59`) : null,
              version: entry.version,
            });
          else await visitorsService.addBlacklist(blacklistBody(f));
          return { message: entry ? 'Entry saved' : 'Added to the blacklist' };
        } catch (err) {
          setErrors(fieldErrorsOf(err));
          return { error: gateError(err) };
        }
      }}
    >
      {!entry && (
        <>
          <Input
            label="Name (optional)"
            value={f.personName}
            onChange={e => set({ personName: e.target.value })}
            error={errors.personName}
          />
          <Input
            label="Mobile (optional)"
            inputMode="tel"
            value={f.mobile}
            onChange={e => set({ mobile: e.target.value })}
            error={errors.mobile}
            hint="Only the last 4 digits are kept for display."
          />
          <Input
            label="Vehicle number (optional)"
            value={f.vehicleNumber}
            onChange={e => set({ vehicleNumber: e.target.value })}
            error={errors.vehicleNumber}
          />
        </>
      )}
      <Select
        label="Action"
        value={f.action}
        onChange={e => set({ action: e.target.value as BlacklistAction })}
        error={errors.action}
        options={[
          { value: 'BLOCK', label: 'Block entry' },
          { value: 'WATCH', label: 'Watch (allow and alert)' },
        ]}
      />
      <Input
        label="Reason"
        value={f.reason}
        onChange={e => set({ reason: e.target.value })}
        error={errors.reason}
        required
      />
      <Input
        label="Expires on (optional)"
        type="date"
        value={f.expiresAt}
        onChange={e => set({ expiresAt: e.target.value })}
      />
    </FormDialog>
  );
}

/** Blacklist tab (spec 11.1): table, Add, Edit, Remove with a reason. */
export function BlacklistTab({ canEdit }: { canEdit: boolean }) {
  const toast = useToast();
  const [status, setStatus] = useState<'ACTIVE' | 'REMOVED'>('ACTIVE');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<BlacklistEntry | 'new' | null>(null);
  const [removing, setRemoving] = useState<BlacklistEntry | null>(null);
  const query = { status, q: q.trim() || undefined, page, limit: 20 };
  const load = useLoad(() => visitorsService.blacklist(query), JSON.stringify(query));
  return (
    <div>
      <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
        <Segments
          label="Blacklist status"
          options={[
            { key: 'ACTIVE' as const, label: 'Active' },
            { key: 'REMOVED' as const, label: 'Removed' },
          ]}
          value={status}
          onChange={k => {
            setStatus(k);
            setPage(1);
          }}
        />
        {canEdit && <Button onClick={() => setEditing('new')}>Add</Button>}
      </div>
      <Input
        label="Search"
        type="search"
        placeholder="Name, vehicle or last 4 digits"
        value={q}
        onChange={e => {
          setQ(e.target.value);
          setPage(1);
        }}
      />
      <LoadState
        load={load}
        feature="The blacklist"
        isEmpty={d => d.items.length === 0}
        empty={{
          title: 'Nobody on the blacklist',
          action: canEdit ? <Button onClick={() => setEditing('new')}>Add</Button> : undefined,
        }}
      >
        {data => (
          <>
            <Table
              cards
              caption="Blacklist"
              head={['Name', 'Mobile', 'Vehicle', 'Action', 'Reason', 'Expires', 'Hits', '']}
            >
              {data.items.map(b => (
                <tr key={b.id} className={tr}>
                  <td data-label="Name" className={`${td} font-semibold`}>
                    {b.personName ?? '-'}
                  </td>
                  <td data-label="Mobile" className={td}>
                    {b.mobileLast4 ? last4(b.mobileLast4) : '-'}
                  </td>
                  <td data-label="Vehicle" className={td}>
                    {b.vehicleNumber ?? '-'}
                  </td>
                  <td data-label="Action" className={td}>
                    <Chip tone={b.action === 'BLOCK' ? 'bad' : 'warn'}>
                      {b.action === 'BLOCK' ? 'Block' : 'Watch'}
                    </Chip>
                  </td>
                  <td data-label="Reason" className={`${td} text-[13px]`}>
                    {b.reason}
                  </td>
                  <td data-label="Expires" className={td}>
                    {b.expiresAt ? shortDateTime(b.expiresAt) : 'Never'}
                  </td>
                  <td data-label="Hits" className={td}>
                    {b.hitCount}
                  </td>
                  <td data-label="" className={`${td} whitespace-nowrap text-right`}>
                    {canEdit && b.status === 'ACTIVE' && (
                      <>
                        <Button size="xs" variant="glass" onClick={() => setEditing(b)}>
                          Edit
                        </Button>{' '}
                        <Button size="xs" variant="danger-soft" onClick={() => setRemoving(b)}>
                          Remove
                        </Button>
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </Table>
            <Pager page={page} totalPages={data.totalPages} onPage={setPage} label="Pages of the blacklist" />
          </>
        )}
      </LoadState>
      {editing && (
        <BlacklistDialog
          entry={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onDone={() => {
            setEditing(null);
            load.reload();
          }}
        />
      )}
      <ConfirmReason
        open={removing != null}
        title="Remove from blacklist"
        description="The guards stop seeing this entry."
        confirmLabel="Remove"
        onCancel={() => setRemoving(null)}
        onConfirm={async reason => {
          if (!removing) return;
          try {
            await visitorsService.removeBlacklist(removing.id, { reason, version: removing.version });
            toast.show('Removed from the blacklist');
            setRemoving(null);
            load.reload();
          } catch (e) {
            toast.show(gateError(e), 'error');
          }
        }}
      />
    </div>
  );
}
