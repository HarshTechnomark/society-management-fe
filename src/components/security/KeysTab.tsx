'use client';
import { useState } from 'react';
import { FlatPicker, FormDialog, Segments } from '@/components/residents/common';
import { Button } from '@/components/ui/Button';
import { Checkbox } from '@/components/ui/Checkbox';
import { Chip } from '@/components/ui/Chip';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { useLoad } from '@/hooks/useLoad';
import { inr } from '@/lib/money';
import { securityService } from '@/services/security.service';
import type { IssuedToType, KeyEntry, KeyInput, KeyStatus } from '@/types/security';
import { LoadState, Pager, Table, td, tr } from '@/components/visitors/common';
import {
  fieldErrorsOf,
  gateError,
  isoToLocal,
  localToIso,
  normaliseMobile,
  shortDateTime,
} from '@/components/visitors/format';
import { HOLDER_LABEL, toPaise } from './format';
import { PlaceSelect, usePlaces } from './pickers';

export interface KeyForm {
  keyLabel: string;
  keyTag: string;
  place: string;
  issuedToType: IssuedToType;
  issuedToName: string;
  issuedToMobile: string;
  unitId: number | null;
  purpose: string;
  dueBackAt: string;
  deposit: string;
}

/** Spec 8.14.3 and BR-17-56 checks; returns the body or the field errors. */
export function keyBody(f: KeyForm, now = Date.now()): { body?: KeyInput; errors: Record<string, string> } {
  const e: Record<string, string> = {};
  const tag = f.keyTag.trim().toUpperCase();
  const mobile = normaliseMobile(f.issuedToMobile);
  if (f.keyLabel.trim().length < 2 || f.keyLabel.trim().length > 60)
    e.keyLabel = 'Key name: 2 to 60 characters.';
  if (!tag) e.keyTag = 'Enter the tag number.';
  else if (!/^[A-Z0-9-]{1,20}$/.test(tag)) e.keyTag = 'Tag: up to 20 letters, digits or hyphens.';
  if (f.issuedToName.trim().length < 2) e.issuedToName = 'Enter who takes the key.';
  if ((f.issuedToType === 'VENDOR' || f.issuedToType === 'OTHER') && !/^[6-9]\d{9}$/.test(mobile))
    e.issuedToMobile = 'Enter a 10-digit mobile number.';
  if (f.issuedToType === 'RESIDENT' && !f.unitId) e.unitId = 'Choose the flat.';
  if (f.purpose.trim().length < 3 || f.purpose.trim().length > 200)
    e.purpose = 'Purpose: 3 to 200 characters.';
  const due = f.dueBackAt ? Date.parse(localToIso(f.dueBackAt)) : NaN;
  if (!Number.isFinite(due) || due < now + 15 * 60000 || due > now + 30 * 86400000)
    e.dueBackAt = 'Due back between 15 minutes and 30 days from now.';
  let depositPaise = 0;
  if (f.deposit.trim()) {
    const p = toPaise(f.deposit);
    if (p == null || (p !== 0 && (p < 100 || p > 100000000))) e.deposit = 'Deposit: 0, or ₹1 and more.';
    else depositPaise = p;
    if (p && !f.unitId) e.deposit = 'A deposit needs a flat.';
  }
  if (Object.keys(e).length) return { errors: e };
  return {
    errors: {},
    body: {
      keyLabel: f.keyLabel.trim(),
      keyTag: tag,
      ...(f.place ? { locationNodeId: Number(f.place) } : {}),
      issuedToType: f.issuedToType,
      issuedToName: f.issuedToName.trim(),
      ...(mobile ? { issuedToMobile: mobile } : {}),
      ...(f.unitId ? { unitId: f.unitId } : {}),
      purpose: f.purpose.trim(),
      dueBackAt: localToIso(f.dueBackAt),
      ...(depositPaise ? { depositPaise } : {}),
    },
  };
}

