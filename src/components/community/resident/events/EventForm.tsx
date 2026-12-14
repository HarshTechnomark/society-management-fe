'use client';
/**
 * Create, propose or edit an event (spec 26 section 11.3, 8.14, 8.15, BR-26-28 to 30, 34): title, category, start and
 * end in society time, venue type (common area from the location tree, my confirmed amenity booking, or other text),
 * audience (everyone, owners, tenants, one building, a group), capacity, guests per RSVP, waitlist, RSVP deadline, the
 * fee (event creators only: per head or a module 12 collection, each behind its plan key), cover photo and the flat
 * for people with more than one. Buttons: Save draft, and Publish or Submit for approval (from `/community/config`).
 * Editing a PUBLISHED event sends only the changed fields (audience fixed, guests per RSVP raise only).
 */
import { useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { Empty } from '@/components/resident/states/States';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { Switch } from '@/components/ui/Switch';
import { Textarea } from '@/components/ui/Textarea';
import { useLoad } from '@/hooks/useLoad';
import { useT, type MessageKey } from '@/lib/i18n';
import { residentHref } from '@/lib/resident/routes';
import { ApiError } from '@/lib/apiClient';
import { amenitiesResidentService } from '@/services/amenitiesResident.service';
import { collectionsService } from '@/services/collections.service';
import { communityErrorText, isWriteBlocked } from '@/services/community/errors';
import { eventsService } from '@/services/community/events.service';
import { groupsService } from '@/services/community/groups.service';
import { societySetupService } from '@/services/society-setup.service';
import {
  EVENT_CATEGORIES,
  type CommunityConfig,
  type CommunityEvent,
  type EventAudience,
  type EventCategory,
  type EventInput,
  type EventPatch,
  type FeeMode,
  type VenueType,
} from '@/types/community';
import type { LocationNode } from '@/types/societySetup';
import { formatDateTime } from '../../format';
import { useCommunityAccess, useCommunityConfig } from '../../hooks';
import { COMMUNITY_FEATURE, COMMUNITY_PERMS } from '../../keys';
import { PhotoUploader } from '../../shared/Photos';
import { fromLocalInput, toLocalInput, todayInSociety } from './eventUtil';

const VENUES: VenueType[] = ['LOCATION', 'BOOKING', 'CUSTOM'];
const AUDIENCES: EventAudience[] = ['ALL', 'OWNERS', 'TENANTS', 'BUILDING', 'GROUP'];
const MAX_SPAN_MS = 14 * 86_400_000;
const HOUR_MS = 3_600_000;

export interface EventFormValues {
  title: string;
  description: string;
  category: EventCategory;
  start: string;
  end: string;
  venueType: VenueType;
  locationNodeId: number | null;
  bookingId: number | null;
  venueText: string;
  audience: EventAudience;
  buildingId: number | null;
  groupId: number | null;
  capacity: string;
  maxGuests: string;
  allowWaitlist: boolean;
  deadline: string;
  feeMode: FeeMode;
  collectionId: number | null;
  feeRupees: string;
  feeDueDate: string;
  cover: number[];
  unitId: number | null;
}
type Errors = Partial<Record<keyof EventFormValues | 'venue', string>>;

export function initialValues(
  e: CommunityEvent | null,
  config: CommunityConfig | null,
  groupId: number | null = null,
): EventFormValues {
  if (!e)
    return {
      title: '',
      description: '',
      category: 'MEETUP',
      start: '',
      end: '',
      venueType: 'LOCATION',
      locationNodeId: null,
      bookingId: null,
      venueText: '',
      audience: groupId ? 'GROUP' : 'ALL',
      buildingId: null,
      groupId,
      capacity: '',
      maxGuests: '4',
      allowWaitlist: true,
      deadline: '',
      feeMode: 'NONE',
      collectionId: null,
      feeRupees: '',
      feeDueDate: '',
      cover: [],
      unitId: config?.defaultUnitId ?? config?.unitIds[0] ?? null,
    };
  return {
    title: e.title,
    description: e.description ?? '',
    category: e.category,
    start: toLocalInput(e.startAt),
    end: toLocalInput(e.endAt),
    venueType: e.venue.type,
    locationNodeId: e.venue.locationNodeId,
    bookingId: e.venue.bookingId,
    venueText: e.venue.venueText ?? '',
    audience: e.audience,
    buildingId: e.buildingId,
    groupId: e.groupId,
    capacity: e.capacity == null ? '' : String(e.capacity),
    maxGuests: String(e.maxGuestsPerRsvp),
    allowWaitlist: e.allowWaitlist,
    deadline: toLocalInput(e.rsvpDeadlineAt),
    feeMode: e.fee.mode,
    collectionId: e.fee.collection?.id ?? null,
    feeRupees: e.fee.perHeadPaise != null ? String(e.fee.perHeadPaise / 100) : '',
    feeDueDate: e.fee.dueDate ?? '',
    cover: e.coverPhoto ? [e.coverPhoto.fileId] : [],
    unitId: null,
  };
}

/** Client checks of 8.14 / BR-26-29, 30, 34 (the API checks again). Keys are `community.eventForm.err.*`. */
export function validateEvent(
  v: EventFormValues,
  /** `initialDeadline`: the saved deadline input; a past deadline is refused only when it changed (the API checks it only then). */
  opts: { publishing: boolean; minGuests?: number; now?: number; initialDeadline?: string },
): Record<string, MessageKey> {
  const now = opts.now ?? Date.now();
  const e: Record<string, MessageKey> = {};
  const title = v.title.trim();
  if (title.length < 3 || title.length > 120) e.title = 'community.eventForm.err.title';
  if (v.description.length > 5000) e.description = 'community.eventForm.err.description';
  const start = Date.parse(fromLocalInput(v.start));
  const end = Date.parse(fromLocalInput(v.end));
  if (Number.isNaN(start)) e.start = 'community.eventForm.err.start';
  else if (start <= now) e.start = 'community.eventForm.err.startPast';
  else if (opts.publishing && start < now + HOUR_MS) e.start = 'community.eventForm.err.startHour';
  if (Number.isNaN(end)) e.end = 'community.eventForm.err.end';
  else if (!Number.isNaN(start) && end <= start) e.end = 'community.eventForm.err.endBefore';
  else if (!Number.isNaN(start) && end - start > MAX_SPAN_MS) e.end = 'community.eventForm.err.endSpan';
  if (v.deadline) {
    const d = Date.parse(fromLocalInput(v.deadline));
    if (Number.isNaN(d) || (!Number.isNaN(start) && d > start))
      e.deadline = 'community.eventForm.err.deadline';
    else if (v.deadline !== (opts.initialDeadline ?? '') && d <= now)
      e.deadline = 'community.eventForm.err.deadlineInvalid';
  }
  if (v.venueType === 'LOCATION' && v.locationNodeId == null) e.venue = 'community.eventForm.err.location';
  if (v.venueType === 'BOOKING' && v.bookingId == null) e.venue = 'community.eventForm.err.booking';
  const text = v.venueText.trim();
  if (v.venueType === 'CUSTOM' && (text.length < 3 || text.length > 160))
    e.venueText = 'community.eventForm.err.venueText';
  if (v.venueType !== 'CUSTOM' && text.length > 160) e.venueText = 'community.eventForm.err.venueText';
  if (v.audience === 'BUILDING' && v.buildingId == null) e.buildingId = 'community.eventForm.err.building';
  if (v.audience === 'GROUP' && v.groupId == null) e.groupId = 'community.eventForm.err.group';
  if (v.capacity !== '') {
    const c = Number(v.capacity);
    if (!Number.isInteger(c) || c < 1 || c > 5000) e.capacity = 'community.eventForm.err.capacity';
  }
  const g = Number(v.maxGuests);
  if (v.maxGuests === '' || !Number.isInteger(g) || g < 0 || g > 10)
    e.maxGuests = 'community.eventForm.err.guests';
  else if (opts.minGuests != null && g < opts.minGuests) e.maxGuests = 'community.eventForm.err.guestsLower';
  if (v.feeMode === 'COLLECTION' && v.collectionId == null)
    e.collectionId = 'community.eventForm.err.collection';
  if (v.feeMode === 'PER_HEAD') {
    const r = Number(v.feeRupees);
    if (v.feeRupees === '' || !Number.isFinite(r) || r < 1 || r > 50_000 || Math.round(r * 100) !== r * 100)
      e.feeRupees = 'community.eventForm.err.fee';
    const today = todayInSociety(now);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(v.feeDueDate) || v.feeDueDate < today)
      e.feeDueDate = 'community.eventForm.err.feeDue';
    else if (!Number.isNaN(start) && Date.parse(`${v.feeDueDate}T00:00:00+05:30`) > start + 90 * 86_400_000)
      e.feeDueDate = 'community.eventForm.err.feeDueLate';
  }
  return e;
}

