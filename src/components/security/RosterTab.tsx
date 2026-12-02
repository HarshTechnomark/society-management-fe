'use client';
import { useState } from 'react';
import { ConfirmReason } from '@/components/common/ConfirmReason';
import { EmptyState } from '@/components/common/EmptyState';
import { FormDialog, KV } from '@/components/residents/common';
import { Button } from '@/components/ui/Button';
import { Checkbox } from '@/components/ui/Checkbox';
import { Chip } from '@/components/ui/Chip';
import { Input } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { Select } from '@/components/ui/Select';
import { useToast } from '@/components/ui/Toast';
import { useLoad } from '@/hooks/useLoad';
import { todayIST } from '@/lib/indiaDate';
import { securityService } from '@/services/security.service';
import type { GuardShift, ShiftInput } from '@/types/security';
import { LoadState } from '@/components/visitors/common';
import { gateError, shortDateTime, timeText } from '@/components/visitors/format';
import { SHIFT_LABEL, SHIFT_TONE, addDays, istDate, weekStart } from './format';
import { GateSelect, useGuards, usePlaces, type Gate } from './pickers';

const END_REASON: Record<string, string> = {
  HANDOVER: 'Handed over',
  LOGOUT: 'Signed out',
  TIMEOUT: 'Timed out',
  ADMIN: 'Ended by the office',
  TAKEOVER: 'Taken over on another device',
  REVOKED: 'Device revoked',
};

const DAY_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export interface BulkForm {
  guardUserId: string;
  gateNodeId: string;
  start: string;
  end: string;
  days: string[];
}

/**
 * The bulk body (8.13.3): one shift per chosen day; an end time earlier than the start ends the next morning.
 * Times are India time with the `+05:30` offset.
 */
export function bulkShifts(f: BulkForm): ShiftInput[] {
  return [...f.days].sort().map(day => {
    const endDay = f.end <= f.start ? addDays(day, 1) : day;
    return {
      guardUserId: Number(f.guardUserId),
      ...(f.gateNodeId ? { gateNodeId: Number(f.gateNodeId) } : {}),
      plannedStart: `${day}T${f.start}:00+05:30`,
      plannedEnd: `${endDay}T${f.end}:00+05:30`,
    };
  });
}

