'use client';
/**
 * Spec 11.11 Admin › Community › Marketplace, Groups, Lost and found: three tables with the moderation actions of
 * 8.11 by permission (BR-26-23). Marketplace: Hide, Restore, Remove (note), Approve / Reject held listings. Groups:
 * Approve, Reject, Archive, Restore and the members drawer (approve / reject requests, make admin, remove). Lost and
 * found: Hide, Restore, Remove, Mark returned (after an accepted claim, or a found item at the desk or open; optional
 * "Who collected it?" note), Close for items held at the desk, and a "Held at desk" filter.
 * Item drawers open from `?open=<id>`.
 */
import { useCallback, useState, type ReactNode } from 'react';
import { Card } from '@/components/common/PageHead';
import { Button } from '@/components/ui/Button';
import { Checkbox } from '@/components/ui/Checkbox';
import { Chip } from '@/components/ui/Chip';
import { Drawer } from '@/components/ui/Drawer';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { useLoad } from '@/hooks/useLoad';
import { moderationService } from '@/services/community/feed.service';
import { groupsService } from '@/services/community/groups.service';
import { listingsService } from '@/services/community/listings.service';
import { lostFoundService } from '@/services/community/lostFound.service';
import {
  GROUP_CATEGORIES,
  LISTING_CATEGORIES,
  LISTING_TYPES,
  LOST_FOUND_CATEGORIES,
  type Group,
  type GroupCategory,
  type GroupMember,
  type GroupStatus,
  type ListingCategory,
  type ListingStatus,
  type ListingType,
  type LostFoundItem,
  type LostFoundKind,
  type LostFoundStatus,
  type ModerationAction,
  type ModerationPathType,
} from '@/types/community';
import { formatDate, formatDateTime, rupees } from '../format';
import { useCommunityAccess } from '../hooks';
import { COMMUNITY_PERMS } from '../keys';
import { StatusChip } from '../shared/Chips';
import { PhotoGrid } from '../shared/Photos';
import { AdminCommunityFrame } from './AdminCommunityFrame';
import {
  Filters,
  ListState,
  OwnContentNote,
  Pager,
  ReasonDialog,
  Table,
  Td,
  useQueryId,
  useRunner,
  type ReasonAsk,
} from './shared';

const words = (k: string) => k.charAt(0) + k.slice(1).toLowerCase().replace(/_/g, ' ');
const opts = (keys: readonly string[], all: string) => [
  { value: '', label: all },
  ...keys.map(k => ({ value: k, label: words(k) })),
];

/** Hide / Restore / Remove / Approve / Reject on listings, lost-found and groups (spec 8.11). */
function useModeration(type: ModerationPathType, onDone: () => void) {
  const { can } = useCommunityAccess();
  const { busy, run } = useRunner(onDone);
  const [ask, setAsk] = useState<ReasonAsk | null>(null);
  const what = type === 'listings' ? 'listing' : type === 'groups' ? 'group' : 'item';
  const act = (id: number, action: ModerationAction, done: string, note?: string) =>
    run(`${id}-${action}`, () => moderationService.act(type, id, action, note ? { note } : {}), done);
  const k = (id: number, a: string) => busy === `${id}-${a}`;

  const approval = (id: number) =>
    can(COMMUNITY_PERMS.postsApprove) && (
      <>
        <Button size="xs" loading={k(id, 'approve')} onClick={() => void act(id, 'approve', 'Approved')}>
          Approve
        </Button>
        <Button
          size="xs"
          variant="danger-soft"
          onClick={() =>
            setAsk({
              title: `Reject this ${what}`,
              description: 'The author sees your note.',
              confirm: 'Reject',
              onConfirm: note => act(id, 'reject', 'Rejected', note),
            })
          }
        >
          Reject
        </Button>
      </>
    );
  const hideRestoreRemove = (id: number, status: string, live: boolean) => (
    <>
      {can(COMMUNITY_PERMS.postsEdit) && live && (
        <Button
          size="xs"
          variant="glass"
          onClick={() =>
            setAsk({
              title: `Hide this ${what}`,
              description: 'Residents stop seeing it. A note is optional.',
              confirm: 'Hide',
              minLength: 0,
              onConfirm: note => act(id, 'hide', 'Hidden', note || undefined),
            })
          }
        >
          Hide
        </Button>
      )}
      {can(COMMUNITY_PERMS.postsEdit) && status === 'HIDDEN' && (
        <Button
          size="xs"
          variant="glass"
          loading={k(id, 'restore')}
          onClick={() => void act(id, 'restore', 'Restored')}
        >
          Restore
        </Button>
      )}
      {can(COMMUNITY_PERMS.postsDelete) && !['REMOVED', 'DELETED'].includes(status) && (
        <Button
          size="xs"
          variant="danger-soft"
          onClick={() =>
            setAsk({
              title: `Remove this ${what}`,
              description: 'Removed content cannot be restored. The author sees your note.',
              confirm: 'Remove',
              onConfirm: note => act(id, 'remove', 'Removed', note),
            })
          }
        >
          Remove
        </Button>
      )}
    </>
  );
  return {
    approval,
    hideRestoreRemove,
    run,
    busy,
    can,
    setAsk,
    dialog: <ReasonDialog ask={ask} onClose={() => setAsk(null)} />,
  };
}

