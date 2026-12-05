'use client';
import { useMemo, useState } from 'react';
import { ConfirmReason } from '@/components/common/ConfirmReason';
import { Loading } from '@/components/residents/common';
import { Button } from '@/components/ui/Button';
import { Checkbox } from '@/components/ui/Checkbox';
import { cx } from '@/components/ui/cx';
import { Select } from '@/components/ui/Select';
import { useToast } from '@/components/ui/Toast';
import { rosterService } from '@/services/staff.roster';
import { SHIFT_STATUSES, STAFF_CATEGORIES, type Shift, type StaffCategory } from '@/types/staff';
import { CATEGORY_LABEL, SHIFT_ATTENDANCE_CHIP, SHIFT_STATUS_CHIP, staffError } from '../format';
import { useRoster, useShiftTemplates, useStaffCaps } from '../hooks';
import { usePeople } from './PersonPicker';
import { CopyWeekDialog, GenerateDialog, PublishDialog } from './RosterDialogs';
import { ShiftDetails, ShiftDialog, localClashes, shiftEditable } from './ShiftDialog';
import { addDaysIST, dateLabel, dayLabel, todayIST, weekDays, weekStartOf } from './time';

type Action =
  | { kind: 'add'; staffId?: number; dutyDate?: string }
  | { kind: 'edit' | 'view' | 'cancel'; shift: Shift }
  | { kind: 'generate' | 'publish' | 'copy' };

/** Chip colours of 11.1: attendance (present, late, absent, leave, upcoming); DRAFT chips dashed. */
const TONE_CLASS = {
  ok: 'bg-[#dcefe5] text-[#14583a] border-[#9cceb2]',
  warn: 'bg-[#f6e6c9] text-[#6f4200] border-[#e3c48c]',
  bad: 'bg-[#f6dcda] text-[#8a1d17] border-[#e5aaa5]',
  info: 'bg-[#d8ebf3] text-[#0a4a63] border-[#a6cfe0]',
  neutral: 'bg-white/70 text-ink border-[rgba(20,35,44,0.25)]',
  gold: 'bg-[rgba(201,169,97,0.3)] text-gold-ink border-[rgba(201,169,97,0.7)]',
} as const;

/** The chip label and tone: attendance for published / leave shifts, status for drafts and cancelled ones. */
function chipOf(s: Shift) {
  if (s.status === 'DRAFT' || s.status === 'CANCELLED' || !s.attendance) return SHIFT_STATUS_CHIP[s.status];
  return SHIFT_ATTENDANCE_CHIP[s.attendance];
}

/** Every shift that overlaps another of the same person on screen. */
function clashSet(shifts: Shift[]) {
  const ids = new Set<number>();
  for (const s of shifts)
    if (
      s.status !== 'CANCELLED' &&
      localClashes(shifts, s.staffId, s.dutyDate, s.startTime, s.endTime, s.id).length
    )
      ids.add(s.id);
  return ids;
}

/**
 * Admin › Staff › Roster (spec 11.1, 8.16): a week grid of staff rows × 7 days with shift chips coloured by
 * attendance, filters by category and post; Generate week, Publish week, Copy to next week, add / edit shift with
 * the `staff.shiftTemplates` templates, Cancel shift (reason). Read-only after a downgrade or without edit.
 */