function AddShiftsDialog({
  week,
  gates,
  onClose,
  onDone,
}: {
  week: string;
  gates: Gate[];
  onClose: () => void;
  onDone: () => void;
}) {
  const { guards } = useGuards();
  const [f, setF] = useState<BulkForm>({
    guardUserId: '',
    gateNodeId: '',
    start: '08:00',
    end: '20:00',
    days: [],
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const days = Array.from({ length: 7 }, (_, i) => addDays(week, i));
  const set = (p: Partial<BulkForm>) => setF(prev => ({ ...prev, ...p }));
  return (
    <FormDialog
      title="Add shifts"
      description="One shift for each day you tick. A shift is 1 to 16 hours long."
      submitLabel="Add shifts"
      onClose={onClose}
      onDone={onDone}
      onSubmit={async () => {
        const e: Record<string, string> = {};
        if (!f.guardUserId) e.guardUserId = 'Choose a guard.';
        if (f.days.length === 0) e.days = 'Tick at least one day.';
        setErrors(e);
        if (Object.keys(e).length) return { error: 'Check the highlighted fields.' };
        try {
          await securityService.createShifts(bulkShifts(f));
          return { message: f.days.length === 1 ? 'Shift added' : `${f.days.length} shifts added` };
        } catch (e) {
          return { error: gateError(e) };
        }
      }}
    >
      <Select
        label="Guard"
        value={f.guardUserId}
        onChange={e => set({ guardUserId: e.target.value })}
        error={errors.guardUserId}
        options={[
          { value: '', label: 'Choose a guard' },
          ...guards.map(g => ({ value: String(g.userId), label: g.name })),
        ]}
      />
      <GateSelect gates={gates} value={f.gateNodeId} onChange={v => set({ gateNodeId: v })} />
      <div className="grid gap-x-3 sm:grid-cols-2">
        <Input label="Starts at" type="time" value={f.start} onChange={e => set({ start: e.target.value })} />
        <Input
          label="Ends at"
          type="time"
          value={f.end}
          onChange={e => set({ end: e.target.value })}
          hint="Earlier than the start: ends next day."
        />
      </div>
      <fieldset aria-describedby={errors.days ? 'add-shifts-days-error' : undefined}>
        <legend className="mb-1.5 text-[13px] font-semibold">Days</legend>
        <div className="flex flex-wrap gap-3">
          {days.map((d, i) => (
            <Checkbox
              key={d}
              label={`${DAY_NAMES[i]} ${d.slice(8)}`}
              checked={f.days.includes(d)}
              onChange={e => set({ days: e.target.checked ? [...f.days, d] : f.days.filter(x => x !== d) })}
            />
          ))}
        </div>
        {errors.days && (
          <p id="add-shifts-days-error" role="alert" className="mt-1 text-[13px] font-semibold text-bad">
            {errors.days}
          </p>
        )}
      </fieldset>
    </FormDialog>
  );
}

/** Roster tab (spec 11.3): week grid per gate, add shifts in bulk, missed and on-duty chips, handover notes. */
export function RosterTab({ canCreate, canEdit }: { canCreate: boolean; canEdit: boolean }) {
  const toast = useToast();
  const { gates } = usePlaces();
  const [week, setWeek] = useState(() => weekStart(todayIST()));
  const [adding, setAdding] = useState(false);
  const [open, setOpen] = useState<GuardShift | null>(null);
  const [action, setAction] = useState<'cancel' | 'end' | null>(null);
  // 8.13.3: `from` and `to` are ISO instants with an offset (India time), at most 31 days apart.
  const query = {
    from: `${week}T00:00:00+05:30`,
    to: `${addDays(week, 6)}T23:59:59+05:30`,
    sortBy: 'plannedStart' as const,
    sortOrder: 'asc' as const,
    limit: 100,
  };
  const load = useLoad(() => securityService.shifts(query), JSON.stringify(query));
  const days = Array.from({ length: 7 }, (_, i) => addDays(week, i));
  const lanes: { key: string; name: string }[] = [
    ...gates.map(g => ({ key: String(g.id), name: g.name })),
    { key: '', name: 'Roving' },
  ];
  const at = (s: GuardShift) => s.plannedStart ?? s.startedAt ?? '';

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Button
            size="sm"
            variant="glass"
            onClick={() => setWeek(w => addDays(w, -7))}
            aria-label="Previous week"
          >
            Previous
          </Button>
          <span className="text-[14px] font-semibold">Week of {week}</span>
          <Button
            size="sm"
            variant="glass"
            onClick={() => setWeek(w => addDays(w, 7))}
            aria-label="Next week"
          >
            Next
          </Button>
        </div>
        {canCreate && <Button onClick={() => setAdding(true)}>Add shifts</Button>}
      </div>
      <LoadState load={load} feature="The shift roster">
        {data => {
          const items = data.items;
          // Lanes with a gate nobody configured (archived gate) still show their shifts.
          const extra = items
            .filter(s => s.gate && !lanes.some(l => l.key === String(s.gate?.id)))
            .map(s => ({ key: String(s.gate?.id), name: s.gate?.name ?? 'Gate' }));
          const all = [...lanes, ...extra.filter((l, i) => extra.findIndex(x => x.key === l.key) === i)];
          return items.length === 0 ? (
            <EmptyState
              title="No shifts this week"
              text="Roster guards per gate so missed shifts are flagged."
              action={canCreate ? <Button onClick={() => setAdding(true)}>Add shifts</Button> : undefined}
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] table-fixed text-[13px]">
                <caption className="sr-only">Shift roster</caption>
                <thead>
                  <tr>
                    <th scope="col" className="w-[110px] px-1 py-2 text-left text-muted">
                      Gate
                    </th>
                    {days.map((d, i) => (
                      <th key={d} scope="col" className="px-1 py-2 text-left text-muted">
                        {DAY_NAMES[i]} {d.slice(8)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {all.map(l => (
                    <tr key={l.key || 'roving'} className="border-t border-[var(--line)]">
                      <th scope="row" className="px-1 py-2 text-left align-top font-semibold">
                        {l.name}
                      </th>
                      {days.map(d => (
                        <td key={d} className="px-1 py-2 align-top">
                          {items
                            .filter(s => String(s.gate?.id ?? '') === l.key && at(s) && istDate(at(s)) === d)
                            .map(s => (
                              <button
                                key={s.id}
                                type="button"
                                onClick={() => setOpen(s)}
                                className="mb-1 block w-full rounded-lg bg-white/60 p-1.5 text-left hover:bg-white/90"
                              >
                                <span className="block font-semibold">{s.guardName}</span>
                                <span className="block text-muted">
                                  {s.plannedStart
                                    ? `${timeText(s.plannedStart)} - ${timeText(s.plannedEnd)}`
                                    : `From ${timeText(s.startedAt)}`}
                                </span>
                                {s.status !== 'SCHEDULED' && (
                                  <Chip tone={SHIFT_TONE[s.status]}>{SHIFT_LABEL[s.status]}</Chip>
                                )}
                                {s.handoverNote && (
                                  <span className="mt-1 block truncate text-[12px] italic text-muted">
                                    Note: {s.handoverNote}
                                  </span>
                                )}
                              </button>
                            ))}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        }}
      </LoadState>
      {adding && (
        <AddShiftsDialog
          week={week}
          gates={gates}
          onClose={() => setAdding(false)}
          onDone={() => {
            setAdding(false);
            load.reload();
          }}
        />
      )}
      {open && (
        <Modal
          open={action == null}
          onClose={() => setOpen(null)}
          title={`Shift of ${open.guardName}`}
          footer={
            <>
              {canEdit && open.status === 'SCHEDULED' && (
                <Button variant="danger-soft" onClick={() => setAction('cancel')}>
                  Cancel shift
                </Button>
              )}
              {canEdit && open.status === 'ON_DUTY' && (
                <Button variant="danger-soft" onClick={() => setAction('end')}>
                  End shift
                </Button>
              )}
              <Button onClick={() => setOpen(null)}>Close</Button>
            </>
          }
        >
          <dl>
            <KV label="Status">
              <Chip tone={SHIFT_TONE[open.status]}>{SHIFT_LABEL[open.status]}</Chip>
            </KV>
            <KV label="Gate">{open.gate?.name ?? 'Roving'}</KV>
            <KV label="Planned">
              {open.plannedStart
                ? `${shortDateTime(open.plannedStart)} - ${timeText(open.plannedEnd)}`
                : 'Not rostered'}
            </KV>
            <KV label="Started">{shortDateTime(open.startedAt)}</KV>
            <KV label="Ended">{shortDateTime(open.endedAt)}</KV>
            {open.endReason && <KV label="End reason">{END_REASON[open.endReason] ?? open.endReason}</KV>}
            {open.cancelReason && <KV label="Cancel reason">{open.cancelReason}</KV>}
            <KV label="Handover note">{open.handoverNote ?? '-'}</KV>
            {open.handoverToName && <KV label="Handed to">{open.handoverToName}</KV>}
            <KV label="Handover acknowledged">
              {open.handoverAcknowledgedAt
                ? [shortDateTime(open.handoverAcknowledgedAt), open.handoverAcknowledgedByName]
                    .filter(Boolean)
                    .join(' · ')
                : '-'}
            </KV>
          </dl>
        </Modal>
      )}
      <ConfirmReason
        open={open != null && action != null}
        title={action === 'end' ? 'End shift' : 'Cancel shift'}
        description={action === 'end' ? 'The guard is signed out of the gate console at once.' : undefined}
        confirmLabel={action === 'end' ? 'End shift' : 'Cancel shift'}
        minLength={3}
        onCancel={() => setAction(null)}
        onConfirm={async reason => {
          if (!open) return;
          try {
            if (action === 'end') await securityService.endShift(open.id, { reason, version: open.version });
            else await securityService.cancelShift(open.id, { reason, version: open.version });
            toast.show(action === 'end' ? 'Shift ended' : 'Shift cancelled');
            setAction(null);
            setOpen(null);
            load.reload();
          } catch (e) {
            toast.show(gateError(e), 'error');
          }
        }}
      />
    </div>
  );
}
