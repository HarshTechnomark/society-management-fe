'use client';
/**
 * Spec 11.10 Admin › Community › Events: list and calendar toggle over `view ALL` (drafts and proposals included),
 * filters status and category, "New event" (`community.events.create`), Approve / Reject for proposals
 * (`community.events.edit`), Publish, Edit, Cancel (reason), Delete draft (`community.events.delete`). The drawer
 * (`?open=<id>&tab=attendees|photos`) has the tabs Details, Attendees (RSVP summary, table with status, heads, fee
 * state, flat and Cancel RSVP) and Photos (gallery posts with Hide / Remove).
 */
import { useSearchParams } from 'next/navigation';
import { useCallback, useState, type ReactNode } from 'react';
import { Card } from '@/components/common/PageHead';
import { Segments } from '@/components/residents/common';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Drawer } from '@/components/ui/Drawer';
import { Select } from '@/components/ui/Select';
import { useLoad } from '@/hooks/useLoad';
import { eventsService } from '@/services/community/events.service';
import {
  EVENT_CATEGORIES,
  EVENT_STATUSES,
  type CommunityEvent,
  type EventCategory,
  type EventListQuery,
  type EventStatus,
  type RsvpStatus,
} from '@/types/community';
import { formatDateTime, rupees, SOCIETY_TZ } from '../format';
import { useCommunityAccess } from '../hooks';
import { COMMUNITY_PERMS } from '../keys';
import { StatusChip } from '../shared/Chips';
import { PhotoGrid } from '../shared/Photos';
import { AdminCommunityFrame } from './AdminCommunityFrame';
import { EVENT_CATEGORY_LABEL, EventFormDrawer } from './EventForm';
import { usePostActions } from './PostsAdminScreen';
import {
  Filters,
  ListState,
  Pager,
  ReasonDialog,
  Table,
  Td,
  useQueryId,
  useRunner,
  type ReasonAsk,
} from './shared';

const STATUS_LABEL: Record<EventStatus, string> = {
  DRAFT: 'Draft',
  PENDING_REVIEW: 'Waiting for approval',
  PUBLISHED: 'Published',
  COMPLETED: 'Completed',
  CANCELLED: 'Cancelled',
};
type View = 'list' | 'calendar';
type DrawerTab = 'details' | 'attendees' | 'photos';

const venueText = (e: CommunityEvent) =>
  e.venue.amenityName ?? e.venue.locationName ?? e.venue.venueText ?? '-';

/** `YYYY-MM` of a date in society time. */
const monthOf = (d: Date) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: SOCIETY_TZ, year: 'numeric', month: '2-digit' }).format(d);
const dayOf = (iso: string) =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone: SOCIETY_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(iso));

/** Event actions by permission and status; shared by the table and the drawer. */
function useEventActions(
  onDone: () => void,
  onEdit: (e: CommunityEvent) => void,
  /** After a delete (the drawer closes instead of reloading a gone event). Default `onDone`. */
  onDeleted?: () => void,
) {
  const { can } = useCommunityAccess();
  const { busy: runBusy, run } = useRunner(onDone);
  const del = useRunner(onDeleted ?? onDone);
  const busy = runBusy ?? del.busy;
  const [ask, setAsk] = useState<ReasonAsk | null>(null);
  const canCreate = can(COMMUNITY_PERMS.eventsCreate);
  const canEdit = can(COMMUNITY_PERMS.eventsEdit);
  const canDelete = can(COMMUNITY_PERMS.eventsDelete);
  const buttons = (e: CommunityEvent) => {
    const k = (a: string) => busy === `${e.id}-${a}`;
    return (
      <span className="flex flex-wrap gap-1.5">
        {e.status === 'PENDING_REVIEW' && canEdit && (
          <>
            <Button
              size="xs"
              loading={k('approve')}
              onClick={() =>
                void run(`${e.id}-approve`, () => eventsService.approve(e.id, e.version), 'Event approved')
              }
            >
              Approve
            </Button>
            <Button
              size="xs"
              variant="danger-soft"
              onClick={() =>
                setAsk({
                  title: `Reject "${e.title}"`,
                  description: 'The organiser sees your note.',
                  confirm: 'Reject',
                  onConfirm: note =>
                    run(
                      `${e.id}-reject`,
                      () => eventsService.reject(e.id, e.version, note),
                      'Event rejected',
                    ),
                })
              }
            >
              Reject
            </Button>
          </>
        )}
        {e.status === 'DRAFT' && canCreate && (
          <Button
            size="xs"
            loading={k('publish')}
            onClick={() =>
              void run(`${e.id}-publish`, () => eventsService.publish(e.id, e.version), 'Event published')
            }
          >
            Publish
          </Button>
        )}
        {(e.status === 'DRAFT' || e.status === 'PUBLISHED') && (canCreate || canEdit) && (
          <Button size="xs" variant="glass" onClick={() => onEdit(e)}>
            Edit
          </Button>
        )}
        {(e.status === 'PUBLISHED' || e.status === 'PENDING_REVIEW') && canEdit && (
          <Button
            size="xs"
            variant="danger-soft"
            onClick={() =>
              setAsk({
                title: `Cancel "${e.title}"`,
                description: 'Everyone who replied is told. Fees billed are reversed.',
                confirm: 'Cancel event',
                onConfirm: reason =>
                  run(
                    `${e.id}-cancel`,
                    () => eventsService.cancel(e.id, e.version, reason),
                    'Event cancelled',
                  ),
              })
            }
          >
            Cancel
          </Button>
        )}
        {e.status === 'DRAFT' && canDelete && (
          <Button
            size="xs"
            variant="danger-soft"
            loading={k('delete')}
            onClick={() => void del.run(`${e.id}-delete`, () => eventsService.remove(e.id), 'Draft deleted')}
          >
            Delete
          </Button>
        )}
      </span>
    );
  };
  return { buttons, dialog: <ReasonDialog ask={ask} onClose={() => setAsk(null)} />, canCreate };
}

