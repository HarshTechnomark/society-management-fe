'use client';
/**
 * Organiser "Manage" of an event (spec 26 section 11.3, 6.3, 8.16, 8.18): edit, publish or submit a draft, withdraw a
 * proposal (to edit it again), delete a draft, cancel a published event with a reason, and the attendee list
 * (organiser or `community.events.view`) with "Remove" (organiser or `community.events.edit`, reason 5-200).
 */
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import { Empty, PageError, Skeleton } from '@/components/resident/states/States';
import { Button, buttonClasses } from '@/components/ui/Button';
import { cx } from '@/components/ui/cx';
import { Drawer } from '@/components/ui/Drawer';
import { Modal } from '@/components/ui/Modal';
import { Textarea } from '@/components/ui/Textarea';
import { useLoad } from '@/hooks/useLoad';
import { useT, type MessageKey } from '@/lib/i18n';
import { residentHref } from '@/lib/resident/routes';
import { communityErrorText, isWriteBlocked } from '@/services/community/errors';
import { eventsService } from '@/services/community/events.service';
import type { Attendee, CommunityConfig, CommunityEvent, RsvpStatus } from '@/types/community';
import { rupees } from '../../format';
import { useCommunityAccess } from '../../hooks';
import { COMMUNITY_PERMS } from '../../keys';
import { StatusChip } from '../../shared/Chips';

const CANCEL_MIN = 5;
const CANCEL_MAX = 300;
const REMOVE_MAX = 200;

/** What the caller may do on this event (buttons from the organiser flag and permissions, never from roles). */
export function useEventRights(e: CommunityEvent | null) {
  const { can } = useCommunityAccess();
  const organiser = !!e?.organiser.isMe;
  return {
    organiser,
    edit: organiser || can(COMMUNITY_PERMS.eventsCreate) || can(COMMUNITY_PERMS.eventsEdit),
    cancel: organiser || can(COMMUNITY_PERMS.eventsEdit),
    del: organiser || can(COMMUNITY_PERMS.eventsDelete),
    attendees: organiser || can(COMMUNITY_PERMS.eventsView),
    removeRsvp: organiser || can(COMMUNITY_PERMS.eventsEdit),
    creator: can(COMMUNITY_PERMS.eventsCreate),
  };
}

