'use client';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type FormEvent } from 'react';
import { ConfirmReason } from '@/components/common/ConfirmReason';
import { Card, Page, PageHead } from '@/components/common/PageHead';
import { QrScanner } from '@/components/amenities/gate/QrScanner';
import { Button, buttonClasses } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Input } from '@/components/ui/Input';
import { cx } from '@/components/ui/cx';
import { useFeature } from '@/hooks/useFeature';
import { ApiError } from '@/lib/apiClient';
import { gateStaffService as svc, newClientEventId } from '@/services/staff.gate';
import type { Direction, GateMethod, GatePerson, PersonType } from '@/types/staff';
import { STAFF_FEATURE } from '../format';
import { PersonCard } from './PersonCard';
import {
  EntryQueue,
  GATE_STAFF_PATH,
  RETRY_MS,
  blockedReason,
  entryOutcome,
  gateError,
  isOffline,
  type Outcome,
} from './gateFormat';

const BANNER: Record<Outcome['tone'], string> = {
  ok: 'bg-[#dcefe5] text-[#14583a]',
  warn: 'bg-[#f6e6c9] text-[#6f4200]',
  bad: 'bg-[#8a1d17] text-white',
};
const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];

const subscribeOnline = (cb: () => void) => {
  window.addEventListener('online', cb);
  window.addEventListener('offline', cb);
  return () => {
    window.removeEventListener('online', cb);
    window.removeEventListener('offline', cb);
  };
};
/** The browser's own idea of the connection (the queue also catches a failed request while "online"). */
export const useOnline = () =>
  useSyncExternalStore(
    subscribeOnline,
    () => navigator.onLine,
    () => true,
  );

/**
 * Spec 11.3 guard Staff and help tab (8.23, 8.24): QR scan, passcode keypad and search resolve a person card; In / Out
 * in one tap; override with a reason when police verification is required; the red Blocked card for blacklisted people
 * (tapping "Alert security" records the attempt and alerts security, BR-20-27); entries that cannot reach the server
 * are kept and sent again with their original time and `clientEventId` (BR-20-28, 29).
 */