export function EventsAdminScreen() {
  const [view, setView] = useState<View>('list');
  const [status, setStatus] = useState('');
  const [category, setCategory] = useState('');
  const [page, setPage] = useState(1);
  const [month, setMonth] = useState(() => monthOf(new Date()));
  const [tick, setTick] = useState(0);
  const [editing, setEditing] = useState<{ event: CommunityEvent | null } | null>(null);
  const [open, setOpen] = useState<number | null>(null);
  const [deep, setDeep] = useQueryId('open');
  const tabParam = useSearchParams()?.get('tab');
  const openId = open ?? deep;
  const refresh = useCallback(() => setTick(t => t + 1), []);

  const [y, m] = month.split('-').map(Number) as [number, number];
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const query: EventListQuery = {
    view: 'ALL',
    status: (status || undefined) as EventStatus | undefined,
    category: (category || undefined) as EventCategory | undefined,
    ...(view === 'calendar'
      ? { from: `${month}-01`, to: `${month}-${String(lastDay).padStart(2, '0')}`, limit: 100, page: 1 }
      : { page, limit: 20 }),
    sortBy: 'startAt',
    sortDir: view === 'calendar' ? 'asc' : 'desc',
  };
  const load = useLoad(() => eventsService.list(query), JSON.stringify(query) + tick);
  const items = load.data?.items ?? [];
  const { buttons, dialog, canCreate } = useEventActions(refresh, e => setEditing({ event: e }));

  const shift = (n: number) => {
    const d = new Date(Date.UTC(y, m - 1 + n, 1));
    setMonth(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`);
  };

  return (
    <AdminCommunityFrame
      section="events"
      actions={canCreate && <Button onClick={() => setEditing({ event: null })}>New event</Button>}
    >
      <Card>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <Segments
            label="Events view"
            value={view}
            onChange={setView}
            options={[
              { key: 'list', label: 'List' },
              { key: 'calendar', label: 'Calendar' },
            ]}
          />
          {view === 'calendar' && (
            <span className="flex items-center gap-2 text-[14px] font-semibold">
              <Button size="xs" variant="ghost" aria-label="Previous month" onClick={() => shift(-1)}>
                ‹
              </Button>
              <span data-testid="calendar-month">
                {new Date(Date.UTC(y, m - 1, 15)).toLocaleString('en-IN', { month: 'long', year: 'numeric' })}
              </span>
              <Button size="xs" variant="ghost" aria-label="Next month" onClick={() => shift(1)}>
                ›
              </Button>
            </span>
          )}
        </div>
        <Filters>
          <Select
            label="Status"
            value={status}
            onChange={e => {
              setStatus(e.target.value);
              setPage(1);
            }}
            options={[
              { value: '', label: 'Any status' },
              ...EVENT_STATUSES.map(s => ({ value: s, label: STATUS_LABEL[s] })),
            ]}
          />
          <Select
            label="Category"
            value={category}
            onChange={e => {
              setCategory(e.target.value);
              setPage(1);
            }}
            options={[
              { value: '', label: 'All categories' },
              ...EVENT_CATEGORIES.map(c => ({ value: c, label: EVENT_CATEGORY_LABEL[c] })),
            ]}
          />
        </Filters>
        <ListState
          error={load.error}
          loading={load.loading}
          empty={view === 'list' && items.length === 0 && 'No events match.'}
          onRetry={load.reload}
        >
          {view === 'list' ? (
            <>
              <Table caption="Events" head={['Event', 'Starts', 'Venue', 'Organiser', 'Status', 'Going', '']}>
                {items.map(e => (
                  <tr key={e.id} data-testid={`event-row-${e.id}`}>
                    <Td>
                      <button
                        type="button"
                        className="text-left font-semibold underline-offset-2 hover:underline"
                        onClick={() => setOpen(e.id)}
                      >
                        {e.title}
                      </button>
                      <span className="block text-[12.5px] text-muted">
                        {EVENT_CATEGORY_LABEL[e.category]}
                      </span>
                    </Td>
                    <Td className="whitespace-nowrap">{formatDateTime(e.startAt)}</Td>
                    <Td>{venueText(e)}</Td>
                    <Td>{[e.organiser.displayName, e.organiser.unitLabel].filter(Boolean).join(', ')}</Td>
                    <Td>
                      <StatusChip status={e.status} />
                    </Td>
                    <Td>
                      {e.rsvpSummary?.goingHeads ?? e.confirmedHeadCount}
                      {e.capacity ? ` / ${e.capacity}` : ''}
                    </Td>
                    <Td>{buttons(e)}</Td>
                  </tr>
                ))}
              </Table>
              {load.data && (
                <Pager
                  page={load.data.page}
                  limit={load.data.limit}
                  total={load.data.total}
                  onPage={setPage}
                />
              )}
            </>
          ) : (
            <Calendar month={month} events={items} onOpen={setOpen} />
          )}
        </ListState>
      </Card>
      {dialog}
      <EventDrawer
        id={openId}
        initialTab={tabParam === 'attendees' || tabParam === 'photos' ? tabParam : 'details'}
        tick={tick}
        onClose={() => {
          setOpen(null);
          setDeep(null);
        }}
        onChanged={refresh}
        onEdit={e => setEditing({ event: e })}
      />
      <EventFormDrawer
        open={editing !== null}
        event={editing?.event ?? null}
        onClose={() => setEditing(null)}
        onSaved={() => {
          setEditing(null);
          refresh();
        }}
      />
    </AdminCommunityFrame>
  );
}

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

function Calendar({
  month,
  events,
  onOpen,
}: {
  month: string;
  events: CommunityEvent[];
  onOpen: (id: number) => void;
}) {
  const [y, m] = month.split('-').map(Number) as [number, number];
  const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const lead = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7; // Monday first
  const cells: (number | null)[] = [
    ...Array<null>(lead).fill(null),
    ...Array.from({ length: days }, (_, i) => i + 1),
  ];
  const byDay = new Map<string, CommunityEvent[]>();
  for (const e of events) {
    const k = dayOf(e.startAt);
    byDay.set(k, [...(byDay.get(k) ?? []), e]);
  }
  return (
    <div className="overflow-x-auto" data-testid="events-calendar">
      <div className="grid min-w-[700px] grid-cols-7 gap-1">
        {WEEKDAYS.map(w => (
          <div key={w} className="px-1 text-[12px] font-semibold uppercase text-muted">
            {w}
          </div>
        ))}
        {cells.map((d, i) => {
          const list = d ? (byDay.get(`${month}-${String(d).padStart(2, '0')}`) ?? []) : [];
          return (
            <div key={i} className="min-h-[88px] rounded-[10px] bg-white/40 p-1">
              {d && <span className="text-[12px] text-muted">{d}</span>}
              {list.map(e => (
                <button
                  key={e.id}
                  type="button"
                  onClick={() => onOpen(e.id)}
                  className="mt-0.5 block w-full truncate rounded-[6px] bg-navy/10 px-1 text-left text-[12px] font-semibold hover:bg-navy/20"
                  title={`${e.title} (${STATUS_LABEL[e.status]})`}
                >
                  {e.title}
                </button>
              ))}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function EventDrawer({
  id,
  initialTab,
  tick,
  onClose,
  onChanged,
  onEdit,
}: {
  id: number | null;
  initialTab: DrawerTab;
  tick: number;
  onClose: () => void;
  onChanged: () => void;
  onEdit: (e: CommunityEvent) => void;
}) {
  const [tab, setTab] = useState<DrawerTab>(initialTab);
  const [seen, setSeen] = useState(id);
  if (seen !== id) {
    setSeen(id);
    setTab(initialTab);
  }
  const [own, setOwn] = useState(0);
  const load = useLoad(() => (id ? eventsService.get(id) : Promise.resolve(null)), `${id}-${tick}-${own}`);
  const done = useCallback(() => {
    setOwn(t => t + 1);
    onChanged();
  }, [onChanged]);
  const deleted = useCallback(() => {
    onClose();
    onChanged();
  }, [onClose, onChanged]);
  const { buttons, dialog } = useEventActions(done, onEdit, deleted);
  const e = load.data;
  return (
    <Drawer open={id !== null} onClose={onClose} title={e?.title ?? 'Event'} size={640}>
      <ListState error={load.error} loading={load.loading} empty={false} onRetry={load.reload}>
        {e && (
          <div data-testid="event-drawer">
            <Segments
              label="Event drawer"
              value={tab}
              onChange={setTab}
              options={[
                { key: 'details', label: 'Details' },
                { key: 'attendees', label: 'Attendees' },
                { key: 'photos', label: 'Photos' },
              ]}
            />
            {tab === 'details' && <Details e={e} actions={buttons(e)} />}
            {tab === 'attendees' && <Attendees e={e} onChanged={done} />}
            {tab === 'photos' && <Photos e={e} />}
          </div>
        )}
      </ListState>
      {dialog}
    </Drawer>
  );
}

function Details({ e, actions }: { e: CommunityEvent; actions: ReactNode }) {
  const fee =
    e.fee.mode === 'PER_HEAD'
      ? `${rupees(e.fee.perHeadPaise)} per head, due ${e.fee.dueDate ?? '-'}`
      : e.fee.mode === 'COLLECTION' && e.fee.collection
        ? `Collection: ${e.fee.collection.title}`
        : 'Free';
  return (
    <div>
      <div className="mb-2 flex flex-wrap items-center gap-1.5">
        <StatusChip status={e.status} />
        <Chip>{EVENT_CATEGORY_LABEL[e.category]}</Chip>
      </div>
      {e.reviewNote && (
        <p className="mb-2 rounded-[12px] bg-white/60 p-2 text-[13px]">Review note: {e.reviewNote}</p>
      )}
      <dl className="grid grid-cols-[140px_1fr] gap-y-1.5 text-[14px]">
        <dt className="text-muted">When</dt>
        <dd>
          {formatDateTime(e.startAt)} to {formatDateTime(e.endAt)}
        </dd>
        <dt className="text-muted">Venue</dt>
        <dd>{venueText(e)}</dd>
        <dt className="text-muted">Organiser</dt>
        <dd>{[e.organiser.displayName, e.organiser.unitLabel].filter(Boolean).join(', ')}</dd>
        <dt className="text-muted">Capacity</dt>
        <dd>
          {e.confirmedHeadCount} going{e.capacity ? ` of ${e.capacity}` : ' (no limit)'}
          {e.allowWaitlist ? ', waitlist on' : ''}
        </dd>
        <dt className="text-muted">RSVP by</dt>
        <dd>{e.rsvpDeadlineAt ? formatDateTime(e.rsvpDeadlineAt) : 'Until the start'}</dd>
        <dt className="text-muted">Fee</dt>
        <dd>{fee}</dd>
      </dl>
      {e.description && <p className="mt-3 whitespace-pre-wrap text-[14px]">{e.description}</p>}
      <div className="mt-4">{actions}</div>
    </div>
  );
}

const RSVP_STATUSES: RsvpStatus[] = ['GOING', 'MAYBE', 'WAITLISTED', 'NOT_GOING', 'CANCELLED'];
const RSVP_LABEL: Record<RsvpStatus, string> = {
  GOING: 'Going',
  MAYBE: 'Maybe',
  WAITLISTED: 'Waitlisted',
  NOT_GOING: 'Not going',
  CANCELLED: 'Cancelled',
};

function Attendees({ e, onChanged }: { e: CommunityEvent; onChanged: () => void }) {
  const { can } = useCommunityAccess();
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [tick, setTick] = useState(0);
  const q = { status: (status || undefined) as RsvpStatus | undefined, page, limit: 50 };
  const load = useLoad(() => eventsService.attendees(e.id, q), JSON.stringify(q) + tick);
  const done = useCallback(() => {
    setTick(t => t + 1);
    onChanged();
  }, [onChanged]);
  const { run } = useRunner(done);
  const [ask, setAsk] = useState<ReasonAsk | null>(null);
  const s = e.rsvpSummary;
  const canCancel = can(COMMUNITY_PERMS.eventsEdit) && e.status === 'PUBLISHED';
  return (
    <div>
      {s && (
        <dl className="mb-3 grid grid-cols-4 gap-2 text-[13px]" data-testid="rsvp-summary">
          {[
            ['Going (heads)', s.goingHeads],
            ['Going (RSVPs)', s.goingRsvps],
            ['Maybe', s.maybe],
            ['Waitlisted', s.waitlistedRsvps],
          ].map(([l, v]) => (
            <div key={l} className="rounded-[12px] bg-white/50 p-2">
              <dt className="text-muted">{l}</dt>
              <dd className="text-[17px] font-bold">{v}</dd>
            </div>
          ))}
        </dl>
      )}
      <Select
        label="Status"
        value={status}
        onChange={x => {
          setStatus(x.target.value);
          setPage(1);
        }}
        options={[
          { value: '', label: 'Any status' },
          ...RSVP_STATUSES.map(r => ({ value: r, label: RSVP_LABEL[r] })),
        ]}
      />
      <ListState
        error={load.error}
        loading={load.loading}
        empty={(load.data?.items.length ?? 0) === 0 && 'No replies yet.'}
        onRetry={load.reload}
      >
        <Table caption="Attendees" head={['Name', 'Flat', 'Status', 'Heads', 'Fee', '']}>
          {(load.data?.items ?? []).map(a => (
            <tr key={a.id}>
              <Td>{a.displayName}</Td>
              <Td>{a.unitLabel ?? '-'}</Td>
              <Td>
                <StatusChip status={a.status} />
                {a.waitlistPosition ? ` #${a.waitlistPosition}` : ''}
              </Td>
              <Td>{a.headCount}</Td>
              <Td>
                {a.feePaise
                  ? `${rupees(a.feePaise)} (${a.feeState})`
                  : a.feeState === 'NONE'
                    ? '-'
                    : a.feeState}
              </Td>
              <Td>
                {canCancel && (a.status === 'GOING' || a.status === 'MAYBE' || a.status === 'WAITLISTED') && (
                  <Button
                    size="xs"
                    variant="danger-soft"
                    onClick={() =>
                      setAsk({
                        title: `Cancel the RSVP of ${a.displayName}`,
                        description: 'They are told and any fee is reversed.',
                        confirm: 'Cancel RSVP',
                        onConfirm: reason =>
                          run(
                            `rsvp-${a.id}`,
                            () => eventsService.cancelRsvp(e.id, a.id, reason),
                            'RSVP cancelled',
                          ),
                      })
                    }
                  >
                    Cancel RSVP
                  </Button>
                )}
              </Td>
            </tr>
          ))}
        </Table>
        {load.data && (
          <Pager page={load.data.page} limit={load.data.limit} total={load.data.total} onPage={setPage} />
        )}
      </ListState>
      <ReasonDialog ask={ask} onClose={() => setAsk(null)} />
    </div>
  );
}

function Photos({ e }: { e: CommunityEvent }) {
  const [tick, setTick] = useState(0);
  const load = useLoad(() => eventsService.photos(e.id, { limit: 50 }), `${e.id}-${tick}`);
  const { buttons, dialog } = usePostActions(useCallback(() => setTick(t => t + 1), []));
  return (
    <ListState
      error={load.error}
      loading={load.loading}
      empty={(load.data?.items.length ?? 0) === 0 && 'No photos yet.'}
      onRetry={load.reload}
    >
      <ul className="grid gap-3">
        {(load.data?.items ?? []).map(p => (
          <li key={p.id} className="rounded-[12px] bg-white/50 p-2.5">
            <PhotoGrid photos={p.photos} alt={`Photo by ${p.author.displayName}`} />
            <p className="mt-1 text-[13px] text-muted">
              {p.body ? `${p.body} · ` : ''}
              {p.author.displayName}
            </p>
            <div className="mt-1">{buttons('posts', p)}</div>
          </li>
        ))}
      </ul>
      {dialog}
    </ListState>
  );
}