/** The create body (8.14); fee fields only for event creators. */
export function toInput(v: EventFormValues, canFee: boolean, multiFlat: boolean): EventInput {
  const body: EventInput = {
    title: v.title.trim(),
    category: v.category,
    startAt: fromLocalInput(v.start),
    endAt: fromLocalInput(v.end),
    venueType: v.venueType,
    audience: v.audience,
    capacity: v.capacity === '' ? null : Number(v.capacity),
    maxGuestsPerRsvp: Number(v.maxGuests),
    allowWaitlist: v.allowWaitlist,
    rsvpDeadlineAt: v.deadline ? fromLocalInput(v.deadline) : null,
  };
  if (v.description.trim()) body.description = v.description.trim();
  if (v.venueType === 'LOCATION' && v.locationNodeId != null) body.locationNodeId = v.locationNodeId;
  if (v.venueType === 'BOOKING' && v.bookingId != null) body.bookingId = v.bookingId;
  if (v.venueText.trim()) body.venueText = v.venueText.trim();
  if (v.audience === 'BUILDING' && v.buildingId != null) body.buildingId = v.buildingId;
  if (v.audience === 'GROUP' && v.groupId != null) body.groupId = v.groupId;
  if (canFee) {
    body.feeMode = v.feeMode;
    if (v.feeMode === 'COLLECTION' && v.collectionId != null) body.collectionId = v.collectionId;
    if (v.feeMode === 'PER_HEAD') {
      body.feePerHeadPaise = Math.round(Number(v.feeRupees) * 100);
      body.feeDueDate = v.feeDueDate;
    }
  }
  if (v.cover.length) body.coverFileId = v.cover[0];
  if (multiFlat && v.unitId != null) body.unitId = v.unitId;
  return body;
}