export function GateStaffScreen() {
  const canWrite = useFeature(STAFF_FEATURE.gateEntry);
  const selfCheckIn = useFeature(STAFF_FEATURE.selfCheckIn);
  const online = useOnline();
  const [person, setPerson] = useState<GatePerson | null>(null);
  const [method, setMethod] = useState<GateMethod>('GUARD_SEARCH');
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);
  const [passcode, setPasscode] = useState('');
  const [override, setOverride] = useState(false);
  const queue = useRef(new EntryQueue());
  const [queued, setQueued] = useState(0);

  const flush = useCallback(async () => {
    if (!queue.current.size) return;
    const { sent, failed } = await queue.current.flush(svc.entry);
    setQueued(queue.current.size);
    if (sent.length || failed.length) {
      const last = failed.at(-1);
      setOutcome(
        last
          ? { tone: 'bad', title: `${last.entry.name}: not recorded`, text: gateError(last.error) }
          : {
              tone: 'ok',
              title: sent.length === 1 ? '1 saved entry sent' : `${sent.length} saved entries sent`,
              text: sent.map(s => entryOutcome(s.entry.name, s.result).title).join('. '),
            },
      );
    }
  }, []);

  useEffect(() => {
    const onOnline = () => void flush();
    window.addEventListener('online', onOnline);
    const t = window.setInterval(() => void flush(), RETRY_MS);
    return () => {
      window.removeEventListener('online', onOnline);
      window.clearInterval(t);
    };
  }, [flush]);

  const show = (p: GatePerson, m: GateMethod) => {
    setPerson(p);
    setMethod(m);
    setOutcome(null);
  };

  const lookup = async (by: { qrPayload: string } | { passcode: string }, m: GateMethod) => {
    setBusy('lookup');
    setOutcome(null);
    setPerson(null);
    try {
      show(await svc.lookup(by), m);
    } catch (x) {
      setOutcome({ tone: 'bad', title: gateError(x) });
    } finally {
      setBusy(null);
    }
  };

  const scanned = (text: string) => {
    setScanning(false);
    const payload = text.trim();
    if (!payload || payload.length > 120) {
      setOutcome({ tone: 'bad', title: 'This QR code is not a staff or help card' });
      return;
    }
    void lookup({ qrPayload: payload }, 'GUARD_QR');
  };

  const byPasscode = (e?: FormEvent) => {
    e?.preventDefault();
    if (!/^\d{6}$/.test(passcode)) return;
    const code = passcode;
    setPasscode('');
    void lookup({ passcode: code }, 'GUARD_PASSCODE');
  };

  const record = async (direction: Direction, overrideReason?: string) => {
    if (!person) return;
    const p = person;
    const body = {
      clientEventId: newClientEventId(),
      personType: p.personType,
      personId: p.personId,
      method,
      direction,
      ...(overrideReason ? { overrideReason } : {}),
    };
    const tappedAt = new Date().toISOString();
    setBusy(direction);
    setOutcome(null);
    try {
      const r = await svc.entry(body);
      setOutcome(entryOutcome(p.name, r));
      setPerson({ ...p, insideNow: direction === 'IN', openVisitId: direction === 'IN' ? r.visitId : null });
    } catch (x) {
      const code = x instanceof ApiError ? x.code : '';
      if (isOffline(x)) {
        queue.current.add({ body: { ...body, occurredAt: tappedAt }, name: p.name });
        setQueued(queue.current.size);
        setOutcome({
          tone: 'warn',
          title: `${p.name}: saved on this console`,
          text: 'No connection. It is sent with the time it happened as soon as the connection is back.',
        });
      } else if (code === 'PERSON_BLACKLISTED') {
        setPerson({ ...p, canEnter: false, blockReason: 'BLACKLISTED' });
        const reason = blockedReason(x);
        setOutcome({
          tone: 'bad',
          title: 'Blocked. Do not allow entry.',
          text: `${reason ? `${reason}. ` : ''}Security has been alerted.`,
        });
      } else if (code === 'VERIFICATION_REQUIRED') {
        setPerson({ ...p, canEnter: false, blockReason: 'VERIFICATION_REQUIRED' });
        setOverride(true);
      } else {
        if (code === 'ALREADY_INSIDE') setPerson({ ...p, insideNow: true });
        if (code === 'NOT_INSIDE') setPerson({ ...p, insideNow: false });
        setOutcome({
          tone: code === 'ALREADY_INSIDE' || code === 'NOT_INSIDE' ? 'warn' : 'bad',
          title: gateError(x),
        });
      }
    } finally {
      setBusy(null);
    }
  };

  return (
    <Page>
      <PageHead
        title="Staff and help"
        sub="Scan the card, type the passcode or search by name. Then tap In or Out."
        actions={
          <>
            {!online && <Chip tone="warn">Offline</Chip>}
            {queued > 0 && (
              <Button size="sm" variant="glass" onClick={() => void flush()}>
                Send saved entries ({queued})
              </Button>
            )}
            <Link href={`${GATE_STAFF_PATH}/inside`} className={buttonClasses('glass', 'sm')}>
              Inside now
            </Link>
            {selfCheckIn && (
              <Link href={`${GATE_STAFF_PATH}/checkin-code`} className={buttonClasses('glass', 'sm')}>
                Check-in code
              </Link>
            )}
          </>
        }
      />
      {outcome && (
        <div
          role={outcome.tone === 'ok' ? 'status' : 'alert'}
          aria-label="Result"
          className={cx('mb-4 rounded-2xl px-4 py-4 text-center', BANNER[outcome.tone])}
        >
          <p className="text-[22px] font-bold">{outcome.title}</p>
          {outcome.text && <p className="mt-1 text-[15px]">{outcome.text}</p>}
        </div>
      )}
      {person && (
        <div className="mb-4">
          <PersonCard
            person={person}
            actions={
              <CardActions
                person={person}
                canWrite={canWrite}
                busy={busy}
                onRecord={d => void record(d)}
                onOverride={() => setOverride(true)}
                onClose={() => {
                  setPerson(null);
                  setOutcome(null);
                }}
              />
            }
          />
        </div>
      )}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Card or passcode">
          {scanning ? (
            <QrScanner onResult={scanned} onClose={() => setScanning(false)} />
          ) : (
            <Button
              block
              className="h-16 text-[18px]"
              loading={busy === 'lookup'}
              onClick={() => setScanning(true)}
            >
              Scan QR card
            </Button>
          )}
          <form onSubmit={byPasscode} aria-label="Enter passcode" className="mt-4">
            <label htmlFor="staff-passcode" className="mb-1.5 block text-[13px] font-semibold">
              Passcode
            </label>
            <input
              id="staff-passcode"
              value={passcode}
              inputMode="numeric"
              autoComplete="off"
              maxLength={6}
              onChange={e => setPasscode(e.target.value.replace(/\D/g, '').slice(0, 6))}
              className="mb-3 h-16 w-full rounded-2xl border border-[var(--line)] bg-white/70 px-4 text-center font-mono text-[30px] font-bold tracking-[0.4em]"
            />
            <div className="mb-3 grid grid-cols-3 gap-1.5" role="group" aria-label="Passcode keypad">
              {KEYS.map(k => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setPasscode(p => (p.length >= 6 ? p : p + k))}
                  className="h-14 rounded-xl bg-white/70 text-[22px] font-bold hover:bg-white"
                >
                  {k}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setPasscode('')}
                className="h-14 rounded-xl bg-white/50 text-[15px] font-semibold"
              >
                Clear
              </button>
              <button
                type="button"
                onClick={() => setPasscode(p => (p.length >= 6 ? p : `${p}0`))}
                className="h-14 rounded-xl bg-white/70 text-[22px] font-bold hover:bg-white"
              >
                0
              </button>
              <button
                type="button"
                onClick={() => setPasscode(p => p.slice(0, -1))}
                className="h-14 rounded-xl bg-white/50 text-[15px] font-semibold"
              >
                Delete
              </button>
            </div>
            <Button type="submit" block disabled={passcode.length !== 6} loading={busy === 'lookup'}>
              Check passcode
            </Button>
          </form>
        </Card>
        <SearchCard onPick={p => show(p, 'GUARD_SEARCH')} />
      </div>
      <ConfirmReason
        open={override}
        title={
          person
            ? `Let ${person.name} in without police verification?`
            : 'Let in without police verification?'
        }
        description="Write why you are letting this person in. The reason is kept on the visit."
        confirmLabel="Let in"
        variant="primary"
        minLength={5}
        maxLength={200}
        disableUntilValid
        onCancel={() => setOverride(false)}
        onConfirm={async reason => {
          setOverride(false);
          await record('IN', reason);
        }}
      />
    </Page>
  );
}