const Actions = ({ children }: { children: ReactNode }) => (
  <span className="flex flex-wrap gap-1.5">{children}</span>
);

// ---------------------------------------------------------------- marketplace

/** Same words as the resident app ("Wanted", not "Buy"). */
const LISTING_TYPE_LABEL: Record<ListingType, string> = { SELL: 'Sell', BUY: 'Wanted', FREE: 'Free' };

const LISTING_STATUSES: ListingStatus[] = [
  'ACTIVE',
  'PENDING_REVIEW',
  'SOLD',
  'EXPIRED',
  'HIDDEN',
  'REMOVED',
];

export function MarketplaceAdminScreen() {
  const [status, setStatus] = useState('');
  const [type, setType] = useState('');
  const [category, setCategory] = useState('');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [tick, setTick] = useState(0);
  const [open, setOpen] = useQueryId('open');
  const refresh = useCallback(() => setTick(t => t + 1), []);
  const query = {
    status: (status || undefined) as ListingStatus | undefined,
    listingType: (type || undefined) as ListingType | undefined,
    category: (category || undefined) as ListingCategory | undefined,
    q: q.trim().length >= 2 ? q.trim() : undefined,
    page,
    limit: 20,
  };
  const load = useLoad(() => listingsService.list(query), JSON.stringify(query) + tick);
  const m = useModeration('listings', refresh);
  const row = (l: { id: number; status: string; seller?: { isMe: boolean } }) =>
    l.seller?.isMe ? (
      <OwnContentNote />
    ) : (
      <Actions>
        {l.status === 'PENDING_REVIEW' && m.approval(l.id)}
        {m.hideRestoreRemove(l.id, l.status, l.status === 'ACTIVE')}
      </Actions>
    );
  const detail = useLoad(() => (open ? listingsService.get(open) : Promise.resolve(null)), `${open}-${tick}`);
  const reset = (set: (v: string) => void) => (v: string) => {
    set(v);
    setPage(1);
  };
  return (
    <AdminCommunityFrame section="marketplace">
      <Card>
        <Filters>
          <Input label="Search" type="search" value={q} onChange={e => reset(setQ)(e.target.value)} />
          <Select
            label="Status"
            value={status}
            onChange={e => reset(setStatus)(e.target.value)}
            options={opts(LISTING_STATUSES, 'Any status')}
          />
          <Select
            label="Type"
            value={type}
            onChange={e => reset(setType)(e.target.value)}
            options={[
              { value: '', label: 'All types' },
              ...LISTING_TYPES.map(k => ({ value: k, label: LISTING_TYPE_LABEL[k] })),
            ]}
          />
          <Select
            label="Category"
            value={category}
            onChange={e => reset(setCategory)(e.target.value)}
            options={opts(LISTING_CATEGORIES, 'All categories')}
          />
        </Filters>
        <ListState
          error={load.error}
          loading={load.loading}
          empty={(load.data?.items.length ?? 0) === 0 && 'No listings match.'}
          onRetry={load.reload}
        >
          <Table
            caption="Listings"
            head={['Listing', 'Seller', 'Type', 'Price', 'Status', 'Posted', 'Expires', '']}
          >
            {(load.data?.items ?? []).map(l => (
              <tr key={l.id} data-testid={`listing-row-${l.id}`}>
                <Td>
                  <button
                    type="button"
                    className="text-left font-semibold hover:underline"
                    onClick={() => setOpen(l.id)}
                  >
                    {l.title}
                  </button>
                  <span className="block text-[12.5px] text-muted">{words(l.category)}</span>
                </Td>
                <Td>{[l.seller.displayName, l.seller.unitLabel].filter(Boolean).join(', ')}</Td>
                <Td>{LISTING_TYPE_LABEL[l.listingType] ?? words(l.listingType)}</Td>
                <Td>{l.pricePaise === null ? '-' : rupees(l.pricePaise)}</Td>
                <Td>
                  <StatusChip status={l.status} />
                </Td>
                <Td className="whitespace-nowrap">{formatDate(l.publishedAt)}</Td>
                <Td className="whitespace-nowrap">{formatDate(l.expiresAt)}</Td>
                <Td>{row(l)}</Td>
              </tr>
            ))}
          </Table>
          {load.data && (
            <Pager page={load.data.page} limit={load.data.limit} total={load.data.total} onPage={setPage} />
          )}
        </ListState>
      </Card>
      {m.dialog}
      <Drawer
        open={open !== null}
        onClose={() => setOpen(null)}
        title={detail.data?.title ?? 'Listing'}
        size={640}
      >
        <ListState error={detail.error} loading={detail.loading} empty={false} onRetry={detail.reload}>
          {detail.data && (
            <div data-testid="listing-drawer">
              <div className="mb-2 flex flex-wrap gap-1.5">
                <StatusChip status={detail.data.status} />
                <Chip>{LISTING_TYPE_LABEL[detail.data.listingType] ?? words(detail.data.listingType)}</Chip>
                {detail.data.interestCount !== null && <Chip>{detail.data.interestCount} interested</Chip>}
              </div>
              <p className="text-[13px] text-muted">
                {[detail.data.seller.displayName, detail.data.seller.unitLabel].filter(Boolean).join(', ')} ·{' '}
                {detail.data.pricePaise === null ? 'No price' : rupees(detail.data.pricePaise)}
              </p>
              {detail.data.description && (
                <p className="mt-2 whitespace-pre-wrap text-[14px]">{detail.data.description}</p>
              )}
              {detail.data.photos.length > 0 && (
                <div className="mt-3">
                  <PhotoGrid photos={detail.data.photos} alt={detail.data.title} />
                </div>
              )}
              <div className="mt-4">{row(detail.data)}</div>
            </div>
          )}
        </ListState>
      </Drawer>
    </AdminCommunityFrame>
  );
}

