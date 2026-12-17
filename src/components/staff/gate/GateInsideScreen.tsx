'use client';
import { GateLink as Link, HomeButton } from '@/components/gate/shell/GateLink';
import { ApiError } from '@/lib/apiClient';
import { useT } from '@/lib/i18n';
import { useEffect, useState } from 'react';
import { EmptyState } from '@/components/common/EmptyState';
import { ErrorState } from '@/components/common/ErrorState';
import { Card, Page, PageHead } from '@/components/common/PageHead';
import { clockIST } from '@/components/amenities/resident/format';
import { Avatar } from '@/components/access/Avatar';
import { Button, buttonClasses } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { cx } from '@/components/ui/cx';
import { useFeature } from '@/hooks/useFeature';
import { useLoad } from '@/hooks/useLoad';
import { gateStaffService as svc, newClientEventId } from '@/services/staff.gate';
import type { InsidePerson } from '@/types/staff';
import { STAFF_FEATURE, personLabel, plainStaffError } from '../format';
import { GATE_STAFF_PATH, INSIDE_REFRESH_MS, entryOutcome, gateError, type Outcome } from './gateFormat';

const BANNER: Record<Outcome['tone'], string> = {
  ok: 'bg-[#dcefe5] text-[#14583a]',
  warn: 'bg-[#f6e6c9] text-[#6f4200]',
  bad: 'bg-[#f6dcda] text-[#8a1d17]',
};

/** Name, label or flat contains the filter text (case-insensitive). */
export function matchesFilter(p: InsidePerson, f: string): boolean {
  const t = f.trim().toLowerCase();
  if (!t) return true;
  return [p.name, p.label, personLabel(p.label), ...p.units].some(x => x.toLowerCase().includes(t));
}

/** No answer because the tablet is offline (network error, or the browser says so). */
export const isOfflineError = (e: unknown): boolean =>
  (e instanceof ApiError && e.status === 0) ||
  (typeof navigator !== 'undefined' && navigator.onLine === false && !!e);

/** Spec 11.3 Inside now (8.23 `GET /gate/staff/inside`): staff and help inside with time in; Mark out (8.24 OUT). */
export function GateInsideScreen() {
  const { t } = useT();
  const canWrite = useFeature(STAFF_FEATURE.gateEntry);
  const load = useLoad(() => svc.inside(), 'gate-staff-inside');
  const [filter, setFilter] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const { reload } = load;

  useEffect(() => {
    const t = window.setInterval(reload, INSIDE_REFRESH_MS);
    return () => window.clearInterval(t);
  }, [reload]);

  const markOut = async (p: InsidePerson) => {
    const key = `${p.personType}-${p.personId}`;
    setBusy(key);
    setOutcome(null);
    try {
      const r = await svc.entry({
        clientEventId: newClientEventId(),
        personType: p.personType,
        personId: p.personId,
        method: 'GUARD_SEARCH',
        direction: 'OUT',
      });
      setOutcome(entryOutcome(p.name, r));
      reload();
    } catch (x) {
      setOutcome({ tone: 'bad', title: `${p.name}: ${gateError(x)}` });
      reload();
    } finally {
      setBusy(null);
    }
  };

  const data = load.data;
  const staff = (data?.staff ?? []).filter(p => matchesFilter(p, filter));
  const help = (data?.help ?? []).filter(p => matchesFilter(p, filter));

  return (
    <Page>
      <div className="mb-3">
        <HomeButton />
      </div>
      <PageHead
        title="Inside now"
        sub="Society staff and domestic help inside the society, with the time they came in."
        actions={
          <>
            <Button variant="glass" size="sm" onClick={reload}>
              Refresh
            </Button>
            <Link href={GATE_STAFF_PATH} className={buttonClasses('glass', 'sm')}>
              Staff and help entry
            </Link>
          </>
        }
      />
      {outcome && (
        <div
          role={outcome.tone === 'ok' ? 'status' : 'alert'}
          className={cx('mb-4 rounded-2xl px-4 py-3 text-center', BANNER[outcome.tone])}
        >
          <p className="text-[18px] font-bold">{outcome.title}</p>
          {outcome.text && <p className="text-[14px]">{outcome.text}</p>}
        </div>
      )}
      <div className="mb-3 max-w-sm">
        <Input label="Filter by name or flat" value={filter} onChange={e => setFilter(e.target.value)} />
      </div>
      {load.loading && !data ? (
        <div className="skeleton h-48 w-full" />
      ) : load.error && !data && isOfflineError(load.error) ? (
        <div
          role="status"
          className="rounded-2xl bg-[#f6e6c9] p-4 text-[18px] font-semibold text-[#6f4200]"
          data-testid="gate-staff-inside-offline"
        >
          <p>{t('gate.daily.staffInside.offline')}</p>
          <Link href={GATE_STAFF_PATH} className={cx(buttonClasses('glass', 'sm'), 'mt-3')}>
            Staff and help entry
          </Link>
        </div>
      ) : load.error && !data ? (
        <ErrorState error={plainStaffError(load.error)} action={<Button onClick={reload}>Retry</Button>} />
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          <Group
            title="Domestic help"
            people={help}
            canWrite={canWrite}
            busy={busy}
            onOut={p => void markOut(p)}
          />
          <Group
            title="Society staff"
            people={staff}
            canWrite={canWrite}
            busy={busy}
            onOut={p => void markOut(p)}
          />
        </div>
      )}
    </Page>
  );
}

function Group({
  title,
  people,
  canWrite,
  busy,
  onOut,
}: {
  title: string;
  people: InsidePerson[];
  canWrite: boolean;
  busy: string | null;
  onOut: (p: InsidePerson) => void;
}) {
  return (
    <Card title={`${title} (${people.length})`}>
      {people.length === 0 ? (
        <EmptyState title="Nobody inside" />
      ) : (
        <ul aria-label={title} className="flex flex-col gap-2">
          {people.map(p => {
            const key = `${p.personType}-${p.personId}`;
            return (
              <li key={key} className="flex flex-wrap items-center gap-3 rounded-2xl bg-white/60 p-3">
                <Avatar name={p.name} />
                <div className="min-w-0 flex-1">
                  <p className="text-[16px] font-bold">{p.name}</p>
                  <p className="text-[13px] text-muted">
                    {personLabel(p.label)}
                    {p.units.length ? ` · ${p.units.join(', ')}` : ''}
                    {p.gate ? ` · ${p.gate}` : ''}
                  </p>
                </div>
                <p className="text-[15px] font-semibold tabular-nums">In {clockIST(p.inAt)}</p>
                {canWrite && (
                  <Button
                    size="sm"
                    loading={busy === key}
                    aria-label={`Mark ${p.name} out`}
                    onClick={() => onOut(p)}
                  >
                    Mark out
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}
