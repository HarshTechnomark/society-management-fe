'use client';
/**
 * New Visitor (spec 27 11.2, BR-27-25, BR-27-48, BR-27-49, BR-27-60): visitor type tiles, flat picker or society
 * office, name, mobile by keypad, purpose chips, vehicle, guest count, optional guest parking, photo into the media
 * queue, the recent visitors strip, then the admit mode.
 *
 * - Send for Approval is online only (`sendDirect`, never queued). Offline, or when the send cannot reach the server,
 *   the screen says "No internet. Call the flat." and offers Phone Approved and, when allowed, Guard Decision.
 * - Phone Approved and Guard Decision go through `recordEvent` (outbox first).
 * - The blacklist is checked on the tablet before every admit (cache FRESH): BLOCK opens the Blacklist Hit takeover,
 *   WATCH and name matches show a warning the guard confirms.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { useGateNavigate } from '@/lib/gate/navigation';
import { useGateEngine, useTakeover, useGateSession } from '@/lib/gate/GateProvider';
import { actorOptions } from '@/lib/gate/session/handover';
import { uuid } from '@/lib/gate/crypto';
import type {
  GuestParking,
  BootstrapBlacklistItem,
  BootstrapUnit,
  Destination,
  VisitorType,
  WalkInBody,
} from '@/types/gate';
import { VISITOR_TYPES } from '@/types/gate';
import { useT, type MessageKey } from '@/lib/i18n';
import { PERMISSIONS } from '@/constants/permissions';
import {
  useCacheFresh,
  useConsoleConfig,
  useDeviceFacts,
  useFeature,
  useGatePermission,
  useOnline,
  useVisitorSettings,
} from '../home/hooks';
import { admitOptions, mobileRequired, photoRequired } from './admitModes';
import { matchBlacklist, type BlacklistMatch } from './blacklist';
import { BlacklistHitCard, type BlacklistHitInfo } from './BlacklistHit';
import { codeKey, failureOf } from './errorText';
import { FlatPicker } from './FlatPicker';
import { Keypad } from './Keypad';
import { maskMobile, normaliseMobile, normaliseVehicle } from './normalise';
import { PhotoCapture } from './PhotoCapture';
import { recentVisitors, type RecentVisitor } from './recent';
import { useUnits } from './useUnits';
import { GuestParkingPicker, guestParkingOf } from '../daily/GuestParkingPicker';
import { HomeButton } from '../shell/GateLink';
import { useResubmit } from '@/lib/gate/resubmit';
import { ResendNote, resendOptions, useResendSource } from '../records/useResendSource';

type Mode = WalkInBody['admitMode'];
type FieldErrors = Partial<
  Record<'name' | 'mobile' | 'unit' | 'vehicle' | 'photo' | 'decidedByName', MessageKey>
>;

const TYPE_ICON: Record<VisitorType, string> = {
  GUEST: '🙋',
  DELIVERY: '📦',
  CAB: '🚕',
  SERVICE: '🔧',
  OTHER: '•',
};
const PURPOSES: MessageKey[] = [
  'gate.visitor.purpose.meeting',
  'gate.visitor.purpose.family',
  'gate.visitor.purpose.repair',
  'gate.visitor.purpose.delivery',
  'gate.visitor.purpose.pickup',
];
const NAME_RE = /^[\p{L}\p{M} .'-]{2,120}$/u;

export function NewVisitorScreen() {
  const { t } = useT();
  const go = useGateNavigate();
  const engine = useGateEngine();
  const resubmit = useResubmit();
  const resend = useResendSource('VISITOR_ENTRY_CREATE');
  const takeover = useTakeover();
  const online = useOnline();
  const fresh = useCacheFresh();
  const settings = useVisitorSettings();
  const config = useConsoleConfig();
  const device = useDeviceFacts();
  const actor = actorOptions(useGateSession());
  const walkInFeature = useFeature('walkIn');
  const parkingFeature = useFeature('guestParking');
  const blacklistFeature = useFeature('blacklist');
  const canCreate = useGatePermission(PERMISSIONS.gate.visitors.create);
  const { units, loading } = useUnits();

  const [type, setType] = useState<VisitorType>('GUEST');
  const [destination, setDestination] = useState<Destination>('UNIT');
  const [unit, setUnit] = useState<BootstrapUnit | null>(null);
  const [name, setName] = useState('');
  const [mobile, setMobile] = useState('');
  const [keypad, setKeypad] = useState(false);
  const [purpose, setPurpose] = useState('');
  const [vehicle, setVehicle] = useState('');
  const [guestCount, setGuestCount] = useState(1);
  const [parking, setParking] = useState<GuestParking | null>(null);
  const [photoLocalId, setPhotoLocalId] = useState<string | null>(null);
  const [askPhoneName, setAskPhoneName] = useState(false);
  const [decidedByName, setDecidedByName] = useState('');
  const [offlineNotice, setOfflineNotice] = useState(false);
  const [warning, setWarning] = useState<{ match: BlacklistMatch; mode: Mode } | null>(null);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<{ key: MessageKey; requestId?: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [recent, setRecent] = useState<RecentVisitor[]>([]);
  const eventId = useRef<string | null>(null);
  // the photo of the form, and the one an outbox item took over (that one belongs to the engine from then on)
  const photoRef = useRef<string | null>(null);
  const handedPhoto = useRef<string | null>(null);
  useEffect(() => {
    photoRef.current = photoLocalId;
  }, [photoLocalId]);
  const dropDraftPhoto = (id: string | null) => {
    if (id && id !== handedPhoto.current) void engine.removePhoto(id).catch(() => undefined);
  };

  // leaving the screen: a photo no entry took is removed (no orphan media rows)
  useEffect(
    () => () => {
      const id = photoRef.current;
      if (id && id !== handedPhoto.current) void engine.removePhoto(id).catch(() => undefined);
    },
    [engine],
  );

  useEffect(() => {
    let live = true;
    void engine
      .listOutbox()
      .then(items => live && setRecent(recentVisitors(items)))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [engine]);

  const options = admitOptions({
    online,
    destination,
    approvalMode: settings?.approvalMode ?? null,
    walkInFeature,
  });
  const needPhoto = photoRequired(type, settings?.capturePhoto ?? false, online);
  const supervisor = config?.settings.emergencyContacts[0] ?? null;
  const unitsById = useMemo(() => new Map(units.map(u => [u.id, u])), [units]);

  const resetForm = () => {
    setUnit(null);
    setName('');
    setMobile('');
    setPurpose('');
    setVehicle('');
    setGuestCount(1);
    setParking(null);
    dropDraftPhoto(photoLocalId);
    setPhotoLocalId(null);
    setAskPhoneName(false);
    setDecidedByName('');
    setOfflineNotice(false);
    setWarning(null);
    setErrors({});
    setFormError(null);
    eventId.current = null;
  };

  const fillFrom = (r: RecentVisitor) => {
    setName(r.name);
    setMobile(r.mobile ?? '');
    setType(r.visitorType);
    setPurpose(r.purpose ?? '');
    setVehicle(r.vehicleNumber ?? '');
    const u = r.unitIds[0] ? unitsById.get(r.unitIds[0]) : undefined;
    if (u) {
      setDestination('UNIT');
      setUnit(u);
    }
  };

  // BR-27-31: "Edit and resubmit" from the Failure Queue opens this screen with the refused entry (set while
  // rendering, once per item, after the flat list is loaded)
  const [prefilled, setPrefilled] = useState<string | null>(null);
  const src = resend.source;
  if (src && !loading && prefilled !== src.clientEventId) {
    setPrefilled(src.clientEventId);
    const p = src.payload ?? {};
    const str = (v: unknown) => (typeof v === 'string' ? v : '');
    if ((VISITOR_TYPES as readonly string[]).includes(str(p.visitorType)))
      setType(p.visitorType as VisitorType);
    setName(str(p.name));
    setMobile(str(p.mobile));
    setPurpose(str(p.purpose));
    setVehicle(str(p.vehicleNumber));
    setGuestCount(typeof p.guestCount === 'number' ? p.guestCount : 1);
    if (p.destination === 'UNIT' || p.destination === 'SOCIETY_OFFICE') setDestination(p.destination);
    const first = Array.isArray(p.unitIds) ? (p.unitIds[0] as number | undefined) : undefined;
    // a flat that is no longer active is not offered: the guard picks the right one
    setUnit(first !== undefined ? (unitsById.get(first) ?? null) : null);
  }

  const validate = (mode: Mode): FieldErrors => {
    const e: FieldErrors = {};
    if (!NAME_RE.test(name.trim())) e.name = 'gate.visitor.err.name';
    if (mobile && !normaliseMobile(mobile)) e.mobile = 'gate.visitor.err.mobile';
    else if (!mobile && mobileRequired(type)) e.mobile = 'gate.visitor.err.mobileRequired';
    if (destination === 'UNIT' && !unit) e.unit = 'gate.visitor.err.unit';
    if (vehicle && !normaliseVehicle(vehicle)) e.vehicle = 'gate.visitor.err.vehicle';
    if (needPhoto && !photoLocalId) e.photo = 'gate.visitor.err.photoRequired';
    if (mode === 'PHONE_APPROVED' && decidedByName.trim().length < 2)
      e.decidedByName = 'gate.visitor.err.decidedBy';
    return e;
  };

  const showBlacklist = (hit: BlacklistHitInfo) =>
    takeover.show({
      kind: 'BLACKLIST',
      assertive: true,
      render: close => (
        <BlacklistHitCard
          hit={hit}
          supervisor={supervisor}
          onDeny={() => {
            close();
            resetForm();
          }}
        />
      ),
    });

  const bodyFor = (mode: Mode): WalkInBody => {
    const m = normaliseMobile(mobile);
    const v = normaliseVehicle(vehicle);
    eventId.current ??= uuid();
    return {
      clientEventId: eventId.current,
      visitorType: type,
      name: name.trim().replace(/\s+/g, ' '),
      ...(m ? { mobile: m } : {}),
      destination,
      ...(destination === 'UNIT' && unit ? { unitIds: [unit.id] } : {}),
      admitMode: mode,
      ...(mode === 'PHONE_APPROVED' ? { decidedByName: decidedByName.trim() } : {}),
      ...(purpose.trim() ? { purpose: purpose.trim() } : {}),
      ...(guestCount > 1 ? { guestCount } : {}),
      ...(v ? { vehicleNumber: v } : {}),
      ...(v && parkingFeature !== false ? guestParkingOf(parking) : {}),
    };
  };

  const fail = (e: unknown) => {
    const f = failureOf(e);
    if (f.code === 'VISITOR_BLACKLISTED')
      return showBlacklist({
        reason: t('gate.blacklist.serverReason'),
        personName: null,
        mobileLast4: null,
        vehicleNumber: null,
      });
    if (f.code === 'OFFLINE') return setOfflineNotice(true);
    const inline: FieldErrors = {};
    for (const field of f.fields ?? []) {
      if (field === 'name') inline.name = 'gate.visitor.err.name';
      else if (field === 'mobile') inline.mobile = 'gate.visitor.err.mobile';
      else if (field === 'unitIds') inline.unit = 'gate.visitor.err.unit';
      else if (field === 'vehicleNumber') inline.vehicle = 'gate.visitor.err.vehicle';
      else if (field === 'decidedByName') inline.decidedByName = 'gate.visitor.err.decidedBy';
      else if (field === 'photoFileId') inline.photo = 'gate.visitor.err.photoRequired';
    }
    if (f.code === 'PHOTO_REQUIRED') inline.photo = 'gate.visitor.err.photoRequired';
    if (f.code === 'PHOTO_UPLOAD_FAILED') inline.photo = 'gate.visitor.err.photoUpload';
    if (f.code === 'MOBILE_REQUIRED') inline.mobile = 'gate.visitor.err.mobileRequired';
    setErrors(inline);
    setFormError({ key: codeKey(f.code), requestId: f.requestId });
  };

  const send = async (mode: Mode) => {
    const body = bodyFor(mode);
    if (mode === 'REQUEST_APPROVAL') {
      const opts = { clientEventId: body.clientEventId, ...(photoLocalId ? { photoLocalId } : {}) };
      const res = await engine.sendDirect('VISITOR_ENTRY_CREATE', body, opts);
      const entry = res.entries[0];
      eventId.current = null;
      // asked online this time: the refused entry is replaced by this request
      if (resend.source)
        await engine
          .discard(resend.source.clientEventId, 'MISTAKE', { linkedClientEventId: body.clientEventId })
          .catch(() => undefined);
      resend.done();
      if (entry) go(`/gate/visitors/${entry.id}${res.callFlat ? '?callFlat=1' : ''}`);
      return;
    }
    if (photoLocalId) handedPhoto.current = photoLocalId;
    const r = await resubmit.record('VISITOR_ENTRY_CREATE', body, {
      clientEventId: body.clientEventId,
      ...(photoLocalId ? { photoLocalId } : {}),
      ...actor,
      ...resendOptions(resend.source),
    });
    resend.done();
    if (r.status === 'REJECTED') {
      const e = r.error ?? { code: 'UNKNOWN_ERROR', status: 0 };
      // the photo was refused on the way: say so, not "take a photo"
      return fail(photoLocalId && e.code === 'PHOTO_REQUIRED' ? { ...e, code: 'PHOTO_UPLOAD_FAILED' } : e);
    }
    resetForm();
    takeover.show({
      kind: 'APPROVED',
      ...(r.photoDropped
        ? { textKey: 'gate.visitor.photo.notSent' as MessageKey }
        : r.status === 'APPLIED' || r.status === 'CONFLICT'
          ? {}
          : { textKey: 'gate.queue.saved' as MessageKey }),
      onClose: () => void go('/gate'),
    });
  };

  const admit = async (mode: Mode, confirmed = false) => {
    setFormError(null);
    const e = validate(mode);
    setErrors(e);
    if (Object.keys(e).length) return;
    setBusy(true);
    try {
      if (!confirmed && blacklistFeature !== false && fresh) {
        const list = await engine.getCache().blacklist();
        const match = await matchBlacklist(
          { mobile, vehicleNumber: vehicle, name },
          list,
          device?.offlineSalt ?? null,
        );
        if (match.block) return showBlacklist(hitOf(match.block));
        if (match.watch.length || match.nameWarnings.length) return setWarning({ match, mode });
      }
      await send(mode);
    } catch (err) {
      fail(err);
    } finally {
      setBusy(false);
    }
  };

  const onPhoneApproved = () => {
    if (!askPhoneName) return setAskPhoneName(true);
    void admit('PHONE_APPROVED');
  };

  if (!canCreate)
    return (
      <main className="p-6" data-testid="gate-new-visitor">
        <p role="alert">{t('gate.visitor.err.permission')}</p>
      </main>
    );

  const fieldError = (k: keyof FieldErrors) =>
    errors[k] ? (
      <p id={`nv-${k}-err`} role="alert" className="font-semibold text-[var(--g-bad)]">
        {t(errors[k]!)}
      </p>
    ) : null;

  return (
    <main
      className="mx-auto flex w-full min-w-0 max-w-5xl flex-col gap-5 p-4 pb-40 md:p-6 md:pb-40"
      data-testid="gate-new-visitor"
    >
      <div className="flex items-center gap-3">
        <HomeButton labelKey="gate.visitor.back" />
        <h1 className="text-[1.75rem] font-bold">{t('gate.visitor.title')}</h1>
      </div>
      {resend.probe}
      <ResendNote source={resend.source} />

      {recent.length > 0 && (
        <section aria-label={t('gate.visitor.recent.title')} className="min-w-0">
          <h2 className="mb-2 text-[1.125rem] font-semibold">{t('gate.visitor.recent.title')}</h2>
          <div className="flex max-w-full gap-[var(--g-gap)] overflow-x-auto pb-1" data-testid="gate-recent">
            {recent.map(r => (
              <button
                key={r.key}
                type="button"
                className="g-btn shrink-0 flex-col !items-start py-2"
                onClick={() => fillFrom(r)}
              >
                <span>{r.name}</span>
                {r.mobile && (
                  <span className="text-[0.875rem] text-[var(--g-muted)]">{maskMobile(r.mobile)}</span>
                )}
              </button>
            ))}
          </div>
        </section>
      )}

      <section aria-label={t('gate.visitor.type.label')}>
        <h2 className="mb-2 text-[1.125rem] font-semibold">{t('gate.visitor.type.label')}</h2>
        <div
          className="flex flex-wrap gap-[var(--g-gap)]"
          role="radiogroup"
          aria-label={t('gate.visitor.type.label')}
        >
          {VISITOR_TYPES.map(vt => (
            <button
              key={vt}
              type="button"
              role="radio"
              aria-checked={type === vt}
              className={`g-btn min-h-[4.5rem] min-w-[8rem] text-[1.125rem] ${type === vt ? 'g-btn-primary' : ''}`}
              onClick={() => setType(vt)}
            >
              <span aria-hidden="true">{TYPE_ICON[vt]}</span> {t(`gate.visitor.type.${vt}` as MessageKey)}
            </button>
          ))}
        </div>
      </section>

      <section aria-label={t('gate.visitor.flat.label')} className="flex flex-col gap-3">
        <div
          className="flex flex-wrap items-center gap-[var(--g-gap)]"
          role="radiogroup"
          aria-label={t('gate.visitor.flat.label')}
        >
          {(['UNIT', 'SOCIETY_OFFICE'] as const).map(d => (
            <button
              key={d}
              type="button"
              role="radio"
              aria-checked={destination === d}
              className={`g-btn ${destination === d ? 'g-btn-primary !min-h-[3rem] !text-base' : ''}`}
              onClick={() => setDestination(d)}
            >
              {t(d === 'UNIT' ? 'gate.visitor.dest.unit' : 'gate.visitor.dest.office')}
            </button>
          ))}
        </div>
        {destination === 'UNIT' &&
          (loading ? (
            <p>{t('gate.visitor.flat.loading')}</p>
          ) : (
            <FlatPicker units={units} value={unit?.id ?? null} onChange={setUnit} />
          ))}
        {fieldError('unit')}
      </section>

      <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
        <label className="flex min-w-0 flex-col gap-2">
          <span className="text-[1.125rem] font-semibold">{t('gate.visitor.name')}</span>
          <input
            value={name}
            onChange={e => setName(e.target.value)}
            autoComplete="off"
            maxLength={120}
            aria-invalid={!!errors.name}
            aria-describedby={errors.name ? 'nv-name-err' : undefined}
            className="g-btn w-full min-w-0 justify-start text-left text-[1.25rem] font-normal"
          />
          {fieldError('name')}
        </label>

        <div className="flex min-w-0 flex-col gap-2">
          <label className="flex min-w-0 flex-col gap-2">
            <span className="text-[1.125rem] font-semibold">
              {t('gate.visitor.mobile')}{' '}
              {mobileRequired(type) ? t('gate.visitor.required') : t('gate.visitor.optional')}
            </span>
            <input
              value={mobile}
              inputMode="numeric"
              autoComplete="off"
              maxLength={13}
              onChange={e => setMobile(e.target.value.replace(/[^\d+]/g, ''))}
              onFocus={() => setKeypad(true)}
              aria-invalid={!!errors.mobile}
              aria-describedby={errors.mobile ? 'nv-mobile-err' : undefined}
              className="g-btn w-full min-w-0 justify-start text-left text-[1.5rem] font-normal tracking-wider"
            />
          </label>
          {fieldError('mobile')}
          {keypad && (
            <Keypad
              value={mobile}
              onChange={setMobile}
              maxLength={10}
              label={t('gate.visitor.mobileKeypad')}
            />
          )}
        </div>
      </div>

      <section className="flex flex-col gap-2" aria-label={t('gate.visitor.purpose.label')}>
        <span className="text-[1.125rem] font-semibold">{t('gate.visitor.purpose.label')}</span>
        <div className="flex flex-wrap gap-[var(--g-gap)]">
          {PURPOSES.map(k => (
            <button
              key={k}
              type="button"
              aria-pressed={purpose === t(k)}
              className={`g-btn ${purpose === t(k) ? 'g-tone-blue' : ''}`}
              onClick={() => setPurpose(purpose === t(k) ? '' : t(k))}
            >
              {t(k)}
            </button>
          ))}
        </div>
        <input
          value={purpose}
          maxLength={120}
          onChange={e => setPurpose(e.target.value)}
          aria-label={t('gate.visitor.purpose.other')}
          placeholder={t('gate.visitor.purpose.other')}
          className="g-btn w-full min-w-0 max-w-md justify-start text-left font-normal"
        />
      </section>

      <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
        <label className="flex min-w-0 flex-col gap-2">
          <span className="text-[1.125rem] font-semibold">
            {t('gate.visitor.vehicle')} {t('gate.visitor.optional')}
          </span>
          <input
            value={vehicle}
            maxLength={20}
            autoCapitalize="characters"
            autoComplete="off"
            onChange={e => setVehicle(e.target.value.toUpperCase())}
            aria-invalid={!!errors.vehicle}
            aria-describedby={errors.vehicle ? 'nv-vehicle-err' : undefined}
            className="g-btn w-full min-w-0 justify-start text-left text-[1.25rem] font-normal tracking-wider"
          />
          {fieldError('vehicle')}
        </label>
        <div className="flex min-w-0 flex-col gap-2">
          <span className="text-[1.125rem] font-semibold" id="nv-guests">
            {t('gate.visitor.guests')}
          </span>
          <div className="flex items-center gap-3" role="group" aria-labelledby="nv-guests">
            <button
              type="button"
              className="g-btn text-[1.5rem]"
              aria-label={t('gate.visitor.guestsLess')}
              disabled={guestCount <= 1}
              onClick={() => setGuestCount(c => Math.max(1, c - 1))}
            >
              −
            </button>
            <output className="min-w-[3rem] text-center text-[1.5rem] font-bold" aria-live="polite">
              {guestCount}
            </output>
            <button
              type="button"
              className="g-btn text-[1.5rem]"
              aria-label={t('gate.visitor.guestsMore')}
              disabled={guestCount >= 20}
              onClick={() => setGuestCount(c => Math.min(20, c + 1))}
            >
              +
            </button>
          </div>
        </div>
      </div>

      {parkingFeature !== false && normaliseVehicle(vehicle) && destination === 'UNIT' && (
        <GuestParkingPicker value={parking} onChange={setParking} />
      )}

      <PhotoCapture photoLocalId={photoLocalId} onChange={setPhotoLocalId} required={needPhoto} />
      {fieldError('photo')}

      {!fresh && blacklistFeature !== false && (
        <p className="g-chip g-tone-amber self-start whitespace-normal" data-testid="gate-blacklist-off">
          ⚠ {t('gate.visitor.blacklistOff')}
        </p>
      )}

      {warning && (
        <section role="alert" className="g-tone-amber rounded-2xl p-4" data-testid="gate-watch-warning">
          <p className="text-[1.25rem] font-bold">⚠ {t('gate.blacklist.watchTitle')}</p>
          {[...warning.match.watch, ...warning.match.nameWarnings].map(i => (
            <p key={i.id}>{t('gate.blacklist.reason', { reason: i.reason })}</p>
          ))}
          <div className="mt-3 flex flex-wrap gap-[var(--g-gap)]">
            <button
              type="button"
              className="g-btn"
              onClick={() => {
                const mode = warning.mode;
                setWarning(null);
                void admit(mode, true);
              }}
            >
              {t('gate.blacklist.continue')}
            </button>
            <button type="button" className="g-btn" onClick={() => setWarning(null)}>
              {t('gate.visitor.cancel')}
            </button>
          </div>
        </section>
      )}

      {formError && (
        <div role="alert" className="g-tone-red rounded-2xl p-4" data-testid="gate-form-error">
          <p className="text-[1.125rem] font-semibold">{t(formError.key)}</p>
          {formError.requestId && (
            <p className="text-[0.875rem]">{t('gate.error.requestId', { id: formError.requestId })}</p>
          )}
        </div>
      )}

      {(offlineNotice || options.request === 'OFFLINE') && (
        <p
          role="status"
          className="g-tone-amber rounded-2xl p-4 text-[1.25rem] font-bold"
          data-testid="gate-call-flat"
        >
          ☎ {t('gate.visitor.noInternetCallFlat')}
        </p>
      )}

      {askPhoneName && (
        <label className="flex min-w-0 flex-col gap-2">
          <span className="text-[1.125rem] font-semibold">{t('gate.visitor.decidedBy')}</span>
          <input
            value={decidedByName}
            maxLength={120}
            autoFocus
            onChange={e => setDecidedByName(e.target.value)}
            aria-invalid={!!errors.decidedByName}
            aria-describedby={errors.decidedByName ? 'nv-decidedByName-err' : undefined}
            className="g-btn w-full min-w-0 max-w-md justify-start text-left text-[1.25rem] font-normal"
          />
          {fieldError('decidedByName')}
        </label>
      )}

      <div
        className="fixed right-0 bottom-0 left-0 z-40 flex flex-wrap justify-center gap-[var(--g-gap)] border-t-[length:var(--g-border-w)] border-[var(--g-line)] bg-[var(--g-bg)] p-3"
        data-testid="gate-admit-bar"
      >
        {options.request === 'AVAILABLE' && !offlineNotice && (
          <button
            type="button"
            className="g-btn g-btn-primary min-w-[14rem] flex-1 md:flex-none"
            disabled={busy}
            onClick={() => void admit('REQUEST_APPROVAL')}
          >
            {t('gate.visitor.mode.request')}
          </button>
        )}
        {options.phone && (
          <button
            type="button"
            className="g-btn g-btn-primary min-w-[14rem] flex-1 md:flex-none"
            disabled={busy}
            onClick={onPhoneApproved}
          >
            ☎ {t('gate.visitor.mode.phone')}
          </button>
        )}
        {options.guard && (
          <button
            type="button"
            className="g-btn g-btn-primary min-w-[14rem] flex-1 md:flex-none"
            disabled={busy}
            onClick={() => void admit('GUARD_DISCRETION')}
          >
            {t('gate.visitor.mode.guard')}
          </button>
        )}
      </div>
    </main>
  );
}

const hitOf = (b: BootstrapBlacklistItem): BlacklistHitInfo => ({
  reason: b.reason,
  personName: b.personName,
  mobileLast4: b.mobileLast4,
  vehicleNumber: b.vehicleNumber,
});
