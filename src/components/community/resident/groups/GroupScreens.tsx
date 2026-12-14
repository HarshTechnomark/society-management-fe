'use client';
/**
 * Part c: Groups (spec 11.5, US-26-11, BR-26-5, 49 to 54, 6.6). Directory (Discover / My groups, category, search)
 * with Open / Closed badges; detail with About, Members, Posts (part a `PostFeed` through `GroupFeedSlot`) and Events
 * tabs; Join, Request to join (CLOSED, optional message), Pending (cancel), Leave and the mute switch; group admin
 * tools: pending requests (Approve / Reject), Make admin, Remove member, Edit, Archive; create form ("Sent to the
 * committee for approval" in APPROVAL mode).
 */
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Empty, PageError, Skeleton } from '@/components/resident/states/States';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { Switch } from '@/components/ui/Switch';
import { Textarea } from '@/components/ui/Textarea';
import { useToast } from '@/components/ui/Toast';
import { useLoad } from '@/hooks/useLoad';
import { useT, type MessageKey } from '@/lib/i18n';
import { residentHref } from '@/lib/resident/routes';
import { eventsService } from '@/services/community/events.service';
import { groupsService } from '@/services/community/groups.service';
import {
  GROUP_CATEGORIES,
  type Group,
  type GroupCategory,
  type GroupListQuery,
  type GroupMember,
  type JoinPolicy,
} from '@/types/community';
import { ResidentCommunityFrame } from '../ResidentCommunityFrame';
import { CreateLink, RowCard } from '../Placeholder';
import { formatDateTime } from '../../format';
import { useCommunityAccess, useCommunityConfig } from '../../hooks';
import {
  CardList,
  ConfirmDialog,
  ErrorLine,
  FilterTabs,
  TextDialog,
  useCommunityAction,
  useLoadedItem,
} from '../../shared/ActionKit';
import { StatusChip } from '../../shared/Chips';
import { GroupFeedSlot } from './GroupFeedSlot';

type DirTab = 'DISCOVER' | 'MINE';
type DetailTab = 'about' | 'members' | 'feed' | 'events';

// ---------------------------------------------------------------- directory

export function GroupsScreen() {
  const { t } = useT();
  const { config } = useCommunityConfig();
  const [tab, setTab] = useState<DirTab>('DISCOVER');
  const [category, setCategory] = useState<GroupCategory | ''>('');
  const [search, setSearch] = useState('');
  const q = search.trim();
  const query: GroupListQuery = {
    ...(tab === 'MINE' ? { mine: true } : {}),
    ...(category ? { category } : {}),
    ...(q.length >= 2 ? { q: q.slice(0, 60) } : {}),
  };
  return (
    <ResidentCommunityFrame
      area="groups"
      lead={t('community.groups.lead')}
      actions={
        config?.canCreateGroups ? (
          <CreateLink
            href="/community/groups/new"
            label={config.groupsNeedApproval ? t('community.grp.propose') : t('community.groups.create')}
          />
        ) : null
      }
    >
      <div className="flex flex-col gap-3">
        <FilterTabs
          tabs={[
            { key: 'DISCOVER', label: t('community.grp.tab.discover') },
            { key: 'MINE', label: t('community.grp.tab.mine') },
          ]}
          value={tab}
          onChange={setTab}
          label={t('community.grp.filters')}
        />
        <div className="grid gap-x-3 min-[700px]:grid-cols-2">
          <Input
            label={t('community.c.search')}
            type="search"
            value={search}
            maxLength={60}
            onChange={e => setSearch(e.target.value)}
          />
          <Select
            label={t('community.c.category')}
            value={category}
            onChange={e => setCategory(e.target.value as GroupCategory | '')}
            options={[
              { value: '', label: t('community.c.allCategories') },
              ...GROUP_CATEGORIES.map(c => ({ value: c, label: t(`community.grp.cat.${c}` as MessageKey) })),
            ]}
          />
        </div>
        <CardList
          grid
          load={() => groupsService.list(query)}
          loadKey={JSON.stringify(query)}
          empty={tab === 'MINE' ? t('community.grp.emptyMine') : t('community.groups.empty')}
          render={g => <GroupCard group={g} />}
        />
      </div>
    </ResidentCommunityFrame>
  );
}