// ---------------------------------------------------------------- groups

const GROUP_STATUSES: GroupStatus[] = ['PENDING_REVIEW', 'ACTIVE', 'REJECTED', 'ARCHIVED'];

export function GroupsAdminScreen() {
  const [status, setStatus] = useState('');
  const [category, setCategory] = useState('');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [tick, setTick] = useState(0);
  const [open, setOpen] = useQueryId('open');
  const refresh = useCallback(() => setTick(t => t + 1), []);
  const query = {
    status: (status || undefined) as GroupStatus | undefined,
    category: (category || undefined) as GroupCategory | undefined,
    q: q.trim().length >= 2 ? q.trim() : undefined,
    page,
    limit: 20,
  };
  const load = useLoad(() => groupsService.list(query), JSON.stringify(query) + tick);
  const m = useModeration('groups', refresh);
  const canArchive = m.can(COMMUNITY_PERMS.postsDelete);
  const groups = load.data?.items ?? [];
  const current = groups.find(g => g.id === open) ?? null;
  const row = (g: Group) => (
    <Actions>
      {g.status === 'PENDING_REVIEW' && m.approval(g.id)}
      {g.status === 'ACTIVE' && canArchive && (
        <Button
          size="xs"
          variant="danger-soft"
          loading={m.busy === `${g.id}-archive`}
          onClick={() =>
            void m.run(`${g.id}-archive`, () => groupsService.archive(g.id, g.version), 'Group archived')
          }
        >
          Archive
        </Button>
      )}
      {g.status === 'ARCHIVED' && canArchive && (
        <Button
          size="xs"
          variant="glass"
          loading={m.busy === `${g.id}-restore`}
          onClick={() =>
            void m.run(`${g.id}-restore`, () => groupsService.restore(g.id, g.version), 'Group restored')
          }
        >
          Restore
        </Button>
      )}
      <Button size="xs" variant="ghost" onClick={() => setOpen(g.id)}>
        Members
      </Button>
    </Actions>
  );
  const reset = (set: (v: string) => void) => (v: string) => {
    set(v);
    setPage(1);
  };
  return (
    <AdminCommunityFrame section="groups">
      <Card>
        <Filters>
          <Input label="Search" type="search" value={q} onChange={e => reset(setQ)(e.target.value)} />
          <Select
            label="Status"
            value={status}
            onChange={e => reset(setStatus)(e.target.value)}
            options={opts(GROUP_STATUSES, 'Any status')}
          />
          <Select
            label="Category"
            value={category}
            onChange={e => reset(setCategory)(e.target.value)}
            options={opts(GROUP_CATEGORIES, 'All categories')}
          />
        </Filters>
        <ListState
          error={load.error}
          loading={load.loading}
          empty={groups.length === 0 && 'No groups match.'}
          onRetry={load.reload}
        >
          <Table caption="Groups" head={['Group', 'Category', 'Joining', 'Members', 'Status', '']}>
            {groups.map(g => (
              <tr key={g.id} data-testid={`group-row-${g.id}`}>
                <Td>
                  <span className="font-semibold">{g.name}</span>
                  {g.reviewNote && (
                    <span className="block text-[12.5px] text-muted">Note: {g.reviewNote}</span>
                  )}
                </Td>
                <Td>{words(g.category)}</Td>
                <Td>{g.joinPolicy === 'OPEN' ? 'Open' : 'By request'}</Td>
                <Td>{g.memberCount}</Td>
                <Td>
                  <StatusChip status={g.status} />
                </Td>
                <Td>{row(g)}</Td>
              </tr>
            ))}
          </Table>
          {load.data && (
            <Pager page={load.data.page} limit={load.data.limit} total={load.data.total} onPage={setPage} />
          )}
        </ListState>
      </Card>
      {m.dialog}
      <MembersDrawer groupId={open} name={current?.name} onClose={() => setOpen(null)} onChanged={refresh} />
    </AdminCommunityFrame>
  );
}

