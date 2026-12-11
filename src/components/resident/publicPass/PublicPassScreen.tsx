'use client';
import type { ReactNode } from 'react';
import { QrCode } from '@/components/auth/QrCode';
import { ErrorState } from '@/components/common/ErrorState';
import { Button } from '@/components/ui/Button';
import { useLoad } from '@/hooks/useLoad';
import { ApiError } from '@/lib/apiClient';
import { timeFormat } from '@/lib/i18n/time';
import { publicPassService, type PublicPass, type PublicPassStatus } from '@/services/publicPass.service';

const TZ = 'Asia/Kolkata';
const when = (iso: string) =>
  timeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
    timeZone: TZ,
  }).format(new Date(iso));
const day = (ymd: string) =>
  timeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(
    new Date(`${ymd}T00:00:00Z`),
  );
/** `'18:30'` → "6:30 pm". */
const clock = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  return timeFormat('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'UTC' }).format(
    new Date(Date.UTC(2000, 0, 1, h, m)),
  );
};

const DAY_NAMES: Record<string, string> = {
  MON: 'Mon',
  TUE: 'Tue',
  WED: 'Wed',
  THU: 'Thu',
  FRI: 'Fri',
  SAT: 'Sat',
  SUN: 'Sun',
};
const days = (list: string[]) =>
  list.length === 7 ? 'Every day' : list.map(d => DAY_NAMES[d] ?? d).join(', ');

const STATUS: Record<PublicPassStatus, [string, string]> = {
  ACTIVE: ['Valid', 'bg-[#dcefe5] text-[#14583a]'],
  USED: ['Already used', 'bg-[#f6e6c9] text-[#6f4200]'],
  EXPIRED: ['Expired', 'bg-[#f6e6c9] text-[#6f4200]'],
  CANCELLED: ['Cancelled', 'bg-[#f6dcda] text-[#8a1d17]'],
};

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-wrap justify-between gap-x-4 gap-y-0.5 border-b border-[var(--line)] py-2.5 text-[15px] last:border-0">
      <dt className="text-muted">{label}</dt>
      <dd className="min-w-0 break-words text-right font-semibold">{children}</dd>
    </div>
  );
}

function PassCard({ p }: { p: PublicPass }) {
  const [label, tone] = STATUS[p.status];
  const recurring = p.passType === 'RECURRING';
  return (
    <section className="glass overflow-hidden" aria-labelledby="pass-title">
      <div className={`px-5 py-4 ${tone}`} data-testid="pass-status">
        <p className="text-[13px] font-semibold uppercase tracking-wide">
          {recurring ? 'Regular gate pass' : 'Gate pass'}
        </p>
        <p className="text-[24px] font-bold leading-tight">{label}</p>
      </div>
      <div className="p-5">
        <p className="text-[13px] text-muted">{p.societyName}</p>
        <h1 id="pass-title" className="mb-4 text-[21px] font-bold">
          {p.visitorName ? `Pass for ${p.visitorName}` : 'Your gate pass'}
        </h1>
        {p.status === 'ACTIVE' && (p.qrToken || p.code) && (
          <div className="mb-4 flex flex-col items-center gap-2 text-center">
            {p.qrToken && (
              <QrCode
                value={p.qrToken}
                label={`QR code of the gate pass${p.visitorName ? ` for ${p.visitorName}` : ''}`}
              />
            )}
            {p.code && (
              <>
                <p className="text-[12.5px] text-muted">Code</p>
                <p
                  className="font-mono text-[30px] font-bold tracking-[0.3em]"
                  data-testid="public-pass-code"
                >
                  {p.code}
                </p>
              </>
            )}
            <p className="text-[14px]">Show this QR code or tell the code to the guard at the gate.</p>
          </div>
        )}
        {p.validText && (
          <p className="mb-2 text-[15px] font-semibold" data-testid="pass-valid-text">
            {p.validText}
          </p>
        )}
        <dl>
          {p.guestCount !== null && <Row label="Guests">{p.guestCount}</Row>}
          {recurring ? (
            <>
              {p.daysOfWeek && p.daysOfWeek.length > 0 && <Row label="Days">{days(p.daysOfWeek)}</Row>}
              {p.windowStart && p.windowEnd && (
                <Row label="Time">
                  {clock(p.windowStart)} to {clock(p.windowEnd)}
                </Row>
              )}
              {p.startDate && <Row label="From">{day(p.startDate)}</Row>}
              {p.endDate && <Row label="Until">{day(p.endDate)}</Row>}
            </>
          ) : (
            !p.validText && (
              <>
                {p.validFrom && <Row label="Valid from">{when(p.validFrom)}</Row>}
                {p.validUntil && <Row label="Valid until">{when(p.validUntil)}</Row>}
              </>
            )
          )}
        </dl>
      </div>
    </section>
  );
}

/** The guest's pass page (no sign-in): code, QR, validity. Unknown, cancelled or old links say so plainly. */
export function PublicPassScreen({ token }: { token: string }) {
  const { data, error, reload } = useLoad(() => publicPassService.get(token), token);
  const gone =
    error instanceof ApiError &&
    (error.status === 404 || error.status === 410 || error.code === 'VALIDATION_FAILED');
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-[560px] flex-col justify-center p-4">
      {data ? (
        <PassCard p={data} />
      ) : gone ? (
        <section className="glass p-6 text-center" aria-labelledby="pass-gone">
          <h1 id="pass-gone" className="mb-2 text-[21px] font-bold">
            This pass link is not valid
          </h1>
          <p className="text-[15px] text-muted">
            The pass may have been cancelled or has expired. Ask the person who invited you for a new one.
          </p>
        </section>
      ) : error ? (
        <div className="glass p-6">
          <ErrorState error={error} title="The pass could not be loaded" />
          <Button className="mt-3" onClick={reload}>
            Try again
          </Button>
        </div>
      ) : (
        <p className="text-center text-muted" aria-busy="true">
          Opening your pass…
        </p>
      )}
    </main>
  );
}
