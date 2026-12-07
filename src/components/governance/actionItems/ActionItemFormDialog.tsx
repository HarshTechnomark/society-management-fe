'use client';
import { useState } from 'react';
import { FormDialog } from '@/components/residents/common';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { addDaysIST, todayIST } from '@/lib/indiaDate';
import { actionItemsService } from '@/services/governance.meetings';
import type { ActionItem, ActionItemPatch, AgendaItem } from '@/types/governance';
import { fieldErrorsOf, governanceError } from '../format';
import { MemberSearch, type MemberPick } from '../meetings/parts';

export interface ActionForm {
  title: string;
  owner: MemberPick | null;
  dueDate: string;
  parentItemId: number | null;
}

/** BR-22-39 client checks: title 3-250, an owner, due from today to today + 730 days. */
export function actionErrors(f: ActionForm, today = todayIST(), creating = true): Record<string, string> {
  const e: Record<string, string> = {};
  const t = f.title.trim();
  if (t.length < 3 || t.length > 250) e.title = 'Enter a title of 3 to 250 characters.';
  if (!f.owner) e.ownerUserId = 'Choose the owner.';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(f.dueDate)) e.dueDate = 'Choose the due date.';
  else if (creating && f.dueDate < today) e.dueDate = 'The due date cannot be in the past.';
  else if (f.dueDate > addDaysIST(today, 730)) e.dueDate = 'Use a due date within two years.';
  return e;
}

/**
 * Add an action item to a meeting (8.5 POST, Idem) or edit one (PATCH with `version`). The owner is an active
 * member (`422 ACTION_OWNER_INVALID`); `parents` are the meeting's agenda items the item may hang under.
 */
export function ActionItemFormDialog({
  meetingId,
  item,
  parents = [],
  people = [],
  onClose,
  onDone,
}: {
  meetingId: number;
  item?: ActionItem;
  parents?: AgendaItem[];
  /** Quick picks (the meeting's attendees) besides the member search. */
  people?: MemberPick[];
  onClose: () => void;
  onDone: () => void;
}) {
  const [f, setF] = useState<ActionForm>({
    title: item?.title ?? '',
    owner: item?.owner ? { userId: item.owner.id, name: item.owner.name, detail: null } : null,
    dueDate: item?.dueDate ?? '',
    parentItemId: item?.parentItemId ?? null,
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const today = todayIST();
  const set = <K extends keyof ActionForm>(k: K, v: ActionForm[K]) => setF(x => ({ ...x, [k]: v }));
  const known = people.filter(p => p.userId !== f.owner?.userId);

  return (
    <FormDialog
      title={item ? 'Edit action item' : 'Add an action item'}
      submitLabel={item ? 'Save' : 'Add'}
      onClose={onClose}
      onDone={onDone}
      onSubmit={async () => {
        const bad = actionErrors(f, today, !item || f.dueDate !== item.dueDate);
        setErrors(bad);
        if (Object.keys(bad).length) return { error: '' };
        try {
          if (item) {
            const body: ActionItemPatch = { version: item.version };
            if (f.title.trim() !== item.title) body.title = f.title.trim();
            if (f.owner!.userId !== item.owner?.id) body.ownerUserId = f.owner!.userId;
            if (f.dueDate !== item.dueDate) body.dueDate = f.dueDate;
            await actionItemsService.update(item.id, body);
            return { message: 'Action item saved.' };
          }
          await actionItemsService.create(meetingId, {
            title: f.title.trim(),
            ownerUserId: f.owner!.userId,
            dueDate: f.dueDate,
            parentItemId: f.parentItemId ?? undefined,
          });
          return { message: `Action item added for ${f.owner!.name}.` };
        } catch (e) {
          setErrors(fieldErrorsOf(e));
          return { error: governanceError(e) };
        }
      }}
    >
      <Input
        label="What needs doing"
        required
        maxLength={250}
        value={f.title}
        error={errors.title}
        onChange={e => set('title', e.target.value)}
      />
      {f.owner ? (
        <p className="mb-3 flex flex-wrap items-center gap-2 text-[14px]">
          Owner: <span className="font-semibold">{f.owner.name}</span>
          <button
            type="button"
            className="text-[13px] font-semibold text-navy underline"
            onClick={() => set('owner', null)}
          >
            Change
          </button>
        </p>
      ) : (
        <>
          {known.length > 0 && (
            <Select
              label="Owner"
              value=""
              error={errors.ownerUserId}
              onChange={e => {
                const p = known.find(x => String(x.userId) === e.target.value);
                if (p) set('owner', p);
              }}
              options={[
                { value: '', label: 'Choose from the meeting…' },
                ...known.map(p => ({
                  value: String(p.userId),
                  label: p.detail ? `${p.name} (${p.detail})` : p.name,
                })),
              ]}
            />
          )}
          <MemberSearch
            label={known.length ? 'Or find another member' : 'Owner'}
            error={known.length ? null : errors.ownerUserId}
            onPick={m => set('owner', m)}
          />
        </>
      )}
      <Input
        label="Due date"
        type="date"
        required
        min={today}
        max={addDaysIST(today, 730)}
        value={f.dueDate}
        error={errors.dueDate}
        onChange={e => set('dueDate', e.target.value)}
      />
      {!item && parents.length > 0 && (
        <Select
          label="Agenda item"
          value={f.parentItemId ? String(f.parentItemId) : ''}
          onChange={e => set('parentItemId', Number(e.target.value) || null)}
          options={[
            { value: '', label: 'Not tied to an item' },
            ...parents.map(p => ({ value: String(p.id), label: `${p.seq}. ${p.title}` })),
          ]}
        />
      )}
    </FormDialog>
  );
}