export function ManagePanel({
  event: e,
  config,
  onChanged,
  onConfigStale,
}: {
  event: CommunityEvent;
  config: CommunityConfig | null;
  onChanged: (next: CommunityEvent | null) => void;
  onConfigStale: () => void;
}) {
  const { t } = useT();
  const router = useRouter();
  const r = useEventRights(e);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [attendeesOpen, setAttendeesOpen] = useState(false);
  // publish directly unless the society reviews resident proposals (BE config D5: false for event creators)
  const submitInstead = !!config?.eventsNeedApproval && !r.creator;

  async function run(
    name: string,
    fn: () => Promise<CommunityEvent | null>,
    after?: (ev: CommunityEvent | null) => void,
  ) {
    setBusy(name);
    setError(null);
    try {
      const next = await fn();
      if (name !== 'delete') onChanged(next);
      after?.(next);
    } catch (err) {
      setError(communityErrorText(err));
      if (isWriteBlocked(err)) onConfigStale();
    } finally {
      setBusy(null);
    }
  }

  const editHref = residentHref(`/community/events/${e.id}/edit`);
  const actions: ReactNode[] = [];
  if ((e.status === 'DRAFT' || e.status === 'PUBLISHED') && r.edit)
    actions.push(
      <Link key="edit" href={editHref} className={buttonClasses('glass', 'sm')}>
        {t('community.events.manage.edit')}
      </Link>,
    );
  if (e.status === 'DRAFT' && r.organiser)
    actions.push(
      <Button
        key="publish"
        size="sm"
        loading={busy === 'publish'}
        disabled={!!busy}
        onClick={() =>
          void run('publish', () =>
            submitInstead ? eventsService.submit(e.id, e.version) : eventsService.publish(e.id, e.version),
          )
        }
      >
        {submitInstead ? t('community.eventForm.submit') : t('community.eventForm.publish')}
      </Button>,
    );
  if (e.status === 'PENDING_REVIEW' && r.organiser)
    actions.push(
      <Button
        key="withdraw"
        size="sm"
        variant="glass"
        loading={busy === 'withdraw'}
        disabled={!!busy}
        onClick={() =>
          void run(
            'withdraw',
            () => eventsService.withdraw(e.id, e.version),
            () => router.push(editHref),
          )
        }
      >
        {t('community.events.manage.withdraw')}
      </Button>,
    );
  if (e.status === 'DRAFT' && r.del)
    actions.push(
      <Button
        key="delete"
        size="sm"
        variant="danger-soft"
        disabled={!!busy}
        onClick={() => setDeleteOpen(true)}
      >
        {t('community.events.manage.delete')}
      </Button>,
    );
  if (e.status !== 'DRAFT' && e.status !== 'PENDING_REVIEW' && r.attendees)
    actions.push(
      <Button key="attendees" size="sm" variant="glass" onClick={() => setAttendeesOpen(true)}>
        {t('community.events.manage.attendees')}
      </Button>,
    );
  if (e.status === 'PUBLISHED' && r.cancel)
    actions.push(
      <Button
        key="cancel"
        size="sm"
        variant="danger-soft"
        disabled={!!busy}
        onClick={() => setCancelOpen(true)}
      >
        {t('community.events.manage.cancel')}
      </Button>,
    );
  if (actions.length === 0) return null;

  return (
    <section
      className="glass flex flex-col gap-3 p-4"
      aria-labelledby="manage-title"
      data-testid="event-manage"
    >
      <h2 id="manage-title" className="text-[16px] font-bold">
        {t('community.events.manage.title')}
      </h2>
      {e.status === 'PENDING_REVIEW' && r.organiser && (
        <p className="text-[13px] text-muted">{t('community.events.manage.withdrawHint')}</p>
      )}
      <div className="flex flex-wrap gap-2">{actions}</div>
      {error && (
        <p role="alert" className="text-[13px] font-medium text-bad" data-testid="manage-error">
          {error}
        </p>
      )}
      <ReasonModal
        open={cancelOpen}
        title={t('community.events.manage.cancelTitle')}
        text={t('community.events.manage.cancelText')}
        label={t('community.events.manage.cancelReason')}
        confirm={t('community.events.manage.cancelConfirm')}
        max={CANCEL_MAX}
        onClose={() => setCancelOpen(false)}
        onConfirm={reason =>
          run(
            'cancel',
            () => eventsService.cancel(e.id, e.version, reason),
            () => setCancelOpen(false),
          )
        }
      />
      <Modal
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        title={t('community.events.manage.deleteTitle')}
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="glass" onClick={() => setDeleteOpen(false)}>
              {t('community.action.cancel')}
            </Button>
            <Button
              variant="danger"
              loading={busy === 'delete'}
              onClick={() =>
                void run(
                  'delete',
                  () => eventsService.remove(e.id).then(() => null),
                  () => router.push(residentHref('/community/events')),
                )
              }
            >
              {t('community.events.manage.delete')}
            </Button>
          </div>
        }
      >
        <p className="text-[14px]">{t('community.events.manage.deleteText')}</p>
      </Modal>
      {r.attendees && (
        <AttendeesDrawer
          open={attendeesOpen}
          event={e}
          canRemove={r.removeRsvp && e.status === 'PUBLISHED'}
          onClose={() => setAttendeesOpen(false)}
          onRemoved={() => onChanged(null)}
        />
      )}
    </section>
  );
}

/** Reason dialog (cancel event 5-300, remove RSVP 5-200). */
export function ReasonModal({
  open,
  title,
  text,
  label,
  confirm,
  max,
  onClose,
  onConfirm,
}: {
  open: boolean;
  title: string;
  text: string;
  label: string;
  confirm: string;
  max: number;
  onClose: () => void;
  onConfirm: (reason: string) => Promise<void>;
}) {
  const { t } = useT();
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const trimmed = reason.trim();
  const valid = trimmed.length >= CANCEL_MIN && trimmed.length <= max;
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="glass" onClick={onClose}>
            {t('community.rsvp.keep')}
          </Button>
          <Button
            variant="danger"
            loading={busy}
            disabled={!valid}
            onClick={async () => {
              setBusy(true);
              try {
                await onConfirm(trimmed);
                setReason('');
              } finally {
                setBusy(false);
              }
            }}
          >
            {confirm}
          </Button>
        </div>
      }
    >
      <p className="mb-3 text-[14px]">{text}</p>
      <Textarea
        label={label}
        value={reason}
        maxLength={max}
        onChange={ev => setReason(ev.target.value)}
        hint={t('community.events.manage.reasonHint', { min: CANCEL_MIN, max })}
      />
    </Modal>
  );
}

