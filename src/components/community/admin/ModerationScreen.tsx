'use client';
/**
 * Spec 11.8 Admin › Community › Moderation: two panes. Left: Reports (grouped by target, count, reasons, distinct
 * flats, auto-hidden flag) and Waiting for approval (posts incl. event photos, comments, listings, groups, lost and
 * found, event proposals). Right: the item (preview, photos), the author card (removals 90 d, warnings 180 d, active
 * ban, history drawer) and the actions the caller may take (BR-26-23): Hide, Restore, Remove (note), Approve, Reject
 * (note), Dismiss reports, Pin / Unpin, Lock / Unlock comments, Warn, Ban. Header chips poll the summary (frame).
 */
import { useSearchParams } from 'next/navigation';
import { useCallback, useState } from 'react';
import { Card } from '@/components/common/PageHead';
import { Segments } from '@/components/residents/common';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { cx } from '@/components/ui/cx';
import { Select } from '@/components/ui/Select';
import { useLoad } from '@/hooks/useLoad';
import { eventsService } from '@/services/community/events.service';
import { moderationService, postsService } from '@/services/community/feed.service';
import { listingsService } from '@/services/community/listings.service';
import { lostFoundService } from '@/services/community/lostFound.service';
import {
  REPORT_REASONS,
  REPORT_TARGETS,
  type ModerationAction,
  type PendingItem,
  type PendingTargetType,
  type Photo,
  type ReportGroup,
  type ReportReason,
  type ReportTargetType,
} from '@/types/community';
import { formatDateTime } from '../format';
import { useCommunityAccess } from '../hooks';
import { COMMUNITY_PERMS } from '../keys';
import { StatusChip } from '../shared/Chips';
import { PhotoGrid } from '../shared/Photos';
import { AdminCommunityFrame } from './AdminCommunityFrame';
import {
  ListState,
  PATH_OF,
  Pager,
  REASON_LABEL,
  ReasonDialog,
  STATUS_REASON_LABEL,
  SanctionDialog,
  TARGET_LABEL,
  UserHistoryDrawer,
  options,
  useRunner,
  who,
  type ReasonAsk,
  type SanctionTarget,
  OwnContentNote,
} from './shared';

type Tab = 'reports' | 'pending';
const PENDING_TYPES: PendingTargetType[] = ['POST', 'COMMENT', 'LISTING', 'GROUP', 'EVENT', 'LOST_FOUND'];
const LIMIT = 20;

type Selected = { kind: 'report'; item: ReportGroup } | { kind: 'pending'; item: PendingItem };
const keyOf = (s: { targetType: string; targetId: number }) => `${s.targetType}-${s.targetId}`;