/** The PATCH body (8.15): only fields that changed against the event; audience, building and group never. */
export function toPatch(before: EventInput, after: EventInput, version: number): EventPatch {
  const out: Record<string, unknown> = { version };
  const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
  for (const k of keys) {
    if (k === 'audience' || k === 'buildingId' || k === 'groupId' || k === 'unitId') continue;
    const a = (before as unknown as Record<string, unknown>)[k];
    const b = (after as unknown as Record<string, unknown>)[k];
    if (JSON.stringify(a ?? null) !== JSON.stringify(b ?? null)) out[k] = b === undefined ? null : b;
  }
  return out as EventPatch;
}

export function EventForm({ event }: { event: CommunityEvent | null }) {
  const { t } = useT();
  const router = useRouter();
  const params = useSearchParams();
  const { config, reload: reloadConfig } = useCommunityConfig();
  const { can, inPlan } = useCommunityAccess();
  const groupParam = Number(params?.get('groupId') ?? '') || null;
  const [values, setValues] = useState<EventFormValues>(() => initialValues(event, config, groupParam));
  const [draft, setDraft] = useState<CommunityEvent | null>(event);
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState<'draft' | 'publish' | 'save' | null>(null);
  const [uploading, setUploading] = useState(false);

  const creator = can(COMMUNITY_PERMS.eventsCreate);
  const canFee = creator && (inPlan(COMMUNITY_FEATURE.perHeadFee) || inPlan(COMMUNITY_FEATURE.collectionFee));
  const published = draft?.status === 'PUBLISHED';
  const submitInstead = !!config?.eventsNeedApproval && !creator;
  const multiFlat = !event && (config?.unitIds.length ?? 0) > 1;
  const set = <K extends keyof EventFormValues>(k: K, v: EventFormValues[K]) =>
    setValues(s => ({ ...s, [k]: v }));

  if (!event && config && !config.canCreateEvents)
    return (
      <Empty title={t('community.eventForm.notAllowed')} text={t('community.eventForm.notAllowedText')} />
    );
  if (event && event.status !== 'DRAFT' && event.status !== 'PUBLISHED')
    return <Empty title={t('community.eventForm.notEditable')} />;

  async function go(action: 'draft' | 'publish' | 'save') {
    const errs = validateEvent(values, {
      publishing: action === 'publish',
      minGuests: published && event ? event.maxGuestsPerRsvp : undefined,
      initialDeadline: toLocalInput(draft?.rsvpDeadlineAt),
    });
    setErrors(Object.fromEntries(Object.entries(errs).map(([k, v]) => [k, t(v)])) as Errors);
    setFormError(null);
    if (Object.keys(errs).length) return;
    setBusy(action);
    try {
      const body = toInput(values, canFee, multiFlat);
      let ev = draft;
      if (!ev) ev = await eventsService.create(body);
      else {
        const before = toInput(initialValues(ev, config), canFee, false);
        const patch = toPatch(before, body, ev.version);
        if (Object.keys(patch).length > 1) ev = await eventsService.update(ev.id, patch);
      }
      setDraft(ev);
      if (action === 'publish' && ev.status === 'DRAFT')
        ev = submitInstead
          ? await eventsService.submit(ev.id, ev.version)
          : await eventsService.publish(ev.id, ev.version);
      router.push(residentHref(`/community/events/${ev.id}`));
    } catch (err) {
      // a refused deadline (past, or after the start) belongs on the deadline field, not on the start
      const deadlineRefused =
        err instanceof ApiError && err.code === 'EVENT_TIME_INVALID' && !!err.entry('rsvpDeadlineAt');
      const text = deadlineRefused ? t('community.eventForm.err.deadlineInvalid') : communityErrorText(err);
      if (deadlineRefused) setErrors({ deadline: text });
      else if (err instanceof ApiError && err.code === 'EVENT_TIME_INVALID') setErrors({ start: text });
      else if (err instanceof ApiError && (err.code === 'EVENT_VENUE_INVALID' || err.code === 'DUPLICATE'))
        setErrors({ venue: text });
      else if (err instanceof ApiError && err.code === 'EVENT_CAPACITY_BELOW_CONFIRMED')
        setErrors({ capacity: text });
      setFormError(text);
      if (isWriteBlocked(err)) void reloadConfig();
    } finally {
      setBusy(null);
    }
  }

  const err = (k: keyof Errors) => errors[k] ?? null;
  const radio = 'flex min-h-[40px] cursor-pointer items-center gap-2 rounded-xl bg-white/60 px-3 text-[14px]';

  return (
    <form
      className="glass mx-auto flex w-full max-w-[640px] flex-col gap-4 p-5"
      data-testid="event-form"
      noValidate
      onSubmit={ev => {
        ev.preventDefault();
        void go(published ? 'save' : 'publish');
      }}
    >
      {!event && submitInstead && (
        <p className="text-[13px] text-muted">{t('community.eventForm.proposalNote')}</p>
      )}
      {draft?.reviewNote && draft.status === 'DRAFT' && (
        <p className="glass px-3 py-2 text-[13px]">
          {t('community.events.state.returned', { note: draft.reviewNote })}
        </p>
      )}
      <Input
        label={t('community.eventForm.title')}
        value={values.title}
        maxLength={120}
        required
        onChange={ev => set('title', ev.target.value)}
        error={err('title')}
      />
      <Select
        label={t('community.eventForm.category')}
        value={values.category}
        onChange={ev => set('category', ev.target.value as EventCategory)}
        options={EVENT_CATEGORIES.map(c => ({
          value: c,
          label: t(`community.eventCategory.${c}` as MessageKey),
        }))}
      />
      <Textarea
        label={t('community.eventForm.description')}
        value={values.description}
        maxLength={5000}
        rows={4}
        onChange={ev => set('description', ev.target.value)}
        error={err('description')}
      />
      <div className="grid gap-3 min-[600px]:grid-cols-2">
        <Input
          type="datetime-local"
          label={t('community.eventForm.start')}
          value={values.start}
          required
          onChange={ev => set('start', ev.target.value)}
          error={err('start')}
        />
        <Input
          type="datetime-local"
          label={t('community.eventForm.end')}
          value={values.end}
          required
          onChange={ev => set('end', ev.target.value)}
          error={err('end')}
        />
      </div>
      <p className="-mt-2 text-[12.5px] text-muted">{t('community.eventForm.timeHint')}</p>

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-[13px] font-semibold">{t('community.eventForm.venue')}</legend>
        <div className="grid gap-2 min-[600px]:grid-cols-3">
          {VENUES.map(v => (
            <label key={v} className={radio}>
              <input
                type="radio"
                name="venueType"
                value={v}
                checked={values.venueType === v}
                onChange={() => set('venueType', v)}
              />
              {t(`community.eventForm.venueType.${v}` as MessageKey)}
            </label>
          ))}
        </div>
        {values.venueType === 'LOCATION' && (
          <LocationSelect
            value={values.locationNodeId}
            onChange={id => set('locationNodeId', id)}
            error={err('venue')}
          />
        )}
        {values.venueType === 'BOOKING' && (
          <BookingSelect
            value={values.bookingId}
            current={event?.venue.bookingId != null ? event.venue : null}
            onChange={(id, start, end) =>
              setValues(s => ({
                ...s,
                bookingId: id,
                start: s.start || (start ? toLocalInput(start) : ''),
                end: s.end || (end ? toLocalInput(end) : ''),
              }))
            }
            error={err('venue')}
          />
        )}
        <Input
          label={
            values.venueType === 'CUSTOM'
              ? t('community.eventForm.venueText')
              : t('community.eventForm.venueNote')
          }
          value={values.venueText}
          maxLength={160}
          required={values.venueType === 'CUSTOM'}
          onChange={ev => set('venueText', ev.target.value)}
          error={err('venueText') ?? (values.venueType === 'CUSTOM' ? err('venue') : null)}
        />
      </fieldset>

      <fieldset className="flex flex-col gap-2" disabled={published}>
        <legend className="mb-1 text-[13px] font-semibold">{t('community.eventForm.audience')}</legend>
        <Select
          label={t('community.eventForm.audienceLabel')}
          value={values.audience}
          onChange={ev => set('audience', ev.target.value as EventAudience)}
          hint={published ? t('community.eventForm.audienceFixed') : undefined}
          options={AUDIENCES.map(a => ({
            value: a,
            label: t(`community.eventForm.audienceOpt.${a}` as MessageKey),
          }))}
        />
        {values.audience === 'BUILDING' && !published && (
          <AsyncSelect
            label={t('community.eventForm.building')}
            loadKey="buildings"
            load={async () =>
              (await collectionsService.buildings()).map(b => ({ value: b.id, label: b.label }))
            }
            value={values.buildingId}
            onChange={id => set('buildingId', id)}
            error={err('buildingId')}
          />
        )}
        {values.audience === 'GROUP' && !published && (
          <AsyncSelect
            label={t('community.eventForm.group')}
            loadKey={`groups|${creator}`}
            load={async () =>
              (await groupsService.list({ mine: true, limit: 100 })).items
                .filter(
                  g => creator || (g.myMembership?.role === 'ADMIN' && g.myMembership.status === 'ACTIVE'),
                )
                .map(g => ({ value: g.id, label: g.name }))
            }
            value={values.groupId}
            onChange={id => set('groupId', id)}
            error={err('groupId')}
          />
        )}
      </fieldset>

      <div className="grid gap-3 min-[600px]:grid-cols-2">
        <Input
          type="number"
          inputMode="numeric"
          min={1}
          max={5000}
          label={t('community.eventForm.capacity')}
          hint={t('community.eventForm.capacityHint')}
          value={values.capacity}
          onChange={ev => set('capacity', ev.target.value)}
          error={err('capacity')}
        />
        <Input
          type="number"
          inputMode="numeric"
          min={published && event ? event.maxGuestsPerRsvp : 0}
          max={10}
          label={t('community.eventForm.guests')}
          hint={published ? t('community.eventForm.guestsRaiseOnly') : t('community.eventForm.guestsHint')}
          value={values.maxGuests}
          onChange={ev => set('maxGuests', ev.target.value)}
          error={err('maxGuests')}
        />
      </div>
      <div className="flex items-center justify-between gap-3">
        <span className="text-[14px]">{t('community.eventForm.waitlist')}</span>
        <Switch
          checked={values.allowWaitlist}
          onChange={v => set('allowWaitlist', v)}
          label={t('community.eventForm.waitlist')}
        />
      </div>
      <Input
        type="datetime-local"
        label={t('community.eventForm.deadline')}
        hint={t('community.eventForm.deadlineHint')}
        value={values.deadline}
        onChange={ev => set('deadline', ev.target.value)}
        error={err('deadline')}
      />

      {canFee && (
        <fieldset className="flex flex-col gap-2" data-testid="fee-fields">
          <legend className="mb-1 text-[13px] font-semibold">{t('community.eventForm.fee')}</legend>
          <Select
            label={t('community.eventForm.feeMode')}
            value={values.feeMode}
            onChange={ev => set('feeMode', ev.target.value as FeeMode)}
            hint={published ? t('community.eventForm.feeLockedHint') : undefined}
            options={[
              { value: 'NONE', label: t('community.eventForm.feeOpt.NONE') },
              ...(inPlan(COMMUNITY_FEATURE.perHeadFee)
                ? [{ value: 'PER_HEAD', label: t('community.eventForm.feeOpt.PER_HEAD') }]
                : []),
              ...(inPlan(COMMUNITY_FEATURE.collectionFee)
                ? [{ value: 'COLLECTION', label: t('community.eventForm.feeOpt.COLLECTION') }]
                : []),
            ]}
          />
          {values.feeMode === 'PER_HEAD' && (
            <div className="grid gap-3 min-[600px]:grid-cols-2">
              <Input
                type="number"
                inputMode="decimal"
                min={1}
                max={50000}
                label={t('community.eventForm.feeAmount')}
                value={values.feeRupees}
                onChange={ev => set('feeRupees', ev.target.value)}
                error={err('feeRupees')}
              />
              <Input
                type="date"
                label={t('community.eventForm.feeDue')}
                value={values.feeDueDate}
                onChange={ev => set('feeDueDate', ev.target.value)}
                error={err('feeDueDate')}
              />
            </div>
          )}
          {values.feeMode === 'COLLECTION' && (
            <AsyncSelect
              label={t('community.eventForm.collection')}
              loadKey="collections"
              load={async () =>
                (await collectionsService.list({ status: 'PUBLISHED', limit: 100 })).items.map(c => ({
                  value: c.id,
                  label: c.title,
                }))
              }
              value={values.collectionId}
              onChange={id => set('collectionId', id)}
              error={err('collectionId')}
            />
          )}
        </fieldset>
      )}

      <div className="flex flex-col gap-1">
        <span className="text-[13px] font-semibold">{t('community.eventForm.cover')}</span>
        <PhotoUploader
          max={1}
          value={values.cover}
          onChange={ids => set('cover', ids)}
          onBusyChange={setUploading}
          existing={event?.coverPhoto ? [event.coverPhoto] : []}
        />
      </div>

      {multiFlat && config && (
        <Select
          label={t('community.rsvp.flat')}
          value={values.unitId != null ? String(values.unitId) : ''}
          onChange={ev => set('unitId', Number(ev.target.value))}
          options={config.unitIds.map(id => ({
            value: String(id),
            label: t('community.rsvp.flatId', { id }),
          }))}
        />
      )}

      {formError && (
        <p role="alert" className="text-[13.5px] font-medium text-bad" data-testid="event-form-error">
          {formError}
        </p>
      )}
      <div className="flex flex-wrap justify-end gap-2">
        {published ? (
          <Button type="submit" loading={busy === 'save'} disabled={!!busy || uploading}>
            {t('community.eventForm.save')}
          </Button>
        ) : (
          <>
            <Button
              variant="glass"
              loading={busy === 'draft'}
              disabled={!!busy || uploading}
              onClick={() => void go('draft')}
            >
              {t('community.eventForm.saveDraft')}
            </Button>
            <Button type="submit" loading={busy === 'publish'} disabled={!!busy || uploading}>
              {submitInstead ? t('community.eventForm.submit') : t('community.eventForm.publish')}
            </Button>
          </>
        )}
      </div>
    </form>
  );
}