const ATTENDEE_TABS: RsvpStatus[] = ['GOING', 'WAITLISTED', 'MAYBE', 'NOT_GOING', 'CANCELLED'];

function AttendeesDrawer({
  open,
  event: e,
  canRemove,
  onClose,
  onRemoved,
}: {
  open: boolean;
  event: CommunityEvent;
  canRemove: boolean;
  onClose: () => void;
  onRemoved: () => void;
}) {
  const { t } = useT();
  const [status, setStatus] = useState<RsvpStatus>('GOING');
  const [removing, setRemoving] = useState<Attendee | null>(null);
  const [error, setError] = useState<string | null>(null);
  const {
    data,
    loading,
    error: loadError,
    reload,
  } = useLoad(
    () =>
      open
        ? eventsService.attendees(e.id, {
            status,
            limit: 100,
            sortBy: status === 'WAITLISTED' ? 'waitlistedAt' : 'respondedAt',
          })
        : Promise.resolve(null),
    `${open}|${status}`,
  );
  return (
    <Drawer open={open} onClose={onClose} title={t('community.events.manage.attendees')} size={640}>
      <div
        role="group"
        aria-label={t('community.events.attendees.filter')}
        className="mb-3 flex flex-wrap gap-1.5"
      >
        {ATTENDEE_TABS.map(s => (
          <button
            key={s}
            type="button"
            aria-pressed={status === s}
            onClick={() => setStatus(s)}
            className={cx(
              'inline-flex min-h-[32px] items-center rounded-full px-3 text-[12.5px] font-semibold',
              status === s ? 'bg-navy text-[#FDF8EE]' : 'bg-white/60 hover:bg-white/80',
            )}
          >
            {t(`community.status.${s}` as MessageKey)}
          </button>
        ))}
      </div>
      {error && (
        <p role="alert" className="mb-2 text-[13px] font-medium text-bad">
          {error}
        </p>
      )}
      {loadError ? (
        <PageError error={loadError} onRetry={reload} />
      ) : loading || !data ? (
        <Skeleton lines={4} />
      ) : data.items.length === 0 ? (
        <Empty title={t('community.events.attendees.empty')} />
      ) : (
        <>
          <p className="mb-2 text-[12.5px] text-muted">
            {t('community.events.attendees.count', { n: data.items.length, total: data.total })}
          </p>
          <ul className="flex flex-col divide-y divide-black/5" data-testid="attendee-list">
            {data.items.map(a => (
              <li key={a.id} className="flex items-center gap-3 py-2.5">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[14px] font-semibold">
                    {[a.displayName, a.unitLabel].filter(Boolean).join(', ')}
                  </span>
                  <span className="block text-[12.5px] text-muted">
                    {[
                      t('community.events.attendees.heads', { n: a.headCount }),
                      a.waitlistPosition != null
                        ? t('community.rsvp.line.waitlisted', { n: a.waitlistPosition })
                        : null,
                      a.feePaise > 0 ? `${rupees(a.feePaise)} · ${a.feeState}` : null,
                      a.note,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                </span>
                <StatusChip status={a.status} />
                {canRemove && ['GOING', 'WAITLISTED', 'MAYBE'].includes(a.status) && (
                  <Button size="xs" variant="danger-soft" onClick={() => setRemoving(a)}>
                    {t('community.events.attendees.remove')}
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
      <ReasonModal
        open={!!removing}
        title={t('community.events.attendees.removeTitle', { name: removing?.displayName ?? '' })}
        text={t('community.events.attendees.removeText')}
        label={t('community.events.manage.cancelReason')}
        confirm={t('community.events.attendees.remove')}
        max={REMOVE_MAX}
        onClose={() => setRemoving(null)}
        onConfirm={async reason => {
          if (!removing) return;
          setError(null);
          try {
            await eventsService.cancelRsvp(e.id, removing.id, reason);
            setRemoving(null);
            reload();
            onRemoved();
          } catch (err) {
            setError(communityErrorText(err));
            setRemoving(null);
          }
        }}
      />
    </Drawer>
  );
}