function PolicyChip({ policy }: { policy: JoinPolicy }) {
  const { t } = useT();
  return (
    <Chip tone={policy === 'OPEN' ? 'ok' : 'neutral'}>
      {t(policy === 'OPEN' ? 'community.grp.open' : 'community.grp.closed')}
    </Chip>
  );
}

export function GroupCard({ group: g }: { group: Group }) {
  const { t } = useT();
  const m = g.myMembership;
  return (
    <Link
      href={residentHref(`/community/groups/${g.id}`)}
      className="glass flex h-full flex-col gap-1.5 p-4 hover:bg-white/80 focus-visible:outline-2"
      data-testid="group-card"
    >
      <span className="flex flex-wrap items-center gap-1.5">
        <Chip tone="info">{t(`community.grp.cat.${g.category}` as MessageKey)}</Chip>
        <PolicyChip policy={g.joinPolicy} />
        {g.status !== 'ACTIVE' && <StatusChip status={g.status} />}
      </span>
      <span className="line-clamp-2 text-[15px] font-bold break-words">{g.name}</span>
      <span className="text-[12.5px] text-muted">
        {t('community.groups.members', { count: g.memberCount })}
      </span>
      {m && (m.status === 'ACTIVE' || m.status === 'PENDING') && (
        <span className="text-[12.5px] font-semibold">
          {m.status === 'PENDING'
            ? t('community.grp.pending')
            : m.role === 'ADMIN'
              ? t('community.grp.youAdmin')
              : t('community.grp.youMember')}
        </span>
      )}
    </Link>
  );
}

// ---------------------------------------------------------------- detail

export function GroupDetailScreen({ groupId }: { groupId: number }) {
  const { t } = useT();
  const {
    item: group,
    setItem: setGroup,
    error,
    reload,
  } = useLoadedItem(() => groupsService.get(groupId), groupId);
  return (
    <ResidentCommunityFrame area="groups" title={t('community.groups.detail')} segments={false}>
      {error ? (
        <PageError error={error} onRetry={reload} />
      ) : !group ? (
        <Skeleton lines={6} card />
      ) : (
        <GroupDetail group={group} onChange={setGroup} />
      )}
    </ResidentCommunityFrame>
  );
}

