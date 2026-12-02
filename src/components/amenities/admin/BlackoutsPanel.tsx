'use client';
import { useEffect, useState } from 'react';
import { FormDialog, Segments } from '@/components/residents/common';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { Switch } from '@/components/ui/Switch';
import { useToast } from '@/components/ui/Toast';
import { LoadState, Pager, Table, cardTd as td, cardTr as tr } from '@/components/visitors/common';
import { PERMISSIONS } from '@/constants/permissions';
import { useLoad } from '@/hooks/useLoad';
import { usePermission } from '@/hooks/usePermission';
import { addDaysIST, todayIST } from '@/lib/indiaDate';
import { amenitiesAdminService } from '@/services/amenitiesAdmin.service';
import {
  BLACKOUT_KINDS,
  type Blackout,
  type BlackoutInput,
  type BlackoutKind,
  type BookingStatus,
} from '@/types/amenities';
import {
  KIND_LABEL,
  KIND_TONE,
  amenityError,
  fieldErrorsOf,
  isoToLocal,
  localToIso,
  rangeText,
} from './format';

export interface BlackoutForm {
  amenityId: string; // '' = all amenities
  kind: BlackoutKind;
  title: string;
  startAt: string; // datetime-local, India time
  endAt: string;
  cancelExisting: boolean;
}

const DAY_MS = 86_400_000;
const ACTIVE: BookingStatus[] = ['PENDING_APPROVAL', 'HELD', 'CONFIRMED', 'CHECKED_IN'];

/** 8.7 checks before the call (the server repeats them: `422 BLACKOUT_RANGE_INVALID`). */
export function blackoutErrors(f: BlackoutForm, now = Date.now()): Record<string, string> {
  const e: Record<string, string> = {};
  const t = f.title.trim();
  if (t.length < 3 || t.length > 120) e.title = 'Title: 3 to 120 characters.';
  const s = Date.parse(localToIso(f.startAt));
  const en = Date.parse(localToIso(f.endAt));
  if (!f.startAt || Number.isNaN(s)) e.startAt = 'Enter the start.';
  else if (s < now - 5 * 60_000) e.startAt = 'The start cannot be in the past.';
  if (!f.endAt || Number.isNaN(en)) e.endAt = 'Enter the end.';
  else if (!Number.isNaN(s) && en <= s) e.endAt = 'The end must be after the start.';
  else if (!Number.isNaN(s) && en - s > 90 * DAY_MS) e.endAt = 'A blackout is at most 90 days.';
  return e;
}

export function blackoutBody(f: BlackoutForm): BlackoutInput {
  return {
    amenityId: f.amenityId ? Number(f.amenityId) : null,
    kind: f.kind,
    title: f.title.trim(),
    startAt: new Date(localToIso(f.startAt)).toISOString(),
    endAt: new Date(localToIso(f.endAt)).toISOString(),
    cancelExisting: f.cancelExisting,
  };
}

/**
 * "12 bookings overlap": a dry count before saving (spec 11.4) from the calendar reader (8.6), which needs
 * `amenities.bookings.view` and covers at most 62 days; null when it cannot be counted.
 */
function useOverlapCount(f: BlackoutForm, enabled: boolean): { count: number | null; capped: boolean } {
  const [state, setState] = useState<{ count: number | null; capped: boolean }>({
    count: null,
    capped: false,
  });
  const s = Date.parse(localToIso(f.startAt));
  const e = Date.parse(localToIso(f.endAt));
  const valid = enabled && !Number.isNaN(s) && !Number.isNaN(e) && e > s;
  useEffect(() => {
    if (!valid) return;
    let live = true;
    const from = f.startAt.slice(0, 10);
    const lastDay = f.endAt.slice(0, 10);
    const cap = addDaysIST(from, 62);
    const to = lastDay > cap ? cap : lastDay;
    amenitiesAdminService
      .calendar({ from, to, amenityId: f.amenityId ? [Number(f.amenityId)] : undefined, status: ACTIVE })
      .then(
        d => {
          if (!live) return;
          const n = d.bookings.filter(b => Date.parse(b.startAt) < e && Date.parse(b.endAt) > s).length;
          setState({ count: n, capped: lastDay > cap });
        },
        () => live && setState({ count: null, capped: false }),
      );
    return () => {
      live = false;
    };
  }, [valid, f.amenityId, f.startAt, f.endAt, s, e]);
  return valid ? state : { count: null, capped: false };
}