export function ModerationScreen() {
  const raw = useSearchParams()?.get('tab');
  const [tab, setTab] = useState<Tab>(raw === 'pending' ? 'pending' : 'reports');
  const [type, setType] = useState('');
  const [reason, setReason] = useState('');
  const [page, setPage] = useState(1);
  const [tick, setTick] = useState(0);
  const [selected, setSelected] = useState<string | null>(null);
  const reload = useCallback(() => setTick(t => t + 1), []);

  const query = { tab, type, reason, page, tick };
  const reports = useLoad(
    () =>
      tab === 'reports'
        ? moderationService.reports({
            targetType: (type || undefined) as ReportTargetType | undefined,
            reason: (reason || undefined) as ReportReason | undefined,
            page,
            limit: LIMIT,
          })
        : Promise.resolve(null),
    JSON.stringify(query),
  );
  const pending = useLoad(
    () =>
      tab === 'pending'
        ? moderationService.pending({
            targetType: (type || undefined) as PendingTargetType | undefined,
            page,
            limit: LIMIT,
          })
        : Promise.resolve(null),
    JSON.stringify(query),
  );
  const load = tab === 'reports' ? reports : pending;
  const list = load.data;
  const items: Selected[] =
    tab === 'reports'
      ? (reports.data?.items ?? []).map(item => ({ kind: 'report', item }))
      : (pending.data?.items ?? []).map(item => ({ kind: 'pending', item }));
  const current = items.find(s => keyOf(s.item) === selected) ?? null;

  const switchTab = (t: Tab) => {
    setTab(t);
    setType('');
    setReason('');
    setPage(1);
    setSelected(null);
  };

  return (
    <AdminCommunityFrame section="moderation">
      <div className="grid items-start gap-4 min-[1000px]:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
        <Card>
          <Segments
            label="Moderation queues"
            value={tab}
            onChange={switchTab}
            options={[
              { key: 'reports', label: 'Reports' },
              { key: 'pending', label: 'Waiting for approval' },
            ]}
          />
          <div className="grid gap-x-3 sm:grid-cols-2">
            <Select
              label="Type"
              value={type}
              onChange={e => {
                setType(e.target.value);
                setPage(1);
              }}
              options={options(
                tab === 'reports' ? REPORT_TARGETS : PENDING_TYPES,
                k => TARGET_LABEL[k],
                'All types',
              )}
            />
            {tab === 'reports' && (
              <Select
                label="Reason"
                value={reason}
                onChange={e => {
                  setReason(e.target.value);
                  setPage(1);
                }}
                options={options(REPORT_REASONS, k => REASON_LABEL[k], 'All reasons')}
              />
            )}
          </div>
          <ListState
            error={load.error}
            loading={load.loading}
            empty={items.length === 0 && 'Nothing to review.'}
            onRetry={load.reload}
          >
            <ul className="grid gap-2" aria-label={tab === 'reports' ? 'Reports' : 'Waiting for approval'}>
              {items.map(s => (
                <li key={keyOf(s.item)}>
                  <QueueRow
                    s={s}
                    active={keyOf(s.item) === selected}
                    onOpen={() => setSelected(keyOf(s.item))}
                  />
                </li>
              ))}
            </ul>
            {list && <Pager page={list.page} limit={list.limit} total={list.total} onPage={setPage} />}
          </ListState>
        </Card>
        <Card>
          {current ? (
            <ItemPane key={keyOf(current.item)} s={current} onChanged={reload} />
          ) : (
            <p className="py-10 text-center text-[14px] text-muted">Choose an item to review.</p>
          )}
        </Card>
      </div>
    </AdminCommunityFrame>
  );
}

function QueueRow({ s, active, onOpen }: { s: Selected; active: boolean; onOpen: () => void }) {
  const i = s.item;
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-pressed={active}
      data-testid={`queue-${keyOf(i)}`}
      className={cx(
        'w-full rounded-[14px] p-3 text-left',
        active ? 'bg-white ring-2 ring-navy' : 'bg-white/50 hover:bg-white/80',
      )}
    >
      <span className="flex flex-wrap items-center gap-1.5">
        <Chip>{TARGET_LABEL[i.targetType]}</Chip>
        {s.kind === 'report' && (
          <>
            <StatusChip status={s.item.targetStatus} />
            {s.item.targetStatus === 'HIDDEN' && <Chip tone="bad">Auto-hidden or hidden</Chip>}
            <Chip tone="warn">{s.item.reportCount === 1 ? '1 report' : `${s.item.reportCount} reports`}</Chip>
          </>
        )}
      </span>
      <span className="mt-1 block truncate text-[14.5px] font-semibold">{i.preview || '(no text)'}</span>
      <span className="block text-[12.5px] text-muted">
        {who(i.authorName, i.unitLabel)}
        {s.kind === 'report'
          ? ` · ${Object.entries(s.item.reasons)
              .map(([r, n]) => `${REASON_LABEL[r as ReportReason] ?? r} ${n}`)
              .join(', ')} · ${s.item.distinctFlats} flats`
          : ` · ${formatDateTime(s.item.createdAt)}`}
      </span>
    </button>
  );
}

/** Photos and post flags of the target, read from its detail route (comments and users have none). */
function useTargetDetail(type: string, id: number) {
  return useLoad(
    async (): Promise<{
      photos: Photo[];
      isPinned?: boolean;
      commentsLocked?: boolean;
      version?: number;
      /** The caller wrote it (BR-26-23: another moderator must act). */
      own: boolean;
    } | null> => {
      if (type === 'POST') return postsService.get(id).then(p => ({ ...p, own: p.author.isMe }));
      if (type === 'LISTING') return listingsService.get(id).then(l => ({ ...l, own: l.seller.isMe }));
      if (type === 'LOST_FOUND') return lostFoundService.get(id).then(l => ({ ...l, own: l.reporter.isMe }));
      if (type === 'EVENT') return eventsService.get(id).then(e => ({ photos: [], own: e.organiser.isMe }));
      return null;
    },
    `${type}-${id}`,
  );
}