function GroupDetail({ group: g, onChange }: { group: Group; onChange: (g: Group) => void }) {
  const { t } = useT();
  const toast = useToast();
  const { config } = useCommunityConfig();
  const { can } = useCommunityAccess();
  const act = useCommunityAction();
  const [tab, setTab] = useState<DetailTab>('about');
  const [dialog, setDialog] = useState<null | 'request' | 'leave' | 'cancel' | 'archive'>(null);
  const [editing, setEditing] = useState(false);
  const [membersTick, setMembersTick] = useState(0);
  const close = () => setDialog(null);

  const m = g.myMembership;
  const active = m?.status === 'ACTIVE';
  const groupAdmin = active && m?.role === 'ADMIN';
  const manage = groupAdmin || can('community.posts.edit');
  const canArchive = groupAdmin || can('community.posts.delete');
  const live = g.status === 'ACTIVE';
  const canSeeInside = g.joinPolicy === 'OPEN' || active || can('community.posts.view');
  const canJoinState = !m || m.status === 'LEFT' || m.status === 'REJECTED';
  const removed = m?.status === 'REMOVED';

  const refresh = async () => onChange(await groupsService.get(g.id));

  async function join() {
    const r = await act.run(async () => {
      const res = await groupsService.join(g.id);
      await refresh();
      return res;
    });
    if (r) toast.show(t('community.grp.joined'), 'success');
  }

  async function toggleMute(next: boolean) {
    if (!m) return;
    await act.run(async () => {
      const list = await groupsService.members(g.id, { limit: 100 });
      const own = list.items.find(row => row.id === m.id);
      if (!own) throw new Error('membership row not found');
      const row = await groupsService.setMuted(g.id, m.id, own.version, next);
      const muted = row.notifyMuted ?? next;
      onChange({ ...g, myMembership: { ...m, notifyMuted: muted } });
      toast.show(t(muted ? 'community.grp.mutedToast' : 'community.grp.unmutedToast'), 'success');
    });
  }

  if (editing)
    return (
      <GroupForm
        initial={g}
        onCancel={() => setEditing(false)}
        onSaved={next => {
          onChange(next);
          setEditing(false);
          toast.show(t('community.c.saved'), 'success');
        }}
      />
    );

  const tabs: { key: DetailTab; label: string }[] = [
    { key: 'about', label: t('community.grp.tab.about') },
    { key: 'members', label: t('community.grp.tab.members') },
    { key: 'feed', label: t('community.grp.tab.feed') },
    { key: 'events', label: t('community.grp.tab.events') },
  ];

  return (
    <div className="flex flex-col gap-4">
      <article className="glass flex flex-col gap-3 p-5" data-testid="group-detail">
        <div className="flex flex-wrap items-center gap-1.5">
          <Chip tone="info">{t(`community.grp.cat.${g.category}` as MessageKey)}</Chip>
          <PolicyChip policy={g.joinPolicy} />
          {g.status !== 'ACTIVE' && <StatusChip status={g.status} />}
        </div>
        <h2 className="text-[22px] font-bold break-words">{g.name}</h2>
        <p className="text-[13.5px] text-muted">{t('community.groups.members', { count: g.memberCount })}</p>
        {g.status === 'PENDING_REVIEW' && <Alert tone="warn">{t('community.grp.heldCreated')}</Alert>}
        {g.status === 'REJECTED' && (
          <Alert tone="bad">
            {g.reviewNote
              ? t('community.grp.rejectedNote', { note: g.reviewNote })
              : t('community.grp.rejected')}
          </Alert>
        )}
        {g.status === 'ARCHIVED' && <Alert tone="info">{t('community.grp.archived')}</Alert>}
        <ErrorLine error={act.error} />
        <div className="flex flex-wrap items-center gap-2" data-testid="group-membership">
          {live && canJoinState && g.joinPolicy === 'OPEN' && (
            <Button loading={act.busy} disabled={!config?.canWrite} onClick={() => void join()}>
              {t('community.grp.join')}
            </Button>
          )}
          {/* a removed member asks again in either policy: the API makes the request PENDING (README D20) */}
          {live && (removed || (canJoinState && g.joinPolicy === 'CLOSED')) && (
            <Button disabled={!config?.canWrite} onClick={() => setDialog('request')}>
              {t('community.grp.requestJoin')}
            </Button>
          )}
          {removed && g.joinPolicy === 'OPEN' && (
            <p className="text-[13.5px] text-muted">{t('community.grp.removedNote')}</p>
          )}
          {m?.status === 'PENDING' && (
            <>
              <Chip tone="warn">{t('community.grp.pending')}</Chip>
              <Button size="sm" variant="ghost" onClick={() => setDialog('cancel')}>
                {t('community.grp.cancelRequest')}
              </Button>
            </>
          )}
          {active && (
            <>
              <Chip tone="ok">{groupAdmin ? t('community.grp.youAdmin') : t('community.grp.youMember')}</Chip>
              <Button size="sm" variant="ghost" onClick={() => setDialog('leave')}>
                {t('community.grp.leave')}
              </Button>
            </>
          )}
        </div>
        {active && m && (
          <div className="flex items-center justify-between gap-3 border-t border-[rgba(20,35,44,0.08)] pt-3">
            <span className="flex flex-col">
              <span className="text-[14px]">{t('community.grp.mute')}</span>
              <span className="text-[12.5px] text-muted" data-testid="group-mute-state">
                {t(m.notifyMuted ? 'community.grp.mutedState' : 'community.grp.unmutedState')}
              </span>
            </span>
            <Switch
              checked={m.notifyMuted}
              disabled={act.busy}
              onChange={next => void toggleMute(next)}
              label={t('community.grp.mute')}
            />
          </div>
        )}
        {(manage || canArchive) && live && (
          <div
            className="flex flex-wrap gap-2 border-t border-[rgba(20,35,44,0.08)] pt-3"
            data-testid="group-admin"
          >
            {manage && (
              <Button size="sm" variant="glass" onClick={() => setEditing(true)}>
                {t('community.c.edit')}
              </Button>
            )}
            {canArchive && (
              <Button size="sm" variant="danger-soft" onClick={() => setDialog('archive')}>
                {t('community.grp.archive')}
              </Button>
            )}
          </div>
        )}
      </article>

      <FilterTabs tabs={tabs} value={tab} onChange={setTab} label={t('community.grp.sections')} />

      {tab === 'about' && (
        <section className="glass p-5" data-testid="group-about">
          <p className="text-[15px] break-words whitespace-pre-line">
            {g.description || t('community.grp.noDescription')}
          </p>
          <p className="mt-3 text-[12.5px] text-muted">
            {t(g.joinPolicy === 'OPEN' ? 'community.grp.openHint' : 'community.grp.closedHint')}
          </p>
        </section>
      )}
      {tab === 'members' &&
        (canSeeInside ? (
          <MembersPanel
            group={g}
            manage={manage && live}
            tick={membersTick}
            onChanged={() => void refresh()}
          />
        ) : (
          <Empty title={t('community.grp.joinToSee')} />
        ))}
      {tab === 'feed' &&
        (canSeeInside ? (
          <GroupFeedSlot groupId={g.id} group={g} />
        ) : (
          <Empty title={t('community.grp.joinToSee')} />
        ))}
      {tab === 'events' && <GroupEvents group={g} canCreate={groupAdmin && !!config?.canCreateEvents} />}

      <TextDialog
        open={dialog === 'request'}
        title={t('community.grp.requestJoin')}
        description={t('community.grp.requestLead')}
        label={t('community.grp.requestMessage')}
        max={200}
        confirmLabel={t('community.grp.sendRequest')}
        onSubmit={async message => {
          await groupsService.join(g.id, message ? { message } : {});
          await refresh();
          toast.show(t('community.grp.requestSent'), 'success');
        }}
        onClose={close}
      />
      <ConfirmDialog
        open={dialog === 'leave'}
        title={t('community.grp.leaveQ')}
        text={g.joinPolicy === 'CLOSED' ? t('community.grp.leaveClosedText') : undefined}
        confirmLabel={t('community.grp.leave')}
        danger
        onConfirm={async () => {
          await groupsService.leave(g.id);
          await refresh();
          setMembersTick(x => x + 1);
        }}
        onClose={close}
      />
      <ConfirmDialog
        open={dialog === 'cancel'}
        title={t('community.grp.cancelRequestQ')}
        confirmLabel={t('community.grp.cancelRequest')}
        onConfirm={async () => {
          await groupsService.leave(g.id);
          await refresh();
        }}
        onClose={close}
      />
      <ConfirmDialog
        open={dialog === 'archive'}
        danger
        title={t('community.grp.archiveQ')}
        text={t('community.grp.archiveText')}
        confirmLabel={t('community.grp.archive')}
        onConfirm={async () => onChange(await groupsService.archive(g.id, g.version))}
        onClose={close}
      />
    </div>
  );
}

