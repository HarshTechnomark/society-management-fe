'use client';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Card, Page, PageHead } from '@/components/common/PageHead';
import { Gate } from '@/components/setup/Gate';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { PERMISSIONS } from '@/constants/permissions';
import { ApiError } from '@/lib/apiClient';
import {
  parkingVehiclesService as svc,
  type CacheFeed,
  type CacheItem,
  type LookupResult,
} from '@/services/parking.vehicles';
import { PARKING_FEATURE, compactPlate, parkingError } from './format';
import { LookupCard } from './LookupCard';

/** Module 27 syncs the device cache every 15 minutes (8.23). */
export const CACHE_SYNC_MS = 15 * 60_000;
const KEYS = [...'1234567890QWERTYUIOPASDFGHJKLZXCVBNM'];

/**
 * The device cache of BR-19-61, kept in memory for this tab only (never written to browser storage: the module 27
 * console stores it encrypted). `apply` merges a full snapshot or a delta.
 */
export class VehicleCache {
  private rows = new Map<string, CacheItem>();
  since: string | null = null;
  apply(feed: CacheFeed) {
    if (feed.full) this.rows.clear();
    for (const it of feed.items) {
      if (!it.regNo) continue;
      if (it.deleted) this.rows.delete(it.regNo);
      else this.rows.set(it.regNo, it);
    }
    this.since = feed.serverTime || this.since;
  }
  get size() {
    return this.rows.size;
  }
  private toResult(it: CacheItem): LookupResult {
    return {
      kind: 'RESIDENT',
      regNo: it.regNo ?? '',
      vehicleClass: it.vehicleClass,
      make: it.make,
      model: null,
      colour: it.colour,
      status: it.status,
      unitLabel: it.unitLabel,
      slots: it.slots,
      ownerFirstName: it.ownerFirstName,
      stickers: [],
      vehicleId: 0,
      unitId: 0,
    };
  }
  lookup(regNo: string): LookupResult {
    const key = compactPlate(regNo);
    const it = this.rows.get(key);
    return it ? this.toResult(it) : { kind: 'NONE', regNo: key };
  }
  search(q: string): LookupResult[] {
    const key = compactPlate(q);
    return [...this.rows.values()]
      .filter(it => it.regNo?.includes(key))
      .sort((a, b) => Number(b.regNo === key) - Number(a.regNo === key) || a.regNo!.localeCompare(b.regNo!))
      .slice(0, 10)
      .map(it => this.toResult(it));
  }
}

const isOffline = (e: unknown) => e instanceof ApiError && e.status === 0;

type Answer =
  | { mode: 'lookup'; result: LookupResult; offline: boolean }
  | { mode: 'search'; results: LookupResult[]; offline: boolean };

/** Spec 11.3 guard **Vehicle lookup** (module 27 hosts it later): plate keypad, exact lookup, partial search, offline cache. */
export function GateVehicleLookup() {
  return (
    <Gate
      view={PERMISSIONS.gate.vehicles.view}
      feature={PARKING_FEATURE.lookup}
      readable
      title="vehicle lookup"
    >
      <Inner />
    </Gate>
  );
}

