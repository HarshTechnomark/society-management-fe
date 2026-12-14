'use client';
/**
 * Admin create / edit of an official event (spec 8.14 fields, 8.15 PATCH): title, description, category, start and
 * end (society time), venue (location, amenity booking id or free text), audience (all, owners, tenants, a building,
 * a group; create only), capacity, guests per RSVP, waitlist, RSVP deadline and the fee (none, per head through
 * module 11, or a module 12 collection) and the cover photo (the resident form's `PhotoUploader`). Creates a DRAFT;
 * "Save and publish" publishes it in the same step.
 */
import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Drawer } from '@/components/ui/Drawer';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { Switch } from '@/components/ui/Switch';
import { Textarea } from '@/components/ui/Textarea';
import { useToast } from '@/components/ui/Toast';
import { useLoad } from '@/hooks/useLoad';
import { collectionsService } from '@/services/collections.service';
import { ApiError } from '@/lib/apiClient';
import { t } from '@/lib/i18n';
import { communityErrorText } from '@/services/community/errors';
import { eventsService } from '@/services/community/events.service';
import { groupsService } from '@/services/community/groups.service';
import { societySetupService } from '@/services/society-setup.service';
import {
  EVENT_CATEGORIES,
  type CommunityEvent,
  type EventAudience,
  type EventCategory,
  type EventInput,
  type EventPatch,
  type FeeMode,
  type VenueType,
} from '@/types/community';
import { useCommunityAccess } from '../hooks';
import { COMMUNITY_FEATURE, COMMUNITY_PERMS } from '../keys';
import { PhotoUploader } from '../shared/Photos';
import { isoToIst, istToIso } from './shared';

export const EVENT_CATEGORY_LABEL: Record<EventCategory, string> = {
  FESTIVAL: 'Festival',
  CULTURAL: 'Cultural',
  SPORTS: 'Sports',
  KIDS: 'Kids',
  WELLNESS: 'Wellness',
  MEETUP: 'Meetup',
  WORKSHOP: 'Workshop',
  OTHER: 'Other',
};
const AUDIENCE_LABEL: Record<EventAudience, string> = {
  ALL: 'Everyone',
  OWNERS: 'Owners',
  TENANTS: 'Tenants',
  BUILDING: 'One building',
  GROUP: 'One group',
};

interface Draft {
  title: string;
  description: string;
  category: EventCategory;
  start: string;
  end: string;
  venueType: VenueType;
  locationNodeId: string;
  bookingId: string;
  venueText: string;
  audience: EventAudience;
  buildingId: string;
  groupId: string;
  capacity: string;
  maxGuests: string;
  allowWaitlist: boolean;
  deadline: string;
  feeMode: FeeMode;
  feeRupees: string;
  feeDueDate: string;
  collectionId: string;
  /** Cover photo file id (0 or 1). */
  cover: number[];
}

const fromEvent = (e: CommunityEvent | null): Draft => ({
  title: e?.title ?? '',
  description: e?.description ?? '',
  category: e?.category ?? 'FESTIVAL',
  start: isoToIst(e?.startAt),
  end: isoToIst(e?.endAt),
  venueType: e?.venue.type ?? 'LOCATION',
  locationNodeId: e?.venue.locationNodeId ? String(e.venue.locationNodeId) : '',
  bookingId: e?.venue.bookingId ? String(e.venue.bookingId) : '',
  venueText: e?.venue.venueText ?? '',
  audience: e?.audience ?? 'ALL',
  buildingId: e?.buildingId ? String(e.buildingId) : '',
  groupId: e?.groupId ? String(e.groupId) : '',
  capacity: e?.capacity ? String(e.capacity) : '',
  maxGuests: String(e?.maxGuestsPerRsvp ?? 4),
  allowWaitlist: e?.allowWaitlist ?? true,
  deadline: isoToIst(e?.rsvpDeadlineAt),
  feeMode: e?.fee.mode ?? 'NONE',
  feeRupees: e?.fee.perHeadPaise ? String(e.fee.perHeadPaise / 100) : '',
  feeDueDate: e?.fee.dueDate ?? '',
  collectionId: e?.fee.collection ? String(e.fee.collection.id) : '',
  cover: e?.coverPhoto ? [e.coverPhoto.fileId] : [],
});

const intOrNull = (s: string) => (/^\d+$/.test(s.trim()) ? Number(s.trim()) : null);

/**
 * Client checks of spec 8.14 / BR-26-29; the server stays the judge. Returns the body or an error text (`field` names the
 * input the error belongs to). A deadline in the past is refused only when it was changed (`initialDeadline`): the API
 * checks it only then.
 */