function CardActions({
  person,
  canWrite,
  busy,
  onRecord,
  onOverride,
  onClose,
}: {
  person: GatePerson;
  canWrite: boolean;
  busy: string | null;
  onRecord: (d: Direction) => void;
  onOverride: () => void;
  onClose: () => void;
}) {
  const blocked = person.blockReason === 'BLACKLISTED' || person.status === 'BLACKLISTED';
  const big = 'h-14 min-w-[140px] text-[18px]';
  return (
    <>
      {canWrite && person.insideNow && (
        <Button className={big} loading={busy === 'OUT'} onClick={() => onRecord('OUT')}>
          Out
        </Button>
      )}
      {canWrite && !person.insideNow && blocked && (
        <Button className={big} variant="glass" loading={busy === 'IN'} onClick={() => onRecord('IN')}>
          Alert security
        </Button>
      )}
      {canWrite && !person.insideNow && !blocked && person.canEnter && (
        <Button className={big} loading={busy === 'IN'} onClick={() => onRecord('IN')}>
          In
        </Button>
      )}
      {canWrite && !person.insideNow && person.blockReason === 'VERIFICATION_REQUIRED' && (
        <Button className={big} variant="gold" loading={busy === 'IN'} onClick={onOverride}>
          Let in with a reason
        </Button>
      )}
      <Button className="h-14" variant={blocked ? 'glass' : 'ghost'} onClick={onClose}>
        Close
      </Button>
    </>
  );
}

/** GET /gate/staff/search: name prefix or the last 4 digits of the mobile, 2 to 40 characters (8.23). */
function SearchCard({ onPick }: { onPick: (p: GatePerson) => void }) {
  const [q, setQ] = useState('');
  const [type, setType] = useState<PersonType | ''>('');
  const [busy, setBusy] = useState(false);
  const [results, setResults] = useState<GatePerson[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const term = q.trim();
  const valid = term.length >= 2 && term.length <= 40;
  const search = async (e: FormEvent) => {
    e.preventDefault();
    if (!valid) return;
    setBusy(true);
    setError(null);
    try {
      setResults(await svc.search(term, type || undefined));
    } catch (x) {
      setResults(null);
      setError(gateError(x));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card title="Search">
      <form onSubmit={search} aria-label="Search staff and help" className="flex flex-col gap-2">
        <Input
          label="Name or last 4 digits of the mobile"
          value={q}
          maxLength={40}
          autoComplete="off"
          onChange={e => setQ(e.target.value)}
        />
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Who">
          {(
            [
              ['', 'Everyone'],
              ['HELP', 'Domestic help'],
              ['STAFF', 'Society staff'],
            ] as const
          ).map(([v, label]) => (
            <button
              key={v}
              type="button"
              aria-pressed={type === v}
              onClick={() => setType(v)}
              className={cx(
                'h-9 rounded-full px-3 text-[13.5px] font-semibold',
                type === v ? 'bg-navy text-[#FDF8EE]' : 'bg-white/60',
              )}
            >
              {label}
            </button>
          ))}
        </div>
        <Button type="submit" disabled={!valid} loading={busy} className="self-start">
          Search
        </Button>
      </form>
      {error && (
        <p role="alert" className="mt-2 text-[13.5px] font-medium text-bad">
          {error}
        </p>
      )}
      {results &&
        (results.length === 0 ? (
          <p className="mt-3 text-[13.5px] text-muted">Nobody matches {term}.</p>
        ) : (
          <ul aria-label="Search results" className="mt-3 flex flex-col gap-2">
            {results.map(p => (
              <li key={`${p.personType}-${p.personId}`}>
                <PersonCard
                  compact
                  person={p}
                  actions={
                    <Button size="sm" onClick={() => onPick(p)} aria-label={`Open ${p.name}`}>
                      Open
                    </Button>
                  }
                />
              </li>
            ))}
          </ul>
        ))}
    </Card>
  );
}