function Inner() {
  const [plate, setPlate] = useState('');
  const [busy, setBusy] = useState<'lookup' | 'search' | null>(null);
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cacheSize, setCacheSize] = useState(0);
  const cache = useRef(new VehicleCache());

  useEffect(() => {
    let live = true;
    const sync = () =>
      svc.gateCache(cache.current.since ?? undefined).then(
        feed => {
          if (!live) return;
          cache.current.apply(feed);
          setCacheSize(cache.current.size);
        },
        () => undefined,
      );
    void sync();
    const t = window.setInterval(() => void sync(), CACHE_SYNC_MS);
    return () => {
      live = false;
      window.clearInterval(t);
    };
  }, []);

  const key = compactPlate(plate);
  const canSearch = key.length >= 4 && key.length <= 12;

  const lookup = async (e?: FormEvent) => {
    e?.preventDefault();
    if (!key) return;
    setBusy('lookup');
    setError(null);
    setAnswer(null);
    try {
      setAnswer({ mode: 'lookup', result: await svc.gateLookup(plate.trim()), offline: false });
    } catch (x) {
      if (isOffline(x) && cache.current.size > 0)
        setAnswer({ mode: 'lookup', result: cache.current.lookup(plate), offline: true });
      else setError(parkingError(x));
    } finally {
      setBusy(null);
    }
  };
  const search = async () => {
    if (!canSearch) return;
    setBusy('search');
    setError(null);
    setAnswer(null);
    try {
      setAnswer({ mode: 'search', results: await svc.gateSearch(key), offline: false });
    } catch (x) {
      if (isOffline(x) && cache.current.size > 0)
        setAnswer({ mode: 'search', results: cache.current.search(key), offline: true });
      else setError(parkingError(x));
    } finally {
      setBusy(null);
    }
  };
  const press = (k: string) => setPlate(p => (compactPlate(p).length >= 16 ? p : p + k));

  const callButton = (
    <Button
      size="sm"
      variant="glass"
      disabled
      title="The masked call bridge of the gate console is not available yet."
    >
      Call flat
    </Button>
  );

  return (
    <Page>
      <PageHead title="Vehicle lookup" sub="Check a vehicle number against the society register." />
      <Card>
        <form onSubmit={lookup} aria-label="Look up a vehicle">
          <label htmlFor="plate" className="mb-1.5 block text-[13px] font-semibold">
            Vehicle number
          </label>
          <input
            id="plate"
            value={plate}
            maxLength={16}
            autoComplete="off"
            autoCapitalize="characters"
            placeholder="MH 12 AB 1234"
            onChange={e => setPlate(e.target.value.toUpperCase())}
            className="mb-3 h-16 w-full rounded-2xl border border-[var(--line)] bg-white/70 px-4 text-center font-mono text-[28px] font-bold tracking-widest"
          />
          <div className="mb-3 grid grid-cols-10 gap-1" role="group" aria-label="Plate keypad">
            {KEYS.map(k => (
              <button
                key={k}
                type="button"
                onClick={() => press(k)}
                className="h-12 rounded-xl bg-white/70 text-[18px] font-bold hover:bg-white"
              >
                {k}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setPlate(p => p.slice(0, -1))}
              className="col-span-5 h-12 rounded-xl bg-white/50 text-[15px] font-semibold"
            >
              Delete
            </button>
            <button
              type="button"
              onClick={() => {
                setPlate('');
                setAnswer(null);
                setError(null);
              }}
              className="col-span-5 h-12 rounded-xl bg-white/50 text-[15px] font-semibold"
            >
              Clear
            </button>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" size="md" loading={busy === 'lookup'} disabled={!key}>
              Look up
            </Button>
            <Button
              type="button"
              variant="glass"
              size="md"
              loading={busy === 'search'}
              disabled={!canSearch}
              onClick={() => void search()}
            >
              Search part of the number
            </Button>
          </div>
          <p className="mt-2 text-[12.5px] text-muted">
            Search needs at least 4 characters.{' '}
            {cacheSize > 0 ? `${cacheSize} vehicles are kept for offline use.` : ''}
          </p>
        </form>
      </Card>
      <div className="mt-4" aria-live="polite">
        {error && <Alert tone="bad">{error}</Alert>}
        {answer?.offline && (
          <div className="mb-2">
            <Chip tone="warn">Offline: from the device list</Chip>
          </div>
        )}
        {answer?.mode === 'lookup' && (
          <LookupCard
            large
            result={answer.result}
            offline={answer.offline}
            actions={answer.result.kind === 'RESIDENT' ? callButton : undefined}
          />
        )}
        {answer?.mode === 'search' &&
          (answer.results.length === 0 ? (
            <Alert tone="warn">No registered vehicle matches {key}.</Alert>
          ) : (
            <ul className="flex flex-col gap-2" aria-label="Matching vehicles">
              {answer.results.map(r => (
                <li key={r.regNo}>
                  <LookupCard result={r} offline={answer.offline} />
                </li>
              ))}
            </ul>
          ))}
      </div>
    </Page>
  );
}
