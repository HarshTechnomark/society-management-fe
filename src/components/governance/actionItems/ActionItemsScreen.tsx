'use client';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { ConfirmReason } from '@/components/common/ConfirmReason';
import { Page, PageHead } from '@/components/common/PageHead';
import { FormDialog, KV, Segments } from '@/components/residents/common';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Checkbox } from '@/components/ui/Checkbox';
import { Chip } from '@/components/ui/Chip';
import { Drawer } from '@/components/ui/Drawer';
import { Textarea } from '@/components/ui/Textarea';
import { Pager, Table, cardTd as td, cardTr as tr } from '@/components/visitors/common';
import { useMe } from '@/lib/auth';
import { shortDate } from '@/lib/money';
import { actionItemsService } from '@/services/governance.meetings';
import type { ActionItem, ActionItemListQuery } from '@/types/governance';
import { ACTION_STATUS_CHIP, governanceError, routeId } from '../format';
import { useActionItemList, useGovernanceCaps } from '../hooks';
import { GovLoad, dateTime, meetingHref, useActions } from '../meetings/parts';
import { ActionItemFormDialog } from './ActionItemFormDialog';

export type ActionSegment = 'open' | 'overdue' | 'done' | 'cancelled' | 'all';
const SEGMENTS: { key: ActionSegment; label: string }[] = [
  { key: 'open', label: 'Open' },
  { key: 'overdue', label: 'Overdue' },
  { key: 'done', label: 'Done' },
  { key: 'cancelled', label: 'Cancelled' },
  { key: 'all', label: 'All' },
];

/** 8.5 GET /action-items query of the screen filters (default `dueDate` ascending). */
export function actionQuery(
  seg: ActionSegment,
  ownerUserId: number | null,
  page: number,
): ActionItemListQuery {
  return {
    status:
      seg === 'open' || seg === 'overdue'
        ? ['OPEN', 'IN_PROGRESS']
        : seg === 'done'
          ? 'DONE'
          : seg === 'cancelled'
            ? 'CANCELLED'
            : undefined,
    overdue: seg === 'overdue' ? true : undefined,
    ownerUserId: ownerUserId ?? undefined,
    page,
    limit: 20,
    sortBy: 'dueDate',
    sortOrder: 'asc',
  };
}

const live = (a: ActionItem) => a.status === 'OPEN' || a.status === 'IN_PROGRESS';

function CompleteDialog({
  item,
  onClose,
  onDone,
}: {
  item: ActionItem;
  onClose: () => void;
  onDone: () => void;
}) {
  const [note, setNote] = useState('');
  return (
    <FormDialog
      title="Mark as done"
      submitLabel="Mark done"
      onClose={onClose}
      onDone={onDone}
      onSubmit={async () => {
        if (note.trim().length > 500) return { error: 'Use at most 500 characters.' };
        try {
          await actionItemsService.complete(item.id, {
            version: item.version,
            ...(note.trim() ? { completionNote: note.trim() } : {}),
          });
          return { message: 'Action item done.' };
        } catch (e) {
          return { error: governanceError(e) };
        }
      }}
    >
      <p className="mb-3 text-[14px] font-semibold">{item.title}</p>
      <Textarea
        label="What was done (optional)"
        rows={3}
        maxLength={500}
        value={note}
        onChange={e => setNote(e.target.value)}
      />
    </FormDialog>
  );
}

/**
 * One action item (spec 11.1, 6.4): the owner or an editor starts and completes it; an editor edits, cancels with a
 * reason or reopens a done item. `DONE` and `CANCELLED` are final otherwise (`409 ACTION_ITEM_CLOSED`).
 */