/** Members (names and flat labels) and, for group admins, pending requests and member tools. */
function MembersPanel({
  group: g,
  manage,
  tick,
  onChanged,
}: {
  group: Group;
  manage: boolean;
  tick: number;
  onChanged: () => void;
}) {
  const { t } = useT();
  const toast = useToast();
  const act = useCommunityAction();
  const key = `${g.id}:${tick}`;
  const members = useLoad(() => groupsService.members(g.id, { limit: 100 }), key);
  const pending = useLoad(
    () => (manage ? groupsService.members(g.id, { status: 'PENDING', limit: 100 }) : Promise.resolve(null)),
    `${key}:${manage}`,
  );
  const [target, setTarget] = useState<{ kind: 'reject' | 'remove'; member: GroupMember } | null>(null);
  const done = (msg: string) => {
    toast.show(msg, 'success');
    members.reload();
    pending.reload();
    onChanged();
  };

  async function approve(row: GroupMember) {
    const r = await act.run(() => groupsService.approveMember(g.id, row.id, row.version));
    if (r) done(t('community.grp.approved'));
  }
  async function setRole(row: GroupMember) {
    const role = row.role === 'ADMIN' ? 'MEMBER' : 'ADMIN';
    const r = await act.run(() => groupsService.setRole(g.id, row.id, row.version, role));
    if (r) done(t('community.c.saved'));
  }

  const pendingRows = pending.data?.items ?? [];
  return (
    <div className="flex flex-col gap-4">
      <ErrorLine error={act.error} />
      {manage && pendingRows.length > 0 && (
        <section className="glass flex flex-col gap-2 p-5" data-testid="group-pending">
          <h3 className="text-[15px] font-bold">
            {t('community.grp.pendingRequests', { count: pendingRows.length })}
          </h3>
          <ul className="flex flex-col divide-y divide-[rgba(20,35,44,0.08)]">
            {pendingRows.map(row => (
              <li key={row.id} className="flex flex-wrap items-start justify-between gap-2 py-2.5">
                <span className="min-w-0">
                  <span className="block font-semibold">{memberName(row)}</span>
                  {row.requestMessage && (
                    <span className="block text-[13px] break-words text-muted">“{row.requestMessage}”</span>
                  )}
                </span>
                <span className="flex gap-2">
                  <Button size="sm" disabled={act.busy} onClick={() => void approve(row)}>
                    {t('community.grp.approve')}
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => setTarget({ kind: 'reject', member: row })}
                  >
                    {t('community.grp.reject')}
                  </Button>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
      <section className="glass p-5" data-testid="group-members">
        {members.error ? (
          <PageError error={members.error} onRetry={members.reload} />
        ) : !members.data ? (
          <Skeleton lines={4} />
        ) : members.data.items.length === 0 ? (
          <p className="text-[14px] text-muted">{t('community.grp.noMembers')}</p>
        ) : (
          <ul className="flex flex-col divide-y divide-[rgba(20,35,44,0.08)]">
            {members.data.items.map(row => (
              <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                <span className="flex min-w-0 items-center gap-2">
                  <span className="truncate font-semibold">{memberName(row)}</span>
                  {row.role === 'ADMIN' && <Chip tone="gold">{t('community.grp.admin')}</Chip>}
                </span>
                {manage && row.notifyMuted === null && (
                  <span className="flex gap-2">
                    <Button size="xs" variant="glass" disabled={act.busy} onClick={() => void setRole(row)}>
                      {row.role === 'ADMIN' ? t('community.grp.removeAdmin') : t('community.grp.makeAdmin')}
                    </Button>
                    <Button
                      size="xs"
                      variant="danger-soft"
                      onClick={() => setTarget({ kind: 'remove', member: row })}
                    >
                      {t('community.grp.remove')}
                    </Button>
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
      <TextDialog
        open={target?.kind === 'reject'}
        title={t('community.grp.rejectQ', { name: target ? memberName(target.member) : '' })}
        label={t('community.c.noteOptional')}
        max={200}
        confirmLabel={t('community.grp.reject')}
        onSubmit={async note => {
          if (!target) return;
          await groupsService.rejectMember(g.id, target.member.id, target.member.version, note || undefined);
          done(t('community.grp.rejectedDone'));
        }}
        onClose={() => setTarget(null)}
      />
      <TextDialog
        open={target?.kind === 'remove'}
        title={t('community.grp.removeQ', { name: target ? memberName(target.member) : '' })}
        label={t('community.grp.removeReason')}
        min={5}
        max={200}
        confirmLabel={t('community.grp.remove')}
        onSubmit={async reason => {
          if (!target) return;
          await groupsService.removeMember(g.id, target.member.id, target.member.version, reason);
          done(t('community.grp.removedDone'));
        }}
        onClose={() => setTarget(null)}
      />
    </div>
  );
}

const memberName = (m: GroupMember) => [m.displayName, m.unitLabel].filter(Boolean).join(', ');

/** Events of this group (audience GROUP) through the events service. */
function GroupEvents({ group: g, canCreate }: { group: Group; canCreate: boolean }) {
  const { t } = useT();
  return (
    <div className="flex flex-col gap-3" data-testid="group-events">
      {canCreate && g.status === 'ACTIVE' && (
        <div>
          <CreateLink href={`/community/events/new?groupId=${g.id}`} label={t('community.grp.createEvent')} />
        </div>
      )}
      <CardList
        load={() => eventsService.list({ groupId: g.id })}
        loadKey={g.id}
        empty={t('community.grp.noEvents')}
        render={e => (
          <RowCard
            href={residentHref(`/community/events/${e.id}`)}
            title={e.title}
            status={e.status === 'PUBLISHED' ? undefined : e.status}
            meta={formatDateTime(e.startAt)}
          />
        )}
      />
    </div>
  );
}

// ---------------------------------------------------------------- create / edit

export function GroupNewScreen() {
  const { t } = useT();
  const router = useRouter();
  const { config } = useCommunityConfig();
  const [held, setHeld] = useState<Group | null>(null);
  const title = config?.groupsNeedApproval ? t('community.grp.propose') : t('community.groups.create');
  return (
    <ResidentCommunityFrame area="groups" title={title} segments={false}>
      {held ? (
        <div className="glass flex flex-col items-start gap-3 p-5" data-testid="group-held">
          <Alert tone="warn">{t('community.grp.heldCreated')}</Alert>
          <Link href={residentHref(`/community/groups/${held.id}`)} className="font-semibold underline">
            {t('community.grp.openGroup')}
          </Link>
        </div>
      ) : config && !config.canCreateGroups ? (
        <Empty title={t('community.grp.cannotCreate')} />
      ) : (
        <GroupForm
          onCancel={() => router.push(residentHref('/community/groups'))}
          onSaved={g =>
            g.status === 'PENDING_REVIEW'
              ? setHeld(g)
              : router.push(residentHref(`/community/groups/${g.id}`))
          }
        />
      )}
    </ResidentCommunityFrame>
  );
}

export function GroupForm({
  initial,
  onSaved,
  onCancel,
}: {
  initial?: Group;
  onSaved: (g: Group) => void;
  onCancel: () => void;
}) {
  const { t } = useT();
  const { config } = useCommunityConfig();
  const act = useCommunityAction();
  const [name, setName] = useState(initial?.name ?? '');
  const [description, setDescription] = useState(initial?.description ?? '');
  const [category, setCategory] = useState<GroupCategory>(initial?.category ?? 'HOBBY');
  const [policy, setPolicy] = useState<JoinPolicy>(initial?.joinPolicy ?? 'OPEN');
  const [nameError, setNameError] = useState<string | null>(null);

  async function submit() {
    const len = name.trim().length;
    if (len < 3 || len > 60) {
      setNameError(t('community.c.lengthHint', { min: 3, max: 60 }));
      return;
    }
    setNameError(null);
    const body = { name: name.trim(), description: description.trim(), category, joinPolicy: policy };
    const saved = await act.run(() =>
      initial
        ? groupsService.update(initial.id, { ...body, version: initial.version })
        : groupsService.create(body),
    );
    if (saved) onSaved(saved);
  }

  return (
    <form
      className="glass flex max-w-[640px] flex-col gap-1 p-5"
      data-testid="group-form"
      noValidate
      onSubmit={e => {
        e.preventDefault();
        void submit();
      }}
    >
      <ErrorLine error={act.error} />
      {!initial && config?.groupsNeedApproval && <Alert tone="info">{t('community.grp.approvalNote')}</Alert>}
      <Input
        label={t('community.grp.name')}
        required
        value={name}
        maxLength={60}
        error={nameError}
        onChange={e => setName(e.target.value)}
      />
      <Textarea
        label={t('community.c.description')}
        value={description}
        maxLength={500}
        rows={4}
        hint={t('community.c.maxHint', { max: 500 })}
        onChange={e => setDescription(e.target.value)}
      />
      <Select
        label={t('community.c.category')}
        value={category}
        onChange={e => setCategory(e.target.value as GroupCategory)}
        options={GROUP_CATEGORIES.map(c => ({ value: c, label: t(`community.grp.cat.${c}` as MessageKey) }))}
      />
      <fieldset className="mb-4">
        <legend className="mb-2 text-[13px] font-semibold">{t('community.grp.policy')}</legend>
        <FilterTabs
          tabs={[
            { key: 'OPEN' as const, label: t('community.grp.open') },
            { key: 'CLOSED' as const, label: t('community.grp.closed') },
          ]}
          value={policy}
          onChange={setPolicy}
          label={t('community.grp.policy')}
        />
        <p className="mt-2 text-[12.5px] text-muted">
          {t(policy === 'OPEN' ? 'community.grp.openHint' : 'community.grp.closedHint')}
        </p>
      </fieldset>
      <div className="mt-2 flex flex-wrap justify-end gap-2">
        <Button variant="ghost" onClick={onCancel}>
          {t('community.action.cancel')}
        </Button>
        <Button type="submit" loading={act.busy}>
          {initial
            ? t('community.c.save')
            : config?.groupsNeedApproval
              ? t('community.grp.sendForApproval')
              : t('community.groups.create')}
        </Button>
      </div>
    </form>
  );
}