function AddBlackoutDialog({
  fixedAmenityId,
  amenities,
  onClose,
  onDone,
}: {
  fixedAmenityId?: number;
  amenities: { id: number; name: string }[];
  onClose: () => void;
  onDone: () => void;
}) {
  const canCount = usePermission(PERMISSIONS.amenities.bookings.view);
  const [f, setF] = useState<BlackoutForm>({
    amenityId: fixedAmenityId ? String(fixedAmenityId) : '',
    kind: 'MAINTENANCE',
    title: '',
    startAt: `${addDaysIST(todayIST(), 1)}T09:00`,
    endAt: `${addDaysIST(todayIST(), 1)}T18:00`,
    cancelExisting: true,
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const set = (p: Partial<BlackoutForm>) => setF(prev => ({ ...prev, ...p }));
  const overlap = useOverlapCount(f, canCount);
  return (
    <FormDialog
      title="Add blackout"
      description="Residents see the amenity as closed for this time."
      submitLabel="Add blackout"
      onClose={onClose}
      onDone={onDone}
      onSubmit={async () => {
        const e = blackoutErrors(f);
        setErrors(e);
        if (Object.keys(e).length) return { error: 'Check the highlighted fields.' };
        try {
          const r = await amenitiesAdminService.createBlackout(blackoutBody(f));
          const n = r.overlappingBookings;
          return {
            message:
              n === 0
                ? 'Blackout added'
                : f.cancelExisting
                  ? `Blackout added. ${n} overlapping booking${n === 1 ? ' is' : 's are'} being cancelled.`
                  : `Blackout added. ${n} overlapping booking${n === 1 ? '' : 's'} kept.`,
          };
        } catch (err) {
          setErrors(fieldErrorsOf(err));
          return { error: amenityError(err) };
        }
      }}
    >
      {fixedAmenityId ? null : (
        <Select
          label="Amenity"
          value={f.amenityId}
          onChange={e => set({ amenityId: e.target.value })}
          error={errors.amenityId}
          options={[
            { value: '', label: 'All amenities' },
            ...amenities.map(a => ({ value: String(a.id), label: a.name })),
          ]}
        />
      )}
      <Select
        label="Kind"
        value={f.kind}
        onChange={e => set({ kind: e.target.value as BlackoutKind })}
        options={BLACKOUT_KINDS.map(k => ({ value: k, label: KIND_LABEL[k] }))}
      />
      <Input
        label="Title (shown to residents)"
        value={f.title}
        onChange={e => set({ title: e.target.value })}
        error={errors.title}
        placeholder="Pool closed: deep cleaning"
        maxLength={120}
        hint="3 to 120 characters."
        required
      />
      <div className="grid gap-x-3 sm:grid-cols-2">
        <Input
          label="Starts"
          type="datetime-local"
          value={f.startAt}
          onChange={e => set({ startAt: e.target.value })}
          error={errors.startAt}
          required
        />
        <Input
          label="Ends"
          type="datetime-local"
          value={f.endAt}
          onChange={e => set({ endAt: e.target.value })}
          error={errors.endAt}
          required
        />
      </div>
      <div className="mb-2 flex items-start justify-between gap-3">
        <div>
          <p className="text-[14px] font-semibold">Cancel existing bookings</p>
          <p className="text-[12.5px] text-muted">Overlapping bookings are cancelled with a full refund.</p>
        </div>
        <Switch
          label="Cancel existing bookings"
          checked={f.cancelExisting}
          onChange={v => set({ cancelExisting: v })}
        />
      </div>
      {overlap.count !== null && (
        <p role="status" className="text-[13px] font-semibold text-[#6f4200]">
          {overlap.count === 0
            ? 'No bookings overlap'
            : `${overlap.capped ? 'At least ' : ''}${overlap.count} booking${overlap.count === 1 ? '' : 's'} overlap`}
        </p>
      )}
    </FormDialog>
  );
}

function EditBlackoutDialog({
  b,
  onClose,
  onDone,
}: {
  b: Blackout;
  onClose: () => void;
  onDone: () => void;
}) {
  const [title, setTitle] = useState(b.title);
  const [endAt, setEndAt] = useState(isoToLocal(b.endAt));
  const [errors, setErrors] = useState<Record<string, string>>({});
  return (
    <FormDialog
      title="Edit blackout"
      description="The end can only move earlier."
      submitLabel="Save"
      onClose={onClose}
      onDone={onDone}
      onSubmit={async () => {
        const e: Record<string, string> = {};
        const t = title.trim();
        if (t.length < 3 || t.length > 120) e.title = 'Title: 3 to 120 characters.';
        const end = Date.parse(localToIso(endAt));
        if (Number.isNaN(end)) e.endAt = 'Enter the end.';
        else if (end > Date.parse(b.endAt)) e.endAt = 'The end can only move earlier.';
        else if (end <= Date.parse(b.startAt)) e.endAt = 'The end must be after the start.';
        setErrors(e);
        if (Object.keys(e).length) return { error: 'Check the highlighted fields.' };
        const newEnd = new Date(end).toISOString();
        try {
          await amenitiesAdminService.updateBlackout(b.id, {
            ...(t !== b.title ? { title: t } : {}),
            ...(newEnd !== new Date(b.endAt).toISOString() ? { endAt: newEnd } : {}),
            version: b.version,
          });
          return { message: 'Blackout saved' };
        } catch (err) {
          setErrors(fieldErrorsOf(err));
          return { error: amenityError(err) };
        }
      }}
    >
      <Input
        label="Title"
        value={title}
        onChange={e => setTitle(e.target.value)}
        error={errors.title}
        maxLength={120}
        hint="3 to 120 characters."
        required
      />
      <Input
        label="Ends"
        type="datetime-local"
        value={endAt}
        onChange={e => setEndAt(e.target.value)}
        error={errors.endAt}
        required
      />
    </FormDialog>
  );
}

type Scope = 'UPCOMING' | 'PAST';

/**
 * Blackouts list (spec 11.4): upcoming and current ones by default, with Add, Edit (title or an earlier end) and
 * Delete (before the start only). `amenityId` limits it to one amenity (the editor's Blackouts tab).
 */
export function BlackoutsPanel({
  amenityId,
  canEdit,
  amenities = [],
}: {
  amenityId?: number;
  canEdit: boolean;
  amenities?: { id: number; name: string }[];
}) {
  const toast = useToast();
  const [scope, setScope] = useState<Scope>('UPCOMING');
  const [page, setPage] = useState(1);
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<Blackout | null>(null);
  const [deleting, setDeleting] = useState<Blackout | null>(null);
  const [busy, setBusy] = useState(false);
  const today = todayIST();
  const query = {
    amenityId,
    ...(scope === 'UPCOMING'
      ? { from: today, sortOrder: 'asc' as const }
      : { to: today, sortOrder: 'desc' as const }),
    sortBy: 'startAt' as const,
    page,
    limit: 20,
  };
  const load = useLoad(() => amenitiesAdminService.blackouts(query), JSON.stringify(query));
  const [now] = useState(() => Date.now());
  const names = new Map(amenities.map(a => [a.id, a.name]));
  return (
    <div>
      <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
        <Segments
          label="Blackouts shown"
          options={[
            { key: 'UPCOMING' as const, label: 'Upcoming and current' },
            { key: 'PAST' as const, label: 'Past' },
          ]}
          value={scope}
          onChange={k => {
            setScope(k);
            setPage(1);
          }}
        />
        {canEdit && <Button onClick={() => setAdding(true)}>Add blackout</Button>}
      </div>
      <LoadState
        load={load}
        feature="Blackouts"
        isEmpty={d => d.items.length === 0}
        empty={{
          title: scope === 'UPCOMING' ? 'No blackouts planned' : 'No past blackouts',
          text: 'Close an amenity for maintenance or a society event.',
          action:
            canEdit && scope === 'UPCOMING' ? (
              <Button onClick={() => setAdding(true)}>Add blackout</Button>
            ) : undefined,
        }}
      >
        {data => (
          <>
            <Table cards caption="Blackouts" head={['Amenity', 'Kind', 'Title', 'When', 'Cancelled', '']}>
              {data.items.map(b => {
                const started = Date.parse(b.startAt) <= now;
                const ended = Date.parse(b.endAt) <= now;
                return (
                  <tr key={b.id} className={tr}>
                    <td data-label="Amenity" className={`${td} font-semibold`}>
                      {b.amenityId == null
                        ? 'All amenities'
                        : (b.amenityName ?? names.get(b.amenityId) ?? `#${b.amenityId}`)}
                    </td>
                    <td data-label="Kind" className={td}>
                      <Chip tone={KIND_TONE[b.kind]}>{KIND_LABEL[b.kind]}</Chip>
                    </td>
                    <td data-label="Title" className={td}>
                      {b.title}
                    </td>
                    <td data-label="When" className={`${td} whitespace-nowrap`}>
                      {rangeText(b.startAt, b.endAt)}
                      {started && !ended && (
                        <Chip tone="warn" className="ml-2">
                          Now
                        </Chip>
                      )}
                    </td>
                    <td data-label="Cancelled" className={td}>
                      {b.cancelledCount}
                    </td>
                    <td data-label="" className={`${td} whitespace-nowrap text-right`}>
                      {canEdit && !ended && (
                        <Button size="xs" variant="glass" onClick={() => setEditing(b)}>
                          {started ? 'Shorten' : 'Edit'}
                        </Button>
                      )}{' '}
                      {canEdit && !started && (
                        <Button size="xs" variant="danger-soft" onClick={() => setDeleting(b)}>
                          Delete
                        </Button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </Table>
            <Pager page={page} totalPages={data.totalPages} onPage={setPage} label="Pages of blackouts" />
          </>
        )}
      </LoadState>
      {adding && (
        <AddBlackoutDialog
          fixedAmenityId={amenityId}
          amenities={amenities}
          onClose={() => setAdding(false)}
          onDone={() => {
            setAdding(false);
            load.reload();
          }}
        />
      )}
      {editing && (
        <EditBlackoutDialog
          b={editing}
          onClose={() => setEditing(null)}
          onDone={() => {
            setEditing(null);
            load.reload();
          }}
        />
      )}
      <Modal
        open={deleting != null}
        onClose={() => setDeleting(null)}
        title="Delete blackout"
        description="Bookings it already cancelled stay cancelled."
        footer={
          <>
            <Button variant="ghost" onClick={() => setDeleting(null)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              loading={busy}
              onClick={async () => {
                if (!deleting) return;
                setBusy(true);
                try {
                  await amenitiesAdminService.deleteBlackout(deleting.id, deleting.version);
                  toast.show('Blackout deleted');
                  setDeleting(null);
                  load.reload();
                } catch (e) {
                  toast.show(amenityError(e), 'error');
                } finally {
                  setBusy(false);
                }
              }}
            >
              Delete
            </Button>
          </>
        }
      >
        <p className="text-[14px]">{deleting?.title}</p>
      </Modal>
    </div>
  );
}