interface Opt {
  value: number;
  label: string;
}

/** A select filled by one call; on failure a short note (the venue then falls back to "Other"). */
function AsyncSelect({
  label,
  load,
  loadKey,
  value,
  onChange,
  error,
  emptyText,
}: {
  label: string;
  load: () => Promise<Opt[]>;
  loadKey: string;
  value: number | null;
  onChange: (id: number | null) => void;
  error?: string | null;
  emptyText?: string;
}) {
  const { t } = useT();
  const { data, loading, error: loadError } = useLoad(load, loadKey);
  if (loading) return <div className="skeleton h-12 w-full" aria-busy="true" />;
  if (loadError)
    return (
      <p className="text-[13px] text-bad" role="alert">
        {t('community.eventForm.loadFailed')}
        {error ? ` ${error}` : ''}
      </p>
    );
  const opts = data ?? [];
  if (opts.length === 0 && emptyText)
    return (
      <p className={error ? 'text-[13px] text-bad' : 'text-[13px] text-muted'}>
        {emptyText}
        {error ? ` ${error}` : ''}
      </p>
    );
  return (
    <Select
      label={label}
      value={value != null ? String(value) : ''}
      onChange={ev => onChange(ev.target.value ? Number(ev.target.value) : null)}
      error={error}
      options={[
        { value: '', label: t('community.eventForm.choose') },
        ...opts.map(o => ({ value: String(o.value), label: o.label })),
      ]}
    />
  );
}