export function buildEventBody(
  d: Draft,
  now = Date.now(),
  initialDeadline = '',
): { body: EventInput } | { error: string; field?: 'deadline' } {
  const title = d.title.trim();
  if (title.length < 3 || title.length > 120)
    return { error: 'Give the event a title of 3 to 120 characters.' };
  const startAt = istToIso(d.start);
  const endAt = istToIso(d.end);
  if (!startAt || !endAt) return { error: 'Choose when the event starts and ends.' };
  if (Date.parse(startAt) <= now) return { error: 'The start must be in the future.' };
  if (Date.parse(endAt) <= Date.parse(startAt)) return { error: 'The end must be after the start.' };
  if (Date.parse(endAt) - Date.parse(startAt) > 14 * 86_400_000)
    return { error: 'An event can last at most 14 days.' };
  const body: EventInput = {
    title,
    category: d.category,
    startAt,
    endAt,
    venueType: d.venueType,
    maxGuestsPerRsvp: Math.min(10, Math.max(0, intOrNull(d.maxGuests) ?? 4)),
    allowWaitlist: d.allowWaitlist,
    feeMode: d.feeMode,
    audience: d.audience,
  };
  if (d.description.trim()) body.description = d.description.trim();
  if (d.venueType === 'LOCATION') {
    const id = intOrNull(d.locationNodeId);
    if (!id) return { error: 'Choose the location.' };
    body.locationNodeId = id;
  } else if (d.venueType === 'BOOKING') {
    const id = intOrNull(d.bookingId);
    if (!id) return { error: 'Enter the amenity booking number.' };
    body.bookingId = id;
  } else if (d.venueText.trim().length < 3) return { error: 'Describe the venue in 3 to 160 characters.' };
  if (d.venueText.trim()) body.venueText = d.venueText.trim().slice(0, 160);
  if (d.audience === 'BUILDING') {
    const id = intOrNull(d.buildingId);
    if (!id) return { error: 'Choose the building.' };
    body.buildingId = id;
  }
  if (d.audience === 'GROUP') {
    const id = intOrNull(d.groupId);
    if (!id) return { error: 'Choose the group.' };
    body.groupId = id;
  }
  if (d.capacity.trim()) {
    const c = intOrNull(d.capacity);
    if (!c || c > 5000) return { error: 'Capacity is 1 to 5000, or empty for no limit.' };
    body.capacity = c;
  } else body.capacity = null;
  if (d.deadline) {
    const dl = istToIso(d.deadline);
    if (!dl || Date.parse(dl) > Date.parse(startAt))
      return { error: t('community.eventForm.err.deadline'), field: 'deadline' };
    if (d.deadline !== initialDeadline && Date.parse(dl) <= now)
      return { error: t('community.eventForm.err.deadlineInvalid'), field: 'deadline' };
    body.rsvpDeadlineAt = dl;
  } else body.rsvpDeadlineAt = null;
  if (d.feeMode === 'PER_HEAD') {
    const paise = Math.round(Number(d.feeRupees) * 100);
    if (!Number.isFinite(paise) || paise < 100 || paise > 5_000_000)
      return { error: 'The fee per head is ₹1 to ₹50,000.' };
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d.feeDueDate)) return { error: 'Choose the fee due date.' };
    body.feePerHeadPaise = paise;
    body.feeDueDate = d.feeDueDate;
  }
  if (d.feeMode === 'COLLECTION') {
    const id = intOrNull(d.collectionId);
    if (!id) return { error: 'Choose the collection.' };
    body.collectionId = id;
  }
  if (d.cover?.length) body.coverFileId = d.cover[0];
  return { body };
}

export function EventFormDrawer({
  open,
  event,
  onClose,
  onSaved,
}: {
  open: boolean;
  /** null = new official event. */
  event: CommunityEvent | null;
  onClose: () => void;
  onSaved: (e: CommunityEvent) => void;
}) {
  return (
    <Drawer open={open} onClose={onClose} title={event ? 'Edit event' : 'New event'} size={640}>
      {open && <Form key={event?.id ?? 'new'} event={event} onSaved={onSaved} onClose={onClose} />}
    </Drawer>
  );
}