export function ActionItemDrawer({
  item,
  onClose,
  onChanged,
}: {
  item: ActionItem | null;
  onClose: () => void;
  onChanged: () => void;
}) {
  const caps = useGovernanceCaps();
  const { me } = useMe(false);
  const act = useActions(onChanged);
  const [dialog, setDialog] = useState<'complete' | 'cancel' | 'edit' | null>(null);
  if (!item) return null;
  const a = item;
  const [sl, st] = ACTION_STATUS_CHIP[a.status];
  const owner = !!me && a.owner?.id === me.user.id;
  const canWork = (owner && caps.meetings.read) || caps.actionItems.edit;
  const done = () => (setDialog(null), onChanged());
  return (
    <Drawer
      open
      onClose={onClose}
      title={a.title}
      description={a.meetingNo ?? a.meetingTitle ?? undefined}
      footer={
        <div className="flex flex-wrap justify-end gap-2">
          {a.status === 'OPEN' && canWork && (
            <Button
              size="sm"
              variant="glass"
              loading={act.busy === 'start'}
              onClick={() =>
                act.run(
                  'start',
                  () => actionItemsService.update(a.id, { version: a.version, status: 'IN_PROGRESS' }),
                  'Marked in progress.',
                )
              }
            >
              Start
            </Button>
          )}
          {live(a) && caps.actionItems.edit && (
            <Button size="sm" variant="glass" onClick={() => setDialog('edit')}>
              Edit
            </Button>
          )}
          {live(a) && caps.actionItems.edit && (
            <Button size="sm" variant="danger-soft" onClick={() => setDialog('cancel')}>
              Cancel item
            </Button>
          )}
          {live(a) && canWork && (
            <Button size="sm" onClick={() => setDialog('complete')}>
              Mark done
            </Button>
          )}
          {a.status === 'DONE' && caps.actionItems.edit && (
            <Button
              size="sm"
              variant="glass"
              loading={act.busy === 'reopen'}
              onClick={() =>
                act.run(
                  'reopen',
                  () => actionItemsService.reopen(a.id, { version: a.version }),
                  'Action item reopened.',
                )
              }
            >
              Reopen
            </Button>
          )}
        </div>
      }
    >
      {act.banner}
      <div className="mb-3 flex flex-wrap gap-2">
        <Chip tone={st}>{sl}</Chip>
        {a.isOverdue && live(a) && <Chip tone="bad">Overdue</Chip>}
        {a.escalatedAt && <Chip tone="warn">Escalated</Chip>}
      </div>
      <dl>
        <KV label="Owner">{a.owner?.name ?? '-'}</KV>
        <KV label="Due">{shortDate(a.dueDate)}</KV>
        <KV label="Meeting">
          <Link href={meetingHref(a.meetingId, 'agenda')} className="text-navy">
            {a.meetingNo ?? a.meetingTitle ?? `Meeting ${a.meetingId}`}
          </Link>
        </KV>
        {a.completedAt && <KV label="Done on">{dateTime(a.completedAt)}</KV>}
        {a.escalatedAt && <KV label="Escalated">{dateTime(a.escalatedAt)}</KV>}
      </dl>
      {a.completionNote && <p className="mt-3 text-[13.5px]">Done: {a.completionNote}</p>}
      {a.status === 'CANCELLED' && a.cancelReason && (
        <div className="mt-3">
          <Alert tone="info">Cancelled: {a.cancelReason}</Alert>
        </div>
      )}
      {dialog === 'complete' && <CompleteDialog item={a} onClose={() => setDialog(null)} onDone={done} />}
      {dialog === 'edit' && (
        <ActionItemFormDialog
          meetingId={a.meetingId}
          item={a}
          onClose={() => setDialog(null)}
          onDone={done}
        />
      )}
      <ConfirmReason
        open={dialog === 'cancel'}
        title="Cancel this action item"
        confirmLabel="Cancel item"
        minLength={10}
        maxLength={300}
        onCancel={() => setDialog(null)}
        onConfirm={async reason => {
          setDialog(null);
          await act.run(
            'cancel',
            () => actionItemsService.cancel(a.id, { reason }),
            'Action item cancelled.',
          );
        }}
      />
    </Drawer>
  );
}

/**
 * Governance › Action items (spec 11.1): the tracker across meetings with owner and due date, overdue chips, "only
 * mine", and the drawer (start, complete, edit, cancel, reopen). `?open=<id>` opens one (deep link
 * `/action-items/<id>`).
 */
export function ActionItemsScreen() {
  const router = useRouter();
  const params = useSearchParams();
  const { me } = useMe(false);
  const [seg, setSeg] = useState<ActionSegment>('open');
  const [mine, setMine] = useState(false);
  const [page, setPage] = useState(1);
  const [openId, setOpenId] = useState<number | null>(() => routeId(params.get('open') ?? ''));
  const askedId = routeId(params.get('open') ?? '');
  // A deep link may point at a closed item: list every status until the member picks a filter.
  const [deep, setDeep] = useState(askedId != null);
  const load = useActionItemList(actionQuery(deep ? 'all' : seg, mine && me ? me.user.id : null, page));
  const open = (id: number | null) => {
    setOpenId(id);
    router.replace(id ? `/admin/governance/action-items?open=${id}` : '/admin/governance/action-items');
  };

  return (
    <Page>
      <PageHead title="Action items" sub="Follow-ups agreed at meetings, with their owner and due date." />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Segments
          label="Action item status"
          options={SEGMENTS}
          value={deep ? 'all' : seg}
          onChange={k => (setDeep(false), setSeg(k), setPage(1))}
        />
        {me && (
          <Checkbox
            label="Only mine"
            checked={mine}
            onChange={e => (setMine(e.target.checked), setPage(1))}
          />
        )}
      </div>
      <GovLoad
        load={load}
        feature="Action items"
        isEmpty={d => d.items.length === 0}
        empty={{
          title: seg === 'overdue' ? 'Nothing overdue' : 'No action items here',
          text: 'Action items are added at a meeting, from the agenda or the run screen.',
        }}
      >
        {data => (
          <>
            <Table cards caption="Action items" head={['Action', 'Owner', 'Due', 'Status', 'Meeting']}>
              {data.items.map(a => {
                const [sl, st] = ACTION_STATUS_CHIP[a.status];
                return (
                  <tr key={a.id} className={tr}>
                    <td data-label="Action" className={td}>
                      <button
                        type="button"
                        className="text-left font-semibold text-navy"
                        onClick={() => open(a.id)}
                      >
                        {a.title}
                      </button>
                    </td>
                    <td data-label="Owner" className={td}>
                      {a.owner?.name ?? '-'}
                    </td>
                    <td data-label="Due" className={td}>
                      {shortDate(a.dueDate)}
                    </td>
                    <td data-label="Status" className={td}>
                      <span className="flex flex-wrap gap-1">
                        <Chip tone={st}>{sl}</Chip>
                        {a.isOverdue && live(a) && <Chip tone="bad">Overdue</Chip>}
                      </span>
                    </td>
                    <td data-label="Meeting" className={td}>
                      <Link href={meetingHref(a.meetingId)} className="text-navy">
                        {a.meetingNo ?? a.meetingTitle ?? `Meeting ${a.meetingId}`}
                      </Link>
                    </td>
                  </tr>
                );
              })}
            </Table>
            <Pager
              page={page}
              totalPages={data.pagination?.totalPages ?? 1}
              onPage={setPage}
              label="Pages of action items"
            />
            <ActionItemDrawer
              item={data.items.find(a => a.id === openId) ?? null}
              onClose={() => open(null)}
              onChanged={load.reload}
            />
          </>
        )}
      </GovLoad>
    </Page>
  );
}