function ItemPane({ s, onChanged }: { s: Selected; onChanged: () => void }) {
  const { can, me } = useCommunityAccess();
  const i = s.item;
  const detail = useTargetDetail(i.targetType, i.targetId);
  const after = useCallback(() => {
    detail.reload();
    onChanged();
  }, [detail, onChanged]);
  const { busy, run } = useRunner(after);
  const [ask, setAsk] = useState<ReasonAsk | null>(null);
  const [history, setHistory] = useState<number | null>(null);
  const [sanction, setSanction] = useState<SanctionTarget | null>(null);
  const path = PATH_OF[i.targetType];
  const d = detail.data;
  const status = s.kind === 'report' ? s.item.targetStatus : 'PENDING_REVIEW';
  const label = TARGET_LABEL[i.targetType].toLowerCase();

  const act = (action: ModerationAction, done: string, note?: string) =>
    run(action, () => moderationService.act(path!, i.targetId, action, note ? { note } : {}), done);

  const userId = s.kind === 'report' ? s.item.targetUserId : null;
  const own = (userId != null && userId === me?.user.id) || !!d?.own;
  const canEdit = can(COMMUNITY_PERMS.postsEdit);
  const canDelete = can(COMMUNITY_PERMS.postsDelete);
  const canApprove = can(COMMUNITY_PERMS.postsApprove);

  const approveEvent = async () => {
    const ev = await eventsService.get(i.targetId);
    return eventsService.approve(i.targetId, ev.version);
  };

  return (
    <div data-testid="item-pane">
      <div className="mb-2 flex flex-wrap items-center gap-1.5">
        <Chip>{TARGET_LABEL[i.targetType]}</Chip>
        <StatusChip status={status} />
        {s.kind === 'pending' && s.item.statusReason && (
          <Chip tone="info">{STATUS_REASON_LABEL[s.item.statusReason] ?? s.item.statusReason}</Chip>
        )}
        {d?.isPinned && <Chip tone="gold">Pinned</Chip>}
        {d?.commentsLocked && <Chip>Comments locked</Chip>}
      </div>
      <p className="whitespace-pre-wrap text-[15px]" data-testid="item-preview">
        {i.preview || '(no text)'}
      </p>
      {d && d.photos.length > 0 && (
        <div className="mt-3">
          <PhotoGrid photos={d.photos} alt={`Photo of the ${label}`} />
        </div>
      )}
      {s.kind === 'report' && (
        <dl className="mt-3 grid grid-cols-2 gap-2 text-[13.5px] sm:grid-cols-4">
          <Fact label="Reports" value={String(s.item.reportCount)} />
          <Fact label="Flats reporting" value={String(s.item.distinctFlats)} />
          <Fact label="Last report" value={formatDateTime(s.item.lastReportedAt)} />
          <Fact
            label="Reasons"
            value={Object.entries(s.item.reasons)
              .map(([r, n]) => `${REASON_LABEL[r as ReportReason] ?? r} ${n}`)
              .join(', ')}
          />
        </dl>
      )}

      <section className="mt-4 rounded-[14px] bg-white/50 p-3" aria-label="Author">
        <p className="text-[14.5px] font-semibold">{who(i.authorName, i.unitLabel)}</p>
        {s.kind === 'report' && (
          <p className="text-[13px] text-muted" data-testid="author-history">
            {s.item.authorHistory.removed90d} removed in 90 days · {s.item.authorHistory.warnings180d}{' '}
            warnings in 180 days{s.item.authorHistory.activeBan ? ' · banned from posting' : ''}
          </p>
        )}
        {userId && (
          <Button className="mt-2" size="xs" variant="ghost" onClick={() => setHistory(userId)}>
            History
          </Button>
        )}
      </section>

      {own && <OwnContentNote className="mt-4" />}
      {!own && (
        <div className="mt-4 flex flex-wrap gap-2" data-testid="item-actions">
          {s.kind === 'pending' && canApprove && (
            <>
              <Button
                size="sm"
                loading={busy === 'approve'}
                onClick={() =>
                  void (i.targetType === 'EVENT'
                    ? run('approve', approveEvent, 'Event approved')
                    : act('approve', 'Approved'))
                }
              >
                Approve
              </Button>
              <Button
                size="sm"
                variant="danger-soft"
                onClick={() =>
                  setAsk({
                    title: `Reject this ${label}`,
                    description: 'The author sees your note.',
                    confirm: 'Reject',
                    onConfirm: note =>
                      i.targetType === 'EVENT'
                        ? run(
                            'reject',
                            async () => {
                              const ev = await eventsService.get(i.targetId);
                              return eventsService.reject(i.targetId, ev.version, note);
                            },
                            'Event rejected',
                          )
                        : act('reject', 'Rejected', note),
                  })
                }
              >
                Reject
              </Button>
            </>
          )}
          {s.kind === 'report' && path && (
            <>
              {canEdit && status !== 'HIDDEN' && status !== 'REMOVED' && (
                <Button
                  size="sm"
                  variant="glass"
                  onClick={() =>
                    setAsk({
                      title: `Hide this ${label}`,
                      description: 'Residents stop seeing it. A note is optional.',
                      confirm: 'Hide',
                      minLength: 0,
                      onConfirm: note => act('hide', 'Hidden', note || undefined),
                    })
                  }
                >
                  Hide
                </Button>
              )}
              {canEdit && status === 'HIDDEN' && (
                <Button
                  size="sm"
                  variant="glass"
                  loading={busy === 'restore'}
                  onClick={() => void act('restore', 'Restored')}
                >
                  Restore
                </Button>
              )}
              {canDelete && status !== 'REMOVED' && (
                <Button
                  size="sm"
                  variant="danger-soft"
                  onClick={() =>
                    setAsk({
                      title: `Remove this ${label}`,
                      description: 'Removed content cannot be restored. The author sees your note.',
                      confirm: 'Remove',
                      onConfirm: note => act('remove', 'Removed', note),
                    })
                  }
                >
                  Remove
                </Button>
              )}
            </>
          )}
          {s.kind === 'report' && canEdit && (
            <Button
              size="sm"
              variant="ghost"
              onClick={() =>
                setAsk({
                  title: 'Dismiss the reports',
                  description: 'The reports are closed and the item is shown again if reports hid it.',
                  confirm: 'Dismiss reports',
                  minLength: 0,
                  danger: false,
                  onConfirm: note =>
                    run(
                      'dismiss',
                      () =>
                        moderationService.dismiss({
                          targetType: i.targetType as ReportTargetType,
                          targetId: i.targetId,
                          ...(note ? { note } : {}),
                        }),
                      'Reports dismissed',
                    ),
                })
              }
            >
              Dismiss reports
            </Button>
          )}
          {i.targetType === 'POST' && canEdit && d && status !== 'REMOVED' && (
            <>
              <Button
                size="sm"
                variant="ghost"
                loading={busy === 'pin' || busy === 'unpin'}
                onClick={() => void (d.isPinned ? act('unpin', 'Unpinned') : act('pin', 'Pinned'))}
              >
                {d.isPinned ? 'Unpin' : 'Pin'}
              </Button>
              <Button
                size="sm"
                variant="ghost"
                loading={busy === 'lock-comments' || busy === 'unlock-comments'}
                onClick={() =>
                  void (d.commentsLocked
                    ? act('unlock-comments', 'Comments unlocked')
                    : act('lock-comments', 'Comments locked'))
                }
              >
                {d.commentsLocked ? 'Unlock comments' : 'Lock comments'}
              </Button>
            </>
          )}
          {userId && (canEdit || canApprove) && (
            <Button
              size="sm"
              variant="danger-soft"
              onClick={() => setSanction({ userId, name: who(i.authorName, i.unitLabel) })}
            >
              {canApprove ? 'Warn or ban' : 'Warn'}
            </Button>
          )}
        </div>
      )}

      <ReasonDialog ask={ask} onClose={() => setAsk(null)} />
      <UserHistoryDrawer
        userId={history}
        onClose={() => setHistory(null)}
        onSanction={u => {
          setHistory(null);
          setSanction(u);
        }}
      />
      <SanctionDialog
        open={sanction !== null}
        target={sanction}
        onClose={() => setSanction(null)}
        onDone={() => {
          setSanction(null);
          onChanged();
        }}
      />
    </div>
  );
}

const Fact = ({ label, value }: { label: string; value: string }) => (
  <div className="rounded-[12px] bg-white/50 p-2">
    <dt className="text-[12px] text-muted">{label}</dt>
    <dd className="font-semibold">{value || '-'}</dd>
  </div>
);