function IssueKeyDialog({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const { spots } = usePlaces();
  const [f, setF] = useState<KeyForm>(() => ({
    keyLabel: '',
    keyTag: '',
    place: '',
    issuedToType: 'RESIDENT',
    issuedToName: '',
    issuedToMobile: '',
    unitId: null,
    purpose: '',
    dueBackAt: isoToLocal(new Date(Date.now() + 2 * 3600000).toISOString()),
    deposit: '',
  }));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const set = (p: Partial<KeyForm>) => setF(prev => ({ ...prev, ...p }));
  return (
    <FormDialog
      title="Issue key"
      submitLabel="Issue key"
      wide
      onClose={onClose}
      onDone={onDone}
      onSubmit={async () => {
        const r = keyBody(f);
        setErrors(r.errors);
        if (!r.body) return { error: 'Check the highlighted fields.' };
        try {
          await securityService.issueKey(r.body);
          return { message: `Key ${r.body.keyTag} issued` };
        } catch (err) {
          setErrors(fieldErrorsOf(err));
          return { error: gateError(err) };
        }
      }}
    >
      <div className="grid gap-x-3 sm:grid-cols-2">
        <Input
          label="Key"
          placeholder="Terrace door, Tower B"
          value={f.keyLabel}
          onChange={e => set({ keyLabel: e.target.value })}
          error={errors.keyLabel}
          required
        />
        <Input
          label="Tag number"
          value={f.keyTag}
          onChange={e => set({ keyTag: e.target.value })}
          error={errors.keyTag}
          required
        />
        <PlaceSelect
          spots={spots}
          value={f.place}
          onChange={v => set({ place: v })}
          label="Place (optional)"
          emptyLabel="None"
        />
        <Select
          label="Given to"
          value={f.issuedToType}
          onChange={e => set({ issuedToType: e.target.value as IssuedToType })}
          options={(['RESIDENT', 'STAFF', 'VENDOR', 'GUARD', 'OTHER'] as IssuedToType[]).map(t => ({
            value: t,
            label: HOLDER_LABEL[t],
          }))}
        />
        <Input
          label="Name"
          value={f.issuedToName}
          onChange={e => set({ issuedToName: e.target.value })}
          error={errors.issuedToName}
          required
        />
        <Input
          label="Mobile"
          inputMode="tel"
          value={f.issuedToMobile}
          onChange={e => set({ issuedToMobile: e.target.value })}
          error={errors.issuedToMobile}
        />
      </div>
      {(f.issuedToType === 'RESIDENT' || f.deposit.trim() !== '') && (
        <FlatPicker value={f.unitId} onChange={id => set({ unitId: id })} error={errors.unitId} />
      )}
      <div className="grid gap-x-3 sm:grid-cols-3">
        <Input
          label="Purpose"
          value={f.purpose}
          onChange={e => set({ purpose: e.target.value })}
          error={errors.purpose}
          required
        />
        <Input
          label="Due back"
          type="datetime-local"
          value={f.dueBackAt}
          onChange={e => set({ dueBackAt: e.target.value })}
          error={errors.dueBackAt}
        />
        <Input
          label="Deposit in rupees (optional)"
          inputMode="decimal"
          value={f.deposit}
          onChange={e => set({ deposit: e.target.value })}
          error={errors.deposit}
        />
      </div>
    </FormDialog>
  );
}

function KeyActionDialog({
  entry,
  action,
  onClose,
  onDone,
}: {
  entry: KeyEntry;
  action: 'return' | 'lost';
  onClose: () => void;
  onDone: () => void;
}) {
  const [note, setNote] = useState('');
  const [deduction, setDeduction] = useState('');
  return (
    <FormDialog
      title={action === 'return' ? `Key ${entry.keyTag} back` : `Key ${entry.keyTag} lost`}
      submitLabel={action === 'return' ? 'Mark returned' : 'Report lost'}
      variant={action === 'return' ? 'primary' : 'danger'}
      onClose={onClose}
      onDone={onDone}
      onSubmit={async () => {
        const n = note.trim();
        try {
          if (action === 'lost') {
            if (n.length < 5) return { error: 'Write at least 5 characters.' };
            await securityService.reportKeyLost(entry.id, { note: n, version: entry.version });
            return { message: 'Key reported lost' };
          }
          const d = deduction.trim() ? toPaise(deduction) : 0;
          if (d == null || d > entry.depositPaise)
            return { error: 'The deduction is more than the deposit.' };
          await securityService.returnKey(entry.id, {
            ...(n ? { note: n } : {}),
            ...(d ? { deductionPaise: d } : {}),
            version: entry.version,
          });
          return { message: 'Key returned' };
        } catch (e) {
          return { error: gateError(e) };
        }
      }}
    >
      <Input
        label={action === 'lost' ? 'Note' : 'Note (optional)'}
        value={note}
        onChange={e => setNote(e.target.value)}
      />
      {action === 'return' && entry.depositPaise > 0 && (
        <Input
          label="Deduction in rupees (optional)"
          inputMode="decimal"
          value={deduction}
          onChange={e => setDeduction(e.target.value)}
          hint={`The rest of the ${inr(entry.depositPaise)} deposit is refunded.`}
        />
      )}
    </FormDialog>
  );
}

/** Key register tab (spec 11.3): keys out with due time and overdue chip, Issue key, Return, Lost. */
export function KeysTab({ canCreate, canEdit }: { canCreate: boolean; canEdit: boolean }) {
  const [status, setStatus] = useState<KeyStatus>('OUT');
  const [overdueOnly, setOverdueOnly] = useState(false);
  const [page, setPage] = useState(1);
  const [issuing, setIssuing] = useState(false);
  const [acting, setActing] = useState<{ entry: KeyEntry; action: 'return' | 'lost' } | null>(null);
  const query = {
    status,
    overdueOnly: status === 'OUT' && overdueOnly ? true : undefined,
    sortBy: (status === 'OUT' ? 'dueBackAt' : 'issuedAt') as 'dueBackAt' | 'issuedAt',
    sortOrder: (status === 'OUT' ? 'asc' : 'desc') as 'asc' | 'desc',
    page,
    limit: 20,
  };
  const load = useLoad(() => securityService.keys(query), JSON.stringify(query));
  return (
    <div>
      <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
        <Segments
          label="Key status"
          options={[
            { key: 'OUT' as const, label: 'Keys out' },
            { key: 'RETURNED' as const, label: 'Returned' },
            { key: 'LOST' as const, label: 'Lost' },
          ]}
          value={status}
          onChange={k => {
            setStatus(k);
            setPage(1);
          }}
        />
        {canCreate && <Button onClick={() => setIssuing(true)}>Issue key</Button>}
      </div>
      {status === 'OUT' && (
        <Checkbox
          label="Overdue only"
          checked={overdueOnly}
          onChange={e => {
            setOverdueOnly(e.target.checked);
            setPage(1);
          }}
        />
      )}
      <LoadState
        load={load}
        feature="Access cards and the key register"
        isEmpty={d => d.items.length === 0}
        empty={{
          title: status === 'OUT' ? 'No keys out' : 'Nothing here',
          action: canCreate ? <Button onClick={() => setIssuing(true)}>Issue key</Button> : undefined,
        }}
      >
        {data => (
          <>
            <Table caption="Key register" head={['Key', 'Given to', 'Issued', 'Due back', '']}>
              {data.items.map(k => (
                <tr key={k.id} className={tr}>
                  <td className={td}>
                    <span className="block font-semibold">
                      {k.keyTag} · {k.keyLabel}
                    </span>
                    <span className="block text-[12.5px] text-muted">{k.purpose}</span>
                  </td>
                  <td className={td}>
                    {k.issuedToName}
                    <span className="block text-[12.5px] text-muted">
                      {[HOLDER_LABEL[k.issuedToType], k.unitLabel].filter(Boolean).join(' · ')}
                    </span>
                  </td>
                  <td className={td}>{shortDateTime(k.issuedAt)}</td>
                  <td className={td}>
                    {shortDateTime(k.dueBackAt)}
                    {k.overdue && (
                      <Chip tone="bad" className="ml-1.5">
                        Overdue
                      </Chip>
                    )}
                    {k.status !== 'OUT' && (
                      <span className="block text-[12.5px] text-muted">
                        {k.status === 'LOST' ? 'Lost' : `Back ${shortDateTime(k.returnedAt)}`}
                      </span>
                    )}
                  </td>
                  <td className={`${td} whitespace-nowrap text-right`}>
                    {canEdit && k.status === 'OUT' && (
                      <>
                        <Button
                          size="xs"
                          variant="glass"
                          onClick={() => setActing({ entry: k, action: 'return' })}
                        >
                          Return
                        </Button>{' '}
                        <Button
                          size="xs"
                          variant="danger-soft"
                          onClick={() => setActing({ entry: k, action: 'lost' })}
                        >
                          Lost
                        </Button>
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </Table>
            <Pager page={page} totalPages={data.totalPages} onPage={setPage} label="Pages of keys" />
          </>
        )}
      </LoadState>
      {issuing && (
        <IssueKeyDialog
          onClose={() => setIssuing(false)}
          onDone={() => {
            setIssuing(false);
            load.reload();
          }}
        />
      )}
      {acting && (
        <KeyActionDialog
          entry={acting.entry}
          action={acting.action}
          onClose={() => setActing(null)}
          onDone={() => {
            setActing(null);
            load.reload();
          }}
        />
      )}
    </div>
  );
}