/** Common areas from the location tree (`GET /locations`), flattened with their path ("Tower A › Terrace"). */
function LocationSelect({
  value,
  onChange,
  error,
}: {
  value: number | null;
  onChange: (id: number | null) => void;
  error?: string | null;
}) {
  const { t } = useT();
  const flatten = (nodes: LocationNode[], path: string[] = []): Opt[] =>
    nodes.flatMap(n => {
      const here = [...path, n.name];
      return [{ value: n.id, label: n.pathLabel ?? here.join(' › ') }, ...flatten(n.children ?? [], here)];
    });
  return (
    <AsyncSelect
      label={t('community.eventForm.location')}
      loadKey="locations"
      load={async () => flatten(await societySetupService.locations({ status: 'ACTIVE' }))}
      value={value}
      onChange={onChange}
      error={error}
      emptyText={t('community.eventForm.noLocations')}
    />
  );
}

/** My confirmed upcoming amenity bookings (module 18); choosing one fills empty start / end with its times. */
function BookingSelect({
  value,
  current,
  onChange,
  error,
}: {
  value: number | null;
  current: { bookingId: number | null; amenityName: string | null } | null;
  onChange: (id: number | null, startAt?: string, endAt?: string) => void;
  error?: string | null;
}) {
  const { t } = useT();
  const {
    data,
    loading,
    error: loadError,
  } = useLoad(() => amenitiesResidentService.bookings({ scope: 'UPCOMING', limit: 50 }), 'bookings');
  if (loading) return <div className="skeleton h-12 w-full" aria-busy="true" />;
  if (loadError)
    return (
      <p className="text-[13px] text-bad" role="alert">
        {t('community.eventForm.loadFailed')}
        {error ? ` ${error}` : ''}
      </p>
    );
  const confirmed = (data?.items ?? []).filter(b => b.status === 'CONFIRMED');
  const opts: Opt[] = confirmed.map(b => ({
    value: b.id,
    label: `${b.amenityName} · ${formatDateTime(b.startAt)} (${b.bookingNo})`,
  }));
  if (current?.bookingId != null && !opts.some(o => o.value === current.bookingId))
    opts.unshift({
      value: current.bookingId,
      label: current.amenityName ?? t('community.eventForm.currentBooking'),
    });
  if (opts.length === 0)
    return (
      <p className={error ? 'text-[13px] text-bad' : 'text-[13px] text-muted'}>
        {t('community.eventForm.noBookings')}
        {error ? ` ${error}` : ''}
      </p>
    );
  return (
    <Select
      label={t('community.eventForm.booking')}
      value={value != null ? String(value) : ''}
      onChange={ev => {
        const id = ev.target.value ? Number(ev.target.value) : null;
        const b = confirmed.find(x => x.id === id);
        onChange(id, b?.startAt, b?.endAt);
      }}
      error={error}
      options={[
        { value: '', label: t('community.eventForm.choose') },
        ...opts.map(o => ({ value: String(o.value), label: o.label })),
      ]}
    />
  );
}