function MembersDrawer({
  groupId,
  name,
  onClose,
  onChanged,
}: {
  groupId: number | null;
  name?: string;
  onClose: () => void;
  onChanged: () => void;
}) {
  const [status, setStatus] = useState('ACTIVE');
  const [page, setPage] = useState(1);
  const [tick, setTick] = useState(0);
  const q = { status: (status || undefined) as GroupMember['status'] | undefined, page, limit: 50 };
  const load = useLoad(
    () => (groupId ? groupsService.members(groupId, q) : Promise.resolve(null)),
    `${groupId}-${JSON.stringify(q)}-${tick}`,
  );
  const done = useCallback(() => {
    setTick(t => t + 1);
    onChanged();
  }, [onChanged]);
  const { can } = useCommunityAccess();
  const { busy, run } = useRunner(done);
  const [ask, setAsk] = useState<ReasonAsk | null>(null);
  const canEdit = can(COMMUNITY_PERMS.postsEdit);
  const gid = groupId ?? 0;
  return (
    <Drawer
      open={groupId !== null}
      onClose={onClose}
      title={name ? `Members of ${name}` : 'Members'}
      size={640}
    >
      <Select
        label="Members"
        value={status}
        onChange={e => {
          setStatus(e.target.value);
          setPage(1);
        }}
        options={[
          { value: 'ACTIVE', label: 'Members' },
          { value: 'PENDING', label: 'Requests to join' },
          { value: 'REMOVED', label: 'Removed' },
          { value: 'LEFT', label: 'Left' },
        ]}
      />
      <ListState
        error={load.error}
        loading={load.loading}
        empty={(load.data?.items.length ?? 0) === 0 && 'Nobody here.'}
        onRetry={load.reload}
      >
        <ul className="grid gap-2" data-testid="members-list">
          {(load.data?.items ?? []).map(mb => (
            <li
              key={mb.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-[12px] bg-white/50 p-2.5"
            >
              <span className="min-w-0">
                <span className="font-semibold">
                  {[mb.displayName, mb.unitLabel].filter(Boolean).join(', ')}
                </span>
                {mb.role === 'ADMIN' && (
                  <Chip className="ml-1.5" tone="gold">
                    Group admin
                  </Chip>
                )}
                {mb.requestMessage && (
                  <span className="block text-[12.5px] text-muted">{mb.requestMessage}</span>
                )}
                {mb.joinedAt && (
                  <span className="block text-[12.5px] text-muted">Joined {formatDate(mb.joinedAt)}</span>
                )}
              </span>
              {canEdit && (
                <Actions>
                  {mb.status === 'PENDING' && (
                    <>
                      <Button
                        size="xs"
                        loading={busy === `a${mb.id}`}
                        onClick={() =>
                          void run(
                            `a${mb.id}`,
                            () => groupsService.approveMember(gid, mb.id, mb.version),
                            'Request approved',
                          )
                        }
                      >
                        Approve
                      </Button>
                      <Button
                        size="xs"
                        variant="danger-soft"
                        loading={busy === `r${mb.id}`}
                        onClick={() =>
                          void run(
                            `r${mb.id}`,
                            () => groupsService.rejectMember(gid, mb.id, mb.version),
                            'Request declined',
                          )
                        }
                      >
                        Decline
                      </Button>
                    </>
                  )}
                  {mb.status === 'ACTIVE' && (
                    <>
                      <Button
                        size="xs"
                        variant="ghost"
                        loading={busy === `role${mb.id}`}
                        onClick={() =>
                          void run(
                            `role${mb.id}`,
                            () =>
                              groupsService.setRole(
                                gid,
                                mb.id,
                                mb.version,
                                mb.role === 'ADMIN' ? 'MEMBER' : 'ADMIN',
                              ),
                            'Role changed',
                          )
                        }
                      >
                        {mb.role === 'ADMIN' ? 'Make member' : 'Make group admin'}
                      </Button>
                      <Button
                        size="xs"
                        variant="danger-soft"
                        onClick={() =>
                          setAsk({
                            title: `Remove ${mb.displayName}`,
                            description: 'They are told and can ask to join again.',
                            confirm: 'Remove',
                            onConfirm: reason =>
                              run(
                                `x${mb.id}`,
                                () => groupsService.removeMember(gid, mb.id, mb.version, reason),
                                'Member removed',
                              ),
                          })
                        }
                      >
                        Remove
                      </Button>
                    </>
                  )}
                </Actions>
              )}
            </li>
          ))}
        </ul>
        {load.data && (
          <Pager page={load.data.page} limit={load.data.limit} total={load.data.total} onPage={setPage} />
        )}
      </ListState>
      <ReasonDialog ask={ask} onClose={() => setAsk(null)} />
    </Drawer>
  );
}

// ---------------------------------------------------------------- lost and found

const LF_STATUSES: LostFoundStatus[] = [
  'OPEN',
  'CLAIM_PENDING',
  'CLAIM_ACCEPTED',
  'RETURNED',
  'CLOSED',
  'EXPIRED',
  'HIDDEN',
  'REMOVED',
];
const LF_LIVE = ['OPEN', 'CLAIM_PENDING', 'CLAIM_ACCEPTED'];

/**
 * When the committee may mark an item returned: after an accepted claim, a found item held at the desk (open or with a
 * claim waiting), or any open found item (the hand-over happened at the desk or in person).
 */
export function canMarkReturned(i: Pick<LostFoundItem, 'kind' | 'status' | 'heldAtDesk'>): boolean {
  if (i.status === 'CLAIM_ACCEPTED') return true;
  if (i.kind !== 'FOUND') return false;
  if (i.status === 'OPEN') return true;
  return i.heldAtDesk && i.status === 'CLAIM_PENDING';
}

export function LostFoundAdminScreen() {
  const [kind, setKind] = useState('');
  const [status, setStatus] = useState('');
  const [category, setCategory] = useState('');
  const [held, setHeld] = useState(false);
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [tick, setTick] = useState(0);
  const [open, setOpen] = useQueryId('open');
  const refresh = useCallback(() => setTick(t => t + 1), []);
  const query = {
    kind: (kind || undefined) as LostFoundKind | undefined,
    status: (status || undefined) as LostFoundStatus | undefined,
    category: (category || undefined) as LostFoundItem['category'] | undefined,
    heldAtDesk: held || undefined,
    q: q.trim().length >= 2 ? q.trim() : undefined,
    page,
    limit: 20,
  };
  const load = useLoad(() => lostFoundService.list(query), JSON.stringify(query) + tick);
  const detail = useLoad(
    () => (open ? lostFoundService.get(open) : Promise.resolve(null)),
    `${open}-${tick}`,
  );
  const m = useModeration('lost-found', refresh);
  const canEdit = m.can(COMMUNITY_PERMS.postsEdit);
  const markReturned = (i: LostFoundItem) =>
    m.setAsk({
      title: `Mark "${i.title}" as returned`,
      description: 'Use this when the owner has the item back.',
      confirm: 'Mark returned',
      label: 'Who collected it? (optional)',
      minLength: 0,
      maxLength: 200,
      danger: false,
      onConfirm: note =>
        m.run(
          `${i.id}-returned`,
          () => lostFoundService.returned(i.id, i.version, note || undefined),
          'Marked returned',
        ),
    });
  const row = (i: LostFoundItem) => {
    const own = i.reporter.isMe;
    const canReturn = canEdit && canMarkReturned(i);
    const canClose = i.heldAtDesk && canEdit && LF_LIVE.includes(i.status);
    // the reporter keeps Mark returned and Close; the own-content note covers only Hide and Remove (BR-26-23)
    if (own && !canReturn && !canClose) return <OwnContentNote />;
    return (
      <>
        <Actions>
          {canReturn && (
            <Button size="xs" loading={m.busy === `${i.id}-returned`} onClick={() => markReturned(i)}>
              Mark returned
            </Button>
          )}
          {canClose && (
            <Button
              size="xs"
              variant="ghost"
              loading={m.busy === `${i.id}-close`}
              onClick={() =>
                void m.run(`${i.id}-close`, () => lostFoundService.close(i.id, i.version), 'Item closed')
              }
            >
              Close
            </Button>
          )}
          {!own && m.hideRestoreRemove(i.id, i.status, LF_LIVE.includes(i.status))}
        </Actions>
        {own && <OwnContentNote moderationOnly className="mt-1.5" />}
      </>
    );
  };
  const reset = (set: (v: string) => void) => (v: string) => {
    set(v);
    setPage(1);
  };
  return (
    <AdminCommunityFrame section="lostFound">
      <Card>
        <Filters>
          <Input label="Search" type="search" value={q} onChange={e => reset(setQ)(e.target.value)} />
          <Select
            label="Lost or found"
            value={kind}
            onChange={e => reset(setKind)(e.target.value)}
            options={opts(['LOST', 'FOUND'], 'Both')}
          />
          <Select
            label="Status"
            value={status}
            onChange={e => reset(setStatus)(e.target.value)}
            options={opts(LF_STATUSES, 'Open items')}
          />
          <Select
            label="Category"
            value={category}
            onChange={e => reset(setCategory)(e.target.value)}
            options={opts(LOST_FOUND_CATEGORIES, 'All categories')}
          />
        </Filters>
        <div className="mb-3">
          <Checkbox
            label="Held at desk"
            checked={held}
            onChange={e => {
              setHeld(e.target.checked);
              setPage(1);
            }}
          />
        </div>
        <ListState
          error={load.error}
          loading={load.loading}
          empty={(load.data?.items.length ?? 0) === 0 && 'No items match.'}
          onRetry={load.reload}
        >
          <Table
            caption="Lost and found"
            head={['Item', 'Kind', 'Reported by', 'Where', 'Date', 'Status', '']}
          >
            {(load.data?.items ?? []).map(i => (
              <tr key={i.id} data-testid={`lf-row-${i.id}`}>
                <Td>
                  <button
                    type="button"
                    className="text-left font-semibold hover:underline"
                    onClick={() => setOpen(i.id)}
                  >
                    {i.title}
                  </button>
                  <span className="block text-[12.5px] text-muted">{words(i.category)}</span>
                </Td>
                <Td>{i.kind === 'LOST' ? 'Lost' : 'Found'}</Td>
                <Td>{[i.reporter.displayName, i.reporter.unitLabel].filter(Boolean).join(', ')}</Td>
                <Td>
                  {i.locationName ?? i.locationText ?? '-'}
                  {i.heldAtDesk && (
                    <Chip className="ml-1.5" tone="info">
                      At desk
                    </Chip>
                  )}
                </Td>
                <Td className="whitespace-nowrap">{formatDate(i.happenedOn)}</Td>
                <Td>
                  <StatusChip status={i.status} />
                </Td>
                <Td>{row(i)}</Td>
              </tr>
            ))}
          </Table>
          {load.data && (
            <Pager page={load.data.page} limit={load.data.limit} total={load.data.total} onPage={setPage} />
          )}
        </ListState>
      </Card>
      {m.dialog}
      <Drawer
        open={open !== null}
        onClose={() => setOpen(null)}
        title={detail.data?.title ?? 'Item'}
        size={640}
      >
        <ListState error={detail.error} loading={detail.loading} empty={false} onRetry={detail.reload}>
          {detail.data && (
            <div data-testid="lf-drawer">
              <div className="mb-2 flex flex-wrap gap-1.5">
                <StatusChip status={detail.data.status} />
                <Chip>{detail.data.kind === 'LOST' ? 'Lost' : 'Found'}</Chip>
                {detail.data.heldAtDesk && <Chip tone="info">Held at desk</Chip>}
              </div>
              <p className="text-[13px] text-muted">
                {[detail.data.reporter.displayName, detail.data.reporter.unitLabel]
                  .filter(Boolean)
                  .join(', ')}{' '}
                · {formatDate(detail.data.happenedOn)}
              </p>
              {detail.data.description && (
                <p className="mt-2 whitespace-pre-wrap text-[14px]">{detail.data.description}</p>
              )}
              {detail.data.verificationNote && (
                <p className="mt-2 text-[13px]">Private detail to check: {detail.data.verificationNote}</p>
              )}
              {detail.data.counterparty && (
                <p className="mt-2 text-[13px]">
                  Claim by{' '}
                  {[detail.data.counterparty.displayName, detail.data.counterparty.unitLabel]
                    .filter(Boolean)
                    .join(', ')}
                  {detail.data.claimMessage ? `: ${detail.data.claimMessage}` : ''}
                </p>
              )}
              {detail.data.photos.length > 0 && (
                <div className="mt-3">
                  <PhotoGrid photos={detail.data.photos} alt={detail.data.title} />
                </div>
              )}
              <p className="mt-2 text-[12.5px] text-muted">Expires {formatDateTime(detail.data.expiresAt)}</p>
              <div className="mt-4">{row(detail.data)}</div>
            </div>
          )}
        </ListState>
      </Drawer>
    </AdminCommunityFrame>
  );
}
