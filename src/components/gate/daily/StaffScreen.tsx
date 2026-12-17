'use client';
/**
 * F09 Staff and Help (spec 27 11.2, BR-27-17, BR-27-52, module 20). Search by name or the last 4 digits of the
 * mobile; online also QR scan or the 6-digit passcode. IN and OUT are lane B `STAFF_ENTRY` items (outbox first,
 * `clientEventId` in the body, `occurredAt` = corrected time). Offline the search runs over the cached person cards
 * only (locked unless the cache is FRESH, BR-27-14) and the console keeps IN before OUT for people it knows.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { PERMISSIONS } from '@/constants/permissions';
import { gateClock } from '@/lib/gate/clock';
import { useGateEngine } from '@/lib/gate/GateProvider';
import { useT, type MessageKey } from '@/lib/i18n';
import { gateDailyService } from '@/services/gate/daily.service';
import { useCacheFresh, useOnline } from '../home/hooks';
import { failureOf } from '../visitors/errorText';
import { Keypad } from '../visitors/Keypad';
import { maskMobile } from '../visitors/normalise';
import { DailyScreen, ErrorNote, Field, Row, SavedNote, type ShownError } from './DailyScreen';
import { cachedStaff, rememberStaff } from './engineCache';
import { dailyCodeKey } from './errorText';
import { correctedNow, useActor, useOutbox } from './hooks';
import { allowedDirections, insideState, searchStaffCards } from './rules';
import { ScanButton, type ScanOptions } from './ScanButton';
import type { StaffPerson } from './types';
import { useResubmit } from '@/lib/gate/resubmit';

type Method = 'GUARD_SEARCH' | 'GUARD_QR' | 'GUARD_PASSCODE';
interface Picked {
  card: StaffPerson;
  method: Method;
  fromServer: boolean;
}

export function StaffScreen(props: ScanOptions = {}) {
  return (
    <DailyScreen
      titleKey="gate.daily.staff.title"
      feature="staffEntry"
      perm={PERMISSIONS.gate.staffEntry.create}
      testId="gate-staff"
    >
      <StaffBody {...props} />
    </DailyScreen>
  );
}

function StaffBody(scan: ScanOptions) {
  const { t } = useT();
  const engine = useGateEngine();
  const online = useOnline();
  const fresh = useCacheFresh();
  const [q, setQ] = useState('');
  const [results, setResults] = useState<StaffPerson[] | null>(null);
  const [fromServer, setFromServer] = useState(false);
  const [picked, setPicked] = useState<Picked | null>(null);
  const [passcode, setPasscode] = useState('');
  const [showCode, setShowCode] = useState(false);
  const [error, setError] = useState<ShownError | null>(null);
  const [notice, setNotice] = useState<MessageKey | null>(null);
  const seq = useRef(0);

  const locked = !online && !fresh;

  useEffect(() => {
    const text = q.trim();
    const mine = ++seq.current;
    if (text.length < 2 || locked) {
      void Promise.resolve().then(() => mine === seq.current && setResults(null));
      return;
    }
    const timer = setTimeout(async () => {
      if (online) {
        try {
          const found = await gateDailyService.staffSearch(text);
          const at = correctedNow();
          const last4 = /^\d{4}$/.test(text) ? text : null;
          const old = await cachedStaff(engine).catch(() => []);
          const cards = found.map(c => {
            const prev = old.find(o => o.personType === c.personType && o.personId === c.personId);
            return { ...c, seenAt: at, last4: last4 ?? prev?.last4 ?? null };
          });
          for (const c of cards) await rememberStaff(engine, c).catch(() => undefined);
          if (mine !== seq.current) return;
          setResults(cards);
          setFromServer(true);
          setError(null);
          return;
        } catch (e) {
          const f = failureOf(e);
          if (f.code !== 'OFFLINE' && mine === seq.current)
            setError({ key: dailyCodeKey(f.code), requestId: f.requestId });
        }
      }
      const cards = searchStaffCards(await cachedStaff(engine).catch(() => []), text);
      if (mine !== seq.current) return;
      setResults(cards);
      setFromServer(false);
    }, 300);
    return () => clearTimeout(timer);
  }, [q, online, locked, engine]);

  const lookup = async (by: { qrPayload: string } | { passcode: string }, method: Method) => {
    setError(null);
    setNotice(null);
    try {
      const card = { ...(await gateDailyService.staffLookup(by)), seenAt: correctedNow() };
      await rememberStaff(engine, card).catch(() => undefined);
      setPicked({ card, method, fromServer: true });
      setPasscode('');
      setShowCode(false);
    } catch (e) {
      const f = failureOf(e);
      setError({ key: dailyCodeKey(f.code), requestId: f.requestId });
    }
  };

  if (picked)
    return (
      <PersonPanel
        picked={picked}
        onDone={key => {
          setNotice(key);
          setPicked(null);
          setQ('');
          setResults(null);
        }}
        onBack={() => setPicked(null)}
      />
    );

  return (
    <div className="flex min-w-0 flex-col gap-4">
      {notice && <SavedNote keyName={notice} />}
      {locked && (
        <p role="status" className="g-tone-amber rounded-2xl p-4" data-testid="gate-daily-locked">
          ⚠ {t('gate.daily.locked')}
        </p>
      )}
      {!online && !locked && (
        <p
          role="status"
          className="g-chip g-tone-blue self-start whitespace-normal"
          data-testid="gate-staff-offline"
        >
          ⓘ {t('gate.daily.staff.offline')}
        </p>
      )}
      <input
        type="search"
        value={q}
        disabled={locked}
        onChange={e => setQ(e.target.value)}
        placeholder={t('gate.daily.staff.search')}
        aria-label={t('gate.daily.staff.search')}
        className="g-btn w-full max-w-md min-w-0 justify-start text-left font-normal"
      />
      {online && (
        <div className="flex min-w-0 flex-wrap items-start gap-[var(--g-gap)]">
          <ScanButton
            {...scan}
            onResult={text => void lookup({ qrPayload: text.trim().slice(0, 120) }, 'GUARD_QR')}
          />
          <button type="button" className="g-btn" onClick={() => setShowCode(s => !s)}>
            🔢 {t('gate.daily.staff.passcode')}
          </button>
        </div>
      )}
      {online && showCode && (
        <div className="flex min-w-0 flex-col gap-2" data-testid="gate-staff-passcode">
          <output className="g-chip min-h-[3.5rem] text-[2rem] tracking-[0.4em]">
            {passcode.padEnd(6, '·')}
          </output>
          <Keypad
            value={passcode}
            onChange={setPasscode}
            maxLength={6}
            label={t('gate.daily.staff.passcode')}
          />
          <button
            type="button"
            className="g-btn g-btn-primary max-w-md"
            disabled={passcode.length !== 6}
            onClick={() => void lookup({ passcode }, 'GUARD_PASSCODE')}
          >
            {t('gate.daily.staff.find')}
          </button>
        </div>
      )}
      <ErrorNote error={error} />
      {results !== null &&
        (results.length === 0 ? (
          <p data-testid="gate-staff-empty">
            {t(online ? 'gate.daily.staff.none' : 'gate.daily.staff.noneCached')}
          </p>
        ) : (
          <ul className="flex min-w-0 flex-col gap-[var(--g-gap)]" aria-label={t('gate.daily.staff.results')}>
            {results.map(c => (
              <Row key={`${c.personType}:${c.personId}`} testId="gate-staff-row">
                <div className="min-w-0 flex-1 basis-[12rem]">
                  <p className="text-[1.25rem] font-semibold break-words">{c.name}</p>
                  <p className="text-[var(--g-muted)] break-words">
                    {personKind(t, c)}
                    {c.mobile && ` · ${maskMobile(c.mobile) ?? c.mobile}`}
                  </p>
                </div>
                <button
                  type="button"
                  className="g-btn min-w-[8rem]"
                  onClick={() => {
                    setNotice(null);
                    setPicked({ card: c, method: 'GUARD_SEARCH', fromServer });
                  }}
                >
                  {t('gate.daily.staff.open')}
                </button>
              </Row>
            ))}
          </ul>
        ))}
    </div>
  );
}

const personKind = (t: ReturnType<typeof useT>['t'], c: StaffPerson) =>
  `${c.personType === 'STAFF' ? t('gate.daily.staff.kindStaff') : t('gate.daily.staff.kindHelp')}${c.label ? ` · ${c.label}` : ''}`;

function PersonPanel({
  picked,
  onDone,
  onBack,
}: {
  picked: Picked;
  onDone: (key: MessageKey) => void;
  onBack: () => void;
}) {
  const { t } = useT();
  const engine = useGateEngine();
  const resubmit = useResubmit();
  const online = useOnline();
  const actor = useActor();
  const outbox = useOutbox();
  const { card, fromServer } = picked;
  const [error, setError] = useState<ShownError | null>(null);
  const [needReason, setNeedReason] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);

  const state = useMemo(() => insideState(card, outbox.items, fromServer), [card, outbox.items, fromServer]);
  const allowed = allowedDirections(state);
  const blocked = card.blockReason === 'BLACKLISTED';

  const record = async (direction: 'IN' | 'OUT') => {
    if (needReason && (reason.trim().length < 5 || reason.trim().length > 200)) {
      setError({ key: 'gate.daily.staff.err.reason' });
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const r = await resubmit.record(
        'STAFF_ENTRY',
        {
          clientEventId: '',
          personType: card.personType,
          personId: card.personId,
          method: online ? picked.method : 'GUARD_SEARCH',
          direction,
          occurredAt: gateClock.nowIso(),
          ...(needReason && direction === 'IN' ? { overrideReason: reason.trim() } : {}),
        },
        { ...actor },
        `STAFF_ENTRY:${card.personType}:${card.personId}`,
      );
      if (r.status === 'REJECTED') {
        const f = failureOf(r.error);
        if (f.code === 'VERIFICATION_REQUIRED') setNeedReason(true);
        setError({ key: dailyCodeKey(f.code), requestId: f.requestId });
        return;
      }
      if (r.status === 'APPLIED' || r.status === 'CONFLICT')
        await rememberStaff(engine, { ...card, insideNow: direction === 'IN', seenAt: correctedNow() }).catch(
          () => undefined,
        );
      onDone(
        r.status === 'PENDING' || r.status === 'HELD'
          ? 'gate.queue.saved'
          : direction === 'IN'
            ? 'gate.daily.staff.markedIn'
            : 'gate.daily.staff.markedOut',
      );
    } catch (e) {
      const f = failureOf(e);
      setError({ key: dailyCodeKey(f.code), requestId: f.requestId });
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="flex min-w-0 flex-col gap-4" data-testid="gate-staff-person">
      <article
        className={`flex min-w-0 flex-col gap-2 rounded-2xl p-4 ${blocked ? 'g-tone-red' : 'g-tone-muted'}`}
        role={blocked ? 'alert' : undefined}
      >
        {blocked && <p className="text-[1.5rem] font-extrabold">⛔ {t('gate.daily.staff.blocked')}</p>}
        <p className="text-[1.5rem] font-bold break-words">{card.name}</p>
        <p className="break-words">
          {personKind(t, card)}
          {card.mobile && ` · ${maskMobile(card.mobile) ?? card.mobile}`}
        </p>
        {card.units.length > 0 && (
          <p className="break-words">{t('gate.daily.staff.flats', { flats: card.units.join(', ') })}</p>
        )}
        <div className="flex flex-wrap gap-2">
          <span className="g-chip" data-testid="gate-staff-state">
            {state === 'INSIDE'
              ? `⇤ ${t('gate.daily.staff.inside')}`
              : state === 'OUTSIDE'
                ? `⇥ ${t('gate.daily.staff.outside')}`
                : `? ${t('gate.daily.staff.unknown')}`}
          </span>
          {card.verificationStatus !== 'VERIFIED' && (
            <span className="g-chip g-tone-amber">⚠ {t('gate.daily.staff.notVerified')}</span>
          )}
          {card.stale && <span className="g-chip g-tone-amber">◷ {t('gate.daily.staff.stale')}</span>}
        </div>
        {!card.canEnter && card.blockReason && !blocked && (
          <p className="font-semibold">{t(dailyCodeKey(blockCode(card.blockReason)))}</p>
        )}
      </article>
      {needReason && (
        <Field
          id="st-reason"
          label={t('gate.daily.staff.reason')}
          value={reason}
          onChange={setReason}
          maxLength={200}
        />
      )}
      <ErrorNote error={error} />
      <div className="grid min-w-0 grid-cols-1 gap-[var(--g-gap)] sm:grid-cols-2">
        <button
          type="button"
          className="g-btn g-btn-primary min-w-0"
          disabled={busy || !allowed.in || blocked}
          onClick={() => void record('IN')}
        >
          ⇤ {t('gate.daily.staff.in')}
        </button>
        <button
          type="button"
          className="g-btn g-btn-primary min-w-0"
          disabled={busy || !allowed.out}
          onClick={() => void record('OUT')}
        >
          ⇥ {t('gate.daily.staff.out')}
        </button>
      </div>
      {!allowed.in && <p className="text-[var(--g-muted)]">{t('gate.daily.staff.alreadyIn')}</p>}
      {!allowed.out && <p className="text-[var(--g-muted)]">{t('gate.daily.staff.notIn')}</p>}
      <button type="button" className="g-btn self-start" onClick={onBack}>
        ← {t('gate.daily.back')}
      </button>
    </section>
  );
}

/** Module 20 `blockReason` → the code the error table knows. */
const blockCode = (r: string): string =>
  r === 'NO_ACTIVE_UNITS'
    ? 'HELP_NO_ACTIVE_UNITS'
    : r === 'VERIFICATION_REQUIRED'
      ? 'VERIFICATION_REQUIRED'
      : 'PERSON_NOT_ALLOWED';
