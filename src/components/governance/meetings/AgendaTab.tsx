'use client';
import Link from 'next/link';
import { useState } from 'react';
import { FileField, FormDialog, useUploadsPending } from '@/components/residents/common';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Checkbox } from '@/components/ui/Checkbox';
import { Chip } from '@/components/ui/Chip';
import { Input } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { Select } from '@/components/ui/Select';
import { Textarea } from '@/components/ui/Textarea';
import { shortDate } from '@/lib/money';
import { agendaService } from '@/services/governance.meetings';
import type {
  ActionItem,
  AgendaItem,
  AgendaItemInput,
  AgendaItemPatch,
  MeetingDetail,
  ResolutionKind,
} from '@/types/governance';
import { ActionItemFormDialog } from '../actionItems/ActionItemFormDialog';
import {
  ACTION_STATUS_CHIP,
  AGENDA_OUTCOME_CHIP,
  GOVERNANCE_DOC_ACCEPT,
  GOVERNANCE_DOC_MAX_BYTES,
  RESOLUTION_KIND_LABEL,
  fieldErrorsOf,
  governanceError,
} from '../format';
import { useAgenda, useGovernanceCaps } from '../hooks';
import { GovLoad, MemberSearch, useActions, type MemberPick } from './parts';

export const AGENDA_MAX = 60;
/** Agenda changes are allowed until the meeting starts (BR-22-7). */
export const agendaOpen = (m: Pick<MeetingDetail, 'status'>) =>
  m.status === 'DRAFT' || m.status === 'PUBLISHED';
/** Action items can be added once the meeting is running or over (BR-22-39). */
export const actionsOpen = (m: Pick<MeetingDetail, 'status'>) =>
  ['IN_PROGRESS', 'ADJOURNED', 'CLOSED'].includes(m.status);

export const actionHref = (id: number) => `/admin/governance/action-items?open=${id}`;

/** Ids in the new order after moving `id` one place up (-1) or down (+1). */
export function moved(items: AgendaItem[], id: number, by: -1 | 1): number[] {
  const ids = [...items].sort((a, b) => a.seq - b.seq).map(i => i.id);
  const at = ids.indexOf(id);
  const to = at + by;
  if (at < 0 || to < 0 || to >= ids.length) return ids;
  [ids[at], ids[to]] = [ids[to]!, ids[at]!];
  return ids;
}

interface ItemForm {
  title: string;
  description: string;
  presenter: MemberPick | null;
  requiresResolution: boolean;
  resolutionKind: ResolutionKind;
  draftResolutionText: string;
  durationMinutes: string;
  attachmentFileIds: number[];
}

/** BR-22-23 client checks. */
export function itemErrors(f: ItemForm): Record<string, string> {
  const e: Record<string, string> = {};
  const t = f.title.trim();
  if (t.length < 3 || t.length > 250) e.title = 'Enter a title of 3 to 250 characters.';
  if (f.description.length > 5000) e.description = 'Use at most 5,000 characters.';
  if (f.requiresResolution && !f.draftResolutionText.trim())
    e.draftResolutionText = 'Write the draft resolution.';
  if (f.draftResolutionText.length > 2000) e.draftResolutionText = 'Use at most 2,000 characters.';
  if (f.durationMinutes) {
    const n = Number(f.durationMinutes);
    if (!Number.isInteger(n) || n < 1 || n > 600) e.durationMinutes = 'Enter 1 to 600 minutes.';
  }
  if (f.attachmentFileIds.length > 5) e.attachmentFileIds = 'Attach at most 5 files.';
  return e;
}

function itemBody(f: ItemForm): AgendaItemInput {
  return {
    title: f.title.trim(),
    description: f.description.trim() || undefined,
    presenterUserId: f.presenter?.userId ?? null,
    requiresResolution: f.requiresResolution,
    resolutionKind: f.requiresResolution ? f.resolutionKind : undefined,
    draftResolutionText: f.requiresResolution ? f.draftResolutionText.trim() : undefined,
    durationMinutes: f.durationMinutes ? Number(f.durationMinutes) : undefined,
    attachmentFileIds: f.attachmentFileIds,
  };
}