export function RosterTab() {
  const caps = useStaffCaps();
  const canEdit = caps.roster.edit;
  const toast = useToast();
  const today = todayIST();
  const [weekStart, setWeekStart] = useState(() => weekStartOf(today));
  const [category, setCategory] = useState<StaffCategory | ''>('');
  const [post, setPost] = useState('');
  const [showCancelled, setShowCancelled] = useState(false);
  const [action, setAction] = useState<Action | null>(null);
  const [conflicts, setConflicts] = useState<number[]>([]);
  const days = weekDays(weekStart);
  const toDate = days[6]!;
  const load = useRoster({
    fromDate: weekStart,
    toDate,
    category: category || undefined,
    status: showCancelled ? [...SHIFT_STATUSES] : undefined,
  });
  const templates = useShiftTemplates();

  const all = useMemo(() => load.data ?? [], [load.data]);
  const posts = useMemo(
    () => [...new Set(all.map(s => s.postLabel).filter((p): p is string => !!p))].sort(),
    [all],
  );
  const shifts = post ? all.filter(s => s.postLabel === post) : all;
  const clashes = useMemo(() => {
    const set = clashSet(all);
    conflicts.forEach(id => set.add(id));
    return set;
  }, [all, conflicts]);
  // Editors also see active staff without a shift this week (so a shift can be added in their row); the register
  // needs `staff.society_staff.view`, else the rows come from the shifts only.
  const register = usePeople('STAFF', ['ACTIVE'], !(canEdit && caps.staff.read));
  const people = useMemo(() => {
    const m = new Map<number, string>();
    for (const s of shifts) m.set(s.staffId, s.staffName);
    if (!post)
      for (const r of register.data ?? []) if (!category || r.category === category) m.set(r.id, r.name);
    return [...m].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name));
  }, [shifts, register.data, post, category]);
  const drafts = all.filter(s => s.status === 'DRAFT').length;

  const close = () => setAction(null);
  const done = () => {
    setAction(null);
    load.reload();
  };
  const move = (weeks: number) => {
    setConflicts([]);
    setWeekStart(w => addDaysIST(w, weeks * 7));
  };
  const open = (s: Shift) => setAction({ kind: canEdit && shiftEditable(s) ? 'edit' : 'view', shift: s });

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5" role="group" aria-label="Week">
          <Button size="sm" variant="glass" onClick={() => move(-1)} aria-label="Previous week">
            ‹
          </Button>
          <span className="min-w-[180px] text-center text-[14px] font-semibold" aria-live="polite">
            {dateLabel(weekStart)} – {dateLabel(toDate)}
          </span>
          <Button size="sm" variant="glass" onClick={() => move(1)} aria-label="Next week">
            ›
          </Button>
          {weekStart !== weekStartOf(today) && (
            <Button size="sm" variant="ghost" onClick={() => setWeekStart(weekStartOf(today))}>
              This week
            </Button>
          )}
        </div>
        {canEdit && (
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="glass" onClick={() => setAction({ kind: 'add' })}>
              Add shift
            </Button>
            <Button size="sm" variant="glass" onClick={() => setAction({ kind: 'generate' })}>
              Generate week
            </Button>
            <Button
              size="sm"
              variant="glass"
              disabled={!all.length}
              onClick={() => setAction({ kind: 'copy' })}
            >
              Copy to next week
            </Button>
            <Button
              size="sm"
              disabled={!drafts}
              title={drafts ? undefined : 'No draft shifts this week'}
              onClick={() => setAction({ kind: 'publish' })}
            >
              Publish week{drafts ? ` (${drafts})` : ''}
            </Button>
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <Select
          label="Category"
          className="min-w-[180px]"
          value={category}
          onChange={e => setCategory(e.target.value as StaffCategory | '')}
          options={[
            { value: '', label: 'All categories' },
            ...STAFF_CATEGORIES.map(c => ({ value: c, label: CATEGORY_LABEL[c] })),
          ]}
        />
        <Select
          label="Post"
          className="min-w-[160px]"
          value={post}
          onChange={e => setPost(e.target.value)}
          options={[{ value: '', label: 'All posts' }, ...posts.map(p => ({ value: p, label: p }))]}
        />
        <Checkbox
          label="Show cancelled"
          checked={showCancelled}
          onChange={e => setShowCancelled(e.target.checked)}
        />
      </div>

      {clashes.size > 0 && (
        <p
          role="status"
          className="rounded-[14px] bg-[#f6dcda] px-3.5 py-2 text-[13.5px] font-medium text-[#8a1d17]"
        >
          {clashes.size === 1 ? '1 shift overlaps' : `${clashes.size} shifts overlap`} another shift of the
          same person. They are outlined in red.
        </p>
      )}

      <Loading load={load} rows={4}>
        {() =>
          people.length === 0 ? (
            <div className="rounded-[18px] bg-white/50 p-6 text-center">
              <p className="text-[15px] font-semibold">No shifts this week</p>
              <p className="mt-1 text-[13.5px] text-muted">
                {canEdit
                  ? 'Generate the week from default shifts or add a shift.'
                  : 'Nothing is planned yet.'}
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[860px] border-separate border-spacing-0 text-[13px]">
                <caption className="sr-only">
                  Roster for {dateLabel(weekStart)} to {dateLabel(toDate)}
                </caption>
                <thead>
                  <tr>
                    <th
                      scope="col"
                      className="sticky left-0 bg-[#fbf7f0] px-2 py-2 text-left font-semibold text-muted"
                    >
                      Staff
                    </th>
                    {days.map(d => (
                      <th
                        key={d}
                        scope="col"
                        className={cx(
                          'px-1.5 py-2 text-left font-semibold',
                          d === today ? 'text-navy' : 'text-muted',
                        )}
                      >
                        {dayLabel(d)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {people.map(p => (
                    <tr key={p.id}>
                      <th
                        scope="row"
                        className="sticky left-0 border-t border-[var(--line)] bg-[#fbf7f0] px-2 py-2 text-left font-semibold"
                      >
                        {p.name}
                      </th>
                      {days.map(d => {
                        const cell = shifts.filter(s => s.staffId === p.id && s.dutyDate === d);
                        return (
                          <td key={d} className="border-t border-[var(--line)] px-1 py-1.5 align-top">
                            <div className="flex flex-col gap-1">
                              {cell.map(s => {
                                const [label, tone] = chipOf(s);
                                const clash = clashes.has(s.id);
                                return (
                                  <button
                                    key={s.id}
                                    type="button"
                                    data-testid={`shift-${s.id}`}
                                    data-clash={clash || undefined}
                                    aria-label={`${s.shiftName} ${s.startTime}-${s.endTime}, ${label}${clash ? ', overlaps another shift' : ''}`}
                                    onClick={() => open(s)}
                                    className={cx(
                                      'rounded-[10px] border px-2 py-1 text-left leading-tight',
                                      TONE_CLASS[tone],
                                      s.status === 'DRAFT' && 'border-dashed bg-transparent',
                                      s.status === 'CANCELLED' && 'line-through opacity-60',
                                      clash && 'ring-2 ring-bad',
                                    )}
                                  >
                                    <span className="block font-semibold">{s.shiftName}</span>
                                    <span className="block">
                                      {s.startTime}-{s.endTime}
                                    </span>
                                    <span className="block text-[11.5px] opacity-80">
                                      {label}
                                      {s.postLabel ? ` · ${s.postLabel}` : ''}
                                    </span>
                                  </button>
                                );
                              })}
                              {canEdit && d >= addDaysIST(today, -7) && (
                                <button
                                  type="button"
                                  aria-label={`Add shift for ${p.name} on ${dayLabel(d)}`}
                                  onClick={() => setAction({ kind: 'add', staffId: p.id, dutyDate: d })}
                                  className="rounded-[10px] px-2 py-0.5 text-left text-[12px] text-muted hover:bg-black/5"
                                >
                                  +
                                </button>
                              )}
                            </div>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="mt-2 text-[12.5px] text-muted">
                Dashed chips are drafts that staff cannot see yet. A shift that ends at or before its start
                time ends the next day.
              </p>
            </div>
          )
        }
      </Loading>

      {(action?.kind === 'add' || action?.kind === 'edit') && (
        <ShiftDialog
          {...('shift' in action
            ? { shift: action.shift }
            : { staffId: action.staffId ?? null, dutyDate: action.dutyDate })}
          templates={templates.data ?? []}
          shifts={all}
          people={people}
          onClose={close}
          onDone={done}
          onConflicts={setConflicts}
          onCancelShift={s => setAction({ kind: 'cancel', shift: s })}
        />
      )}
      {action?.kind === 'view' && <ShiftDetails shift={action.shift} onClose={close} />}
      {action?.kind === 'cancel' && (
        <ConfirmReason
          open
          title={`Cancel ${action.shift.shiftName} on ${dateLabel(action.shift.dutyDate)}?`}
          description={
            action.shift.status === 'PUBLISHED'
              ? `${action.shift.staffName} is told that the shift is cancelled.`
              : 'The draft shift is cancelled.'
          }
          confirmLabel="Cancel shift"
          maxLength={200}
          onCancel={close}
          onConfirm={async reason => {
            try {
              await rosterService.cancel(action.shift.id, { reason, version: action.shift.version });
              toast.show('Shift cancelled.');
              done();
            } catch (e) {
              toast.show(staffError(e), 'error');
            }
          }}
        />
      )}
      {action?.kind === 'generate' && <GenerateDialog weekStart={weekStart} onClose={close} onDone={done} />}
      {action?.kind === 'publish' && (
        <PublishDialog weekStart={weekStart} drafts={drafts} onClose={close} onDone={done} />
      )}
      {action?.kind === 'copy' && (
        <CopyWeekDialog
          weekStart={weekStart}
          shifts={all}
          onClose={close}
          onConflicts={setConflicts}
          onDone={next => {
            setAction(null);
            setConflicts([]);
            setWeekStart(next);
          }}
        />
      )}
    </div>
  );
}