function Form({
  event,
  onSaved,
  onClose,
}: {
  event: CommunityEvent | null;
  onSaved: (e: CommunityEvent) => void;
  onClose: () => void;
}) {
  const toast = useToast();
  const { inPlan, can } = useCommunityAccess();
  const canPublish = can(COMMUNITY_PERMS.eventsCreate);
  const [d, setD] = useState<Draft>(() => fromEvent(event));
  const [error, setError] = useState<string | null>(null);
  const [deadlineError, setDeadlineError] = useState<string | null>(null);
  const [busy, setBusy] = useState<'draft' | 'publish' | null>(null);
  const [uploading, setUploading] = useState(false);
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD(x => ({ ...x, [k]: v }));
  const lookups = useLoad(async () => {
    const safe = <T,>(p: Promise<T>) => p.catch(() => null);
    const [locations, buildings, groups, collections] = await Promise.all([
      safe(societySetupService.locations({ status: 'ACTIVE' })),
      safe(societySetupService.buildings({ status: 'ACTIVE', limit: 100 })),
      safe(groupsService.list({ status: 'ACTIVE', limit: 100 })),
      safe(collectionsService.list({ status: 'PUBLISHED', limit: 100 })),
    ]);
    return {
      locations,
      buildings: buildings?.items ?? null,
      groups: groups?.items ?? null,
      collections: collections?.items ?? null,
    };
  }, null);
  const L = lookups.data;
  const editing = !!event;
  const feeModes: FeeMode[] = [
    'NONE',
    ...(inPlan(COMMUNITY_FEATURE.perHeadFee) ? (['PER_HEAD'] as const) : []),
    ...(inPlan(COMMUNITY_FEATURE.collectionFee) ? (['COLLECTION'] as const) : []),
  ];

  const save = async (publish: boolean) => {
    setError(null);
    setDeadlineError(null);
    const r = buildEventBody(d, Date.now(), isoToIst(event?.rsvpDeadlineAt));
    if ('error' in r) {
      if (r.field === 'deadline') setDeadlineError(r.error);
      return setError(r.error);
    }
    setBusy(publish ? 'publish' : 'draft');
    try {
      let saved: CommunityEvent;
      if (event) {
        // audience, building and group are fixed after create (8.15)
        const patch: EventPatch = { ...r.body, version: event.version };
        delete (patch as Partial<EventInput>).audience;
        delete (patch as Partial<EventInput>).buildingId;
        delete (patch as Partial<EventInput>).groupId;
        // the cover only when it changed: a new photo, or null when removed
        const before = event.coverPhoto?.fileId ?? null;
        const after = d.cover[0] ?? null;
        if (after === before) delete patch.coverFileId;
        else patch.coverFileId = after;
        saved = await eventsService.update(event.id, patch);
      } else saved = await eventsService.create(r.body);
      if (publish && saved.status === 'DRAFT') saved = await eventsService.publish(saved.id, saved.version);
      toast.show(publish ? 'Event published' : editing ? 'Event saved' : 'Draft saved');
      onSaved(saved);
    } catch (e) {
      // a deadline refused by the API (past, or after the start) belongs on "RSVP by", not on the start and end
      if (e instanceof ApiError && e.code === 'EVENT_TIME_INVALID' && e.entry('rsvpDeadlineAt')) {
        const text = t('community.eventForm.err.deadlineInvalid');
        setDeadlineError(text);
        setError(text);
      } else setError(communityErrorText(e));
    } finally {
      setBusy(null);
    }
  };

  const idSelect = (
    label: string,
    value: string,
    k: keyof Draft,
    list: { id: number; name: string }[] | null | undefined,
  ) =>
    list ? (
      <Select
        label={label}
        value={value}
        onChange={e => set(k, e.target.value as never)}
        options={[{ value: '', label: 'Choose' }, ...list.map(x => ({ value: String(x.id), label: x.name }))]}
      />
    ) : (
      <Input
        label={`${label} (number)`}
        inputMode="numeric"
        value={value}
        onChange={e => set(k, e.target.value as never)}
      />
    );

  return (
    <form
      onSubmit={e => {
        e.preventDefault();
        void save(false);
      }}
      data-testid="event-form"
    >
      <Input
        label="Title"
        required
        value={d.title}
        maxLength={120}
        onChange={e => set('title', e.target.value)}
      />
      <Textarea
        label="Description"
        value={d.description}
        maxLength={5000}
        rows={4}
        onChange={e => set('description', e.target.value)}
      />
      <div className="grid gap-x-3 sm:grid-cols-3">
        <Select
          label="Category"
          value={d.category}
          onChange={e => set('category', e.target.value as EventCategory)}
          options={EVENT_CATEGORIES.map(c => ({ value: c, label: EVENT_CATEGORY_LABEL[c] }))}
        />
        <Input
          label="Starts"
          type="datetime-local"
          value={d.start}
          onChange={e => set('start', e.target.value)}
        />
        <Input label="Ends" type="datetime-local" value={d.end} onChange={e => set('end', e.target.value)} />
      </div>
      <div className="grid gap-x-3 sm:grid-cols-2">
        <Select
          label="Venue"
          value={d.venueType}
          onChange={e => set('venueType', e.target.value as VenueType)}
          options={[
            { value: 'LOCATION', label: 'A society location' },
            { value: 'BOOKING', label: 'An amenity booking' },
            { value: 'CUSTOM', label: 'Somewhere else' },
          ]}
        />
        {d.venueType === 'LOCATION' &&
          idSelect(
            'Location',
            d.locationNodeId,
            'locationNodeId',
            L?.locations?.map(l => ({ id: l.id, name: l.pathLabel ?? l.name })),
          )}
        {d.venueType === 'BOOKING' && (
          <Input
            label="Booking number"
            inputMode="numeric"
            value={d.bookingId}
            onChange={e => set('bookingId', e.target.value)}
          />
        )}
      </div>
      <Input
        label={d.venueType === 'CUSTOM' ? 'Venue' : 'Venue note (optional)'}
        value={d.venueText}
        maxLength={160}
        onChange={e => set('venueText', e.target.value)}
      />
      {!editing && (
        <div className="grid gap-x-3 sm:grid-cols-2">
          <Select
            label="Who is invited"
            value={d.audience}
            onChange={e => set('audience', e.target.value as EventAudience)}
            options={(Object.keys(AUDIENCE_LABEL) as EventAudience[]).map(a => ({
              value: a,
              label: AUDIENCE_LABEL[a],
            }))}
          />
          {d.audience === 'BUILDING' &&
            idSelect(
              'Building',
              d.buildingId,
              'buildingId',
              L?.buildings?.map(b => ({ id: b.id, name: b.name })),
            )}
          {d.audience === 'GROUP' &&
            idSelect(
              'Group',
              d.groupId,
              'groupId',
              L?.groups?.map(g => ({ id: g.id, name: g.name })),
            )}
        </div>
      )}
      <div className="grid gap-x-3 sm:grid-cols-3">
        <Input
          label="Capacity (heads)"
          hint="Empty for no limit."
          inputMode="numeric"
          value={d.capacity}
          onChange={e => set('capacity', e.target.value)}
        />
        <Input
          label="Guests per RSVP"
          type="number"
          min={0}
          max={10}
          value={d.maxGuests}
          onChange={e => set('maxGuests', e.target.value)}
        />
        <Input
          label="RSVP by"
          type="datetime-local"
          value={d.deadline}
          onChange={e => set('deadline', e.target.value)}
          error={deadlineError ?? undefined}
        />
      </div>
      <div className="mb-4">
        <Switch
          label="Waitlist when full"
          checked={d.allowWaitlist}
          onChange={v => set('allowWaitlist', v)}
        />
      </div>
      <div className="grid gap-x-3 sm:grid-cols-3">
        <Select
          label="Fee"
          value={d.feeMode}
          onChange={e => set('feeMode', e.target.value as FeeMode)}
          options={feeModes.map(m => ({
            value: m,
            label:
              m === 'NONE'
                ? 'Free'
                : m === 'PER_HEAD'
                  ? 'Per head (added to the bill)'
                  : 'A society collection',
          }))}
        />
        {d.feeMode === 'PER_HEAD' && (
          <>
            <Input
              label="Fee per head (₹)"
              inputMode="decimal"
              value={d.feeRupees}
              onChange={e => set('feeRupees', e.target.value)}
            />
            <Input
              label="Fee due"
              type="date"
              value={d.feeDueDate}
              onChange={e => set('feeDueDate', e.target.value)}
            />
          </>
        )}
        {d.feeMode === 'COLLECTION' &&
          idSelect(
            'Collection',
            d.collectionId,
            'collectionId',
            L?.collections?.map(c => ({ id: c.id, name: c.title })),
          )}
      </div>
      <div className="mb-3 flex flex-col gap-1">
        <span className="text-[13px] font-semibold">Cover photo</span>
        <PhotoUploader
          max={1}
          value={d.cover}
          onChange={ids => set('cover', ids)}
          onBusyChange={setUploading}
          existing={event?.coverPhoto ? [event.coverPhoto] : []}
        />
      </div>
      {error && (
        <p role="alert" className="mb-3 text-[13px] font-medium text-bad">
          {error}
        </p>
      )}
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="ghost" onClick={onClose}>
          Cancel
        </Button>
        {(!event || event.status === 'DRAFT') && (
          <Button type="submit" variant="glass" loading={busy === 'draft'} disabled={uploading}>
            {editing ? 'Save' : 'Save as draft'}
          </Button>
        )}
        {event && event.status !== 'DRAFT' ? (
          <Button
            type="button"
            loading={busy === 'draft'}
            disabled={uploading}
            onClick={() => void save(false)}
          >
            Save
          </Button>
        ) : (
          canPublish && (
            <Button
              type="button"
              loading={busy === 'publish'}
              disabled={uploading}
              onClick={() => void save(true)}
            >
              Save and publish
            </Button>
          )
        )}
      </div>
    </form>
  );
}