function ItemDialog({
  meetingId,
  item,
  onClose,
  onDone,
}: {
  meetingId: number;
  item: AgendaItem | null;
  onClose: () => void;
  onDone: () => void;
}) {
  const [f, setF] = useState<ItemForm>({
    title: item?.title ?? '',
    description: item?.description ?? '',
    presenter: item?.presenter
      ? { userId: item.presenter.id, name: item.presenter.name, detail: null }
      : null,
    requiresResolution: item?.requiresResolution ?? false,
    resolutionKind: item?.resolutionKind ?? 'ORDINARY',
    draftResolutionText: item?.draftResolutionText ?? '',
    durationMinutes: item?.durationMinutes ? String(item.durationMinutes) : '',
    attachmentFileIds: item?.attachmentFileIds ?? [],
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [fileKey, setFileKey] = useState(0);
  const uploads = useUploadsPending();
  const set = <K extends keyof ItemForm>(k: K, v: ItemForm[K]) => setF(x => ({ ...x, [k]: v }));
  const nameOf = (id: number) => item?.attachments.find(a => a.id === id)?.name ?? `File ${id}`;

  return (
    <FormDialog
      title={item ? 'Edit agenda item' : 'Add an agenda item'}
      submitLabel={uploads.uploading ? 'Uploading…' : item ? 'Save' : 'Add item'}
      wide
      onClose={onClose}
      onDone={onDone}
      onSubmit={async () => {
        if (uploads.uploading) return { error: 'Wait for the file to finish uploading.' };
        const bad = itemErrors(f);
        setErrors(bad);
        if (Object.keys(bad).length) return { error: '' };
        try {
          if (item) {
            const body: AgendaItemPatch = { ...itemBody(f), version: item.version };
            await agendaService.update(meetingId, item.id, body);
            return { message: 'Agenda item saved.' };
          }
          await agendaService.add(meetingId, itemBody(f));
          return { message: 'Agenda item added.' };
        } catch (e) {
          setErrors(fieldErrorsOf(e));
          return { error: governanceError(e) };
        }
      }}
    >
      <Input
        label="Title"
        required
        maxLength={250}
        value={f.title}
        error={errors.title}
        onChange={e => set('title', e.target.value)}
      />
      <Textarea
        label="Description"
        rows={3}
        maxLength={5000}
        value={f.description}
        error={errors.description}
        onChange={e => set('description', e.target.value)}
      />
      {f.presenter ? (
        <p className="mb-3 flex flex-wrap items-center gap-2 text-[14px]">
          Presenter: <span className="font-semibold">{f.presenter.name}</span>
          <button
            type="button"
            className="text-[13px] font-semibold text-navy underline"
            onClick={() => set('presenter', null)}
          >
            Remove
          </button>
        </p>
      ) : (
        <MemberSearch label="Presenter (optional)" onPick={m => set('presenter', m)} />
      )}
      <Input
        label="Time needed (minutes)"
        type="number"
        min={1}
        max={600}
        value={f.durationMinutes}
        error={errors.durationMinutes}
        onChange={e => set('durationMinutes', e.target.value)}
      />
      <Checkbox
        label="This item needs a resolution"
        checked={f.requiresResolution}
        onChange={e => set('requiresResolution', e.target.checked)}
      />
      {f.requiresResolution && (
        <>
          <Select
            label="Resolution kind"
            value={f.resolutionKind}
            onChange={e => set('resolutionKind', e.target.value as ResolutionKind)}
            options={[
              { value: 'ORDINARY', label: 'Ordinary (more for than against)' },
              { value: 'SPECIAL', label: 'Special (the society’s special majority)' },
            ]}
          />
          <Textarea
            label="Draft resolution"
            required
            rows={3}
            maxLength={2000}
            value={f.draftResolutionText}
            error={errors.draftResolutionText}
            onChange={e => set('draftResolutionText', e.target.value)}
          />
        </>
      )}
      {f.attachmentFileIds.length > 0 && (
        <ul aria-label="Attachments" className="mb-2 text-[13.5px]">
          {f.attachmentFileIds.map(id => (
            <li key={id} className="flex items-center justify-between gap-2 py-1">
              {nameOf(id)}
              <button
                type="button"
                className="text-[13px] font-semibold text-bad"
                onClick={() =>
                  set(
                    'attachmentFileIds',
                    f.attachmentFileIds.filter(x => x !== id),
                  )
                }
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}
      {f.attachmentFileIds.length < 5 && (
        <FileField
          key={fileKey}
          label="Attach a file (PDF, JPEG or PNG, up to 10 MB)"
          purpose="GOVERNANCE_DOCUMENT"
          accept={GOVERNANCE_DOC_ACCEPT}
          maxBytes={GOVERNANCE_DOC_MAX_BYTES}
          onBusyChange={uploads.track}
          onChange={id => {
            if (id) {
              set('attachmentFileIds', [...f.attachmentFileIds, id]);
              setFileKey(k => k + 1);
            }
          }}
        />
      )}
      {errors.attachmentFileIds && <p className="text-[12.5px] text-bad">{errors.attachmentFileIds}</p>}
    </FormDialog>
  );
}

/**
 * Meeting detail › Agenda (spec 11.1, 8.3): the builder (add, edit, delete, move up / down, the standard AGM agenda
 * on an empty AGM agenda) while the meeting is a draft or published, then the outcomes; and the meeting's action
 * items. After the notice every change is a corrigendum (BR-22-7).
 */
export function AgendaTab({
  meeting,
  onChanged,
  people = [],
}: {
  meeting: MeetingDetail;
  onChanged: () => void;
  people?: MemberPick[];
}) {
  const caps = useGovernanceCaps();
  const load = useAgenda(meeting.id);
  const reloadAll = () => {
    load.reload();
    onChanged();
  };
  const act = useActions(reloadAll);
  const [dialog, setDialog] = useState<
    | { kind: 'item'; item: AgendaItem | null }
    | { kind: 'delete'; item: AgendaItem }
    | { kind: 'action' }
    | null
  >(null);
  const open = agendaOpen(meeting);
  const canAdd = open && caps.agenda.create;
  const canEdit = open && caps.agenda.edit;

  return (
    <div>
      {act.banner}
      {open && meeting.status === 'PUBLISHED' && (canAdd || canEdit) && (
        <div className="mb-3">
          <Alert tone="info">
            The notice is out: each change is sent to invitees as a corrigendum and the notice PDF is made
            again.
            {meeting.meetingType === 'AGM' || meeting.meetingType === 'SGM'
              ? ' Adding or rewording an item needs the full notice period still ahead.'
              : ''}
          </Alert>
        </div>
      )}
      <GovLoad load={load} feature="Agenda builder">
        {agenda => {
          const items = agenda.items.filter(i => i.kind === 'AGENDA').sort((a, b) => a.seq - b.seq);
          return (
            <>
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <p className="text-[13px] text-muted">
                  {items.length} of {AGENDA_MAX} items
                  {(agenda.agendaRevision || meeting.agendaRevision) > 0
                    ? ` · revision ${agenda.agendaRevision || meeting.agendaRevision}`
                    : ''}
                </p>
                <div className="flex flex-wrap gap-2">
                  {canEdit &&
                    meeting.meetingType === 'AGM' &&
                    items.length === 0 &&
                    caps.agenda.applyTemplate && (
                      <Button
                        size="sm"
                        variant="glass"
                        loading={act.busy === 'template'}
                        onClick={() =>
                          act.run(
                            'template',
                            () => agendaService.applyTemplate(meeting.id),
                            'Standard AGM agenda added. Check it against your bye-laws.',
                          )
                        }
                      >
                        Use the standard AGM agenda
                      </Button>
                    )}
                  {canAdd && (
                    <Button
                      size="sm"
                      disabled={items.length >= AGENDA_MAX}
                      onClick={() => setDialog({ kind: 'item', item: null })}
                    >
                      Add item
                    </Button>
                  )}
                </div>
              </div>
              {items.length === 0 ? (
                <p className="mb-4 text-[14px] text-muted">
                  No agenda items yet. The notice cannot be issued without at least one.
                </p>
              ) : (
                <ol aria-label="Agenda" className="mb-5 flex flex-col gap-2">
                  {items.map((i, at) => {
                    const [ol, ot] = AGENDA_OUTCOME_CHIP[i.outcome];
                    return (
                      <li key={i.id} className="rounded-[14px] bg-white/60 p-3">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="font-semibold">
                              {i.seq}. {i.title}
                            </p>
                            <p className="text-[12.5px] text-muted">
                              {[
                                i.presenter ? `Presenter ${i.presenter.name}` : null,
                                i.durationMinutes ? `${i.durationMinutes} min` : null,
                                i.attachmentFileIds.length
                                  ? `${i.attachmentFileIds.length} attachment${i.attachmentFileIds.length > 1 ? 's' : ''}`
                                  : null,
                              ]
                                .filter(Boolean)
                                .join(' · ')}
                            </p>
                          </div>
                          <span className="flex flex-wrap gap-1">
                            {i.requiresResolution && (
                              <Chip tone="info">
                                {RESOLUTION_KIND_LABEL[i.resolutionKind ?? 'ORDINARY']} resolution
                              </Chip>
                            )}
                            {i.addedAfterPublish && <Chip tone="warn">Changed after notice</Chip>}
                            {!open && <Chip tone={ot}>{ol}</Chip>}
                          </span>
                        </div>
                        {i.description && (
                          <p className="mt-1 whitespace-pre-line text-[13.5px]">{i.description}</p>
                        )}
                        {i.draftResolutionText && (
                          <p className="mt-1 text-[13.5px] italic">Draft: {i.draftResolutionText}</p>
                        )}
                        {i.notes && <p className="mt-1 text-[13.5px]">Notes: {i.notes}</p>}
                        {canEdit && (
                          <div className="mt-2 flex flex-wrap gap-1.5">
                            <Button
                              size="xs"
                              variant="glass"
                              disabled={at === 0 || !!act.busy}
                              aria-label={`Move ${i.title} up`}
                              onClick={() =>
                                act.run('reorder', () =>
                                  agendaService.reorder(meeting.id, moved(items, i.id, -1)),
                                )
                              }
                            >
                              Up
                            </Button>
                            <Button
                              size="xs"
                              variant="glass"
                              disabled={at === items.length - 1 || !!act.busy}
                              aria-label={`Move ${i.title} down`}
                              onClick={() =>
                                act.run('reorder', () =>
                                  agendaService.reorder(meeting.id, moved(items, i.id, 1)),
                                )
                              }
                            >
                              Down
                            </Button>
                            <Button
                              size="xs"
                              variant="glass"
                              onClick={() => setDialog({ kind: 'item', item: i })}
                            >
                              Edit
                            </Button>
                            <Button
                              size="xs"
                              variant="danger-soft"
                              onClick={() => setDialog({ kind: 'delete', item: i })}
                            >
                              Delete
                            </Button>
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ol>
              )}
              <ActionItemsList
                items={agenda.actionItems}
                canAdd={actionsOpen(meeting) && caps.actionItems.create}
                onAdd={() => setDialog({ kind: 'action' })}
              />
              {dialog?.kind === 'item' && (
                <ItemDialog
                  meetingId={meeting.id}
                  item={dialog.item}
                  onClose={() => setDialog(null)}
                  onDone={() => (setDialog(null), reloadAll())}
                />
              )}
              {dialog?.kind === 'action' && (
                <ActionItemFormDialog
                  meetingId={meeting.id}
                  parents={items}
                  people={people}
                  onClose={() => setDialog(null)}
                  onDone={() => (setDialog(null), reloadAll())}
                />
              )}
              <Modal
                open={dialog?.kind === 'delete'}
                onClose={() => setDialog(null)}
                title="Delete this agenda item?"
                description={
                  meeting.status === 'PUBLISHED'
                    ? 'Invitees are sent a corrigendum and the notice PDF is made again.'
                    : 'The item is removed from the draft agenda.'
                }
                footer={
                  <>
                    <Button variant="ghost" onClick={() => setDialog(null)}>
                      Keep it
                    </Button>
                    <Button
                      variant="danger"
                      loading={act.busy === 'delete'}
                      onClick={async () => {
                        if (dialog?.kind !== 'delete') return;
                        const it = dialog.item;
                        setDialog(null);
                        await act.run(
                          'delete',
                          () => agendaService.remove(meeting.id, it.id, { version: it.version }),
                          'Agenda item deleted.',
                        );
                      }}
                    >
                      Delete
                    </Button>
                  </>
                }
              >
                <p className="text-[14px]">{dialog?.kind === 'delete' ? dialog.item.title : ''}</p>
              </Modal>
            </>
          );
        }}
      </GovLoad>
    </div>
  );
}

/** The meeting's action items (kind `ACTION`), each linking to the tracker. */
export function ActionItemsList({
  items,
  canAdd,
  onAdd,
}: {
  items: ActionItem[];
  canAdd: boolean;
  onAdd: () => void;
}) {
  return (
    <section aria-label="Action items of this meeting">
      <div className="mb-2 flex items-center justify-between gap-2">
        <h3 className="text-[14px] font-bold uppercase tracking-wide text-muted">Action items</h3>
        {canAdd && (
          <Button size="sm" variant="glass" onClick={onAdd}>
            Add action item
          </Button>
        )}
      </div>
      {items.length === 0 ? (
        <p className="text-[13.5px] text-muted">No action items.</p>
      ) : (
        <ul className="divide-y divide-[var(--line)]">
          {items.map(a => {
            const [l, t] = ACTION_STATUS_CHIP[a.status];
            return (
              <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-[14px]">
                <Link href={actionHref(a.id)} className="font-semibold text-navy">
                  {a.title}
                </Link>
                <span className="flex flex-wrap items-center gap-1.5 text-[13px] text-muted">
                  {a.owner?.name ?? '-'} · due {shortDate(a.dueDate)}
                  <Chip tone={t}>{l}</Chip>
                  {a.isOverdue && <Chip tone="bad">Overdue</Chip>}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
