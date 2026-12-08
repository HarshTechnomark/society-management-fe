'use client';
import Link from 'next/link';
import { Chip } from '@/components/ui/Chip';
import { useLoad } from '@/hooks/useLoad';
import { accountsBalanceService } from '@/services/accountsBalance.service';
import type { TodayBalance } from '@/types/reports';
import { balancePill, drillHref, money } from '../format';
import { useRefreshOn } from './useRefreshOn';

function Part({ label, note, paise }: { label: string; note?: string; paise: number }) {
  return (
    <div className="rounded-xl bg-[rgba(20,35,44,0.05)] px-3 py-2" data-testid="balance-part">
      <p className="text-[12.5px] font-semibold text-muted">{label}</p>
      <p className="text-[15.5px] font-bold tabular-nums">{money(paise)}</p>
      {note && <p className="text-[12px] text-muted">{note}</p>}
    </div>
  );
}

/**
 * Today balance card (spec 11.1, 8.1 `balance`): total in large type with the "Updated hh:mm" pill (Today polls;
 * "Live" once a socket client exists), the four parts, and the last 4 movements from module 13
 * (`GET /society-balance`, background, hidden when it fails). The total opens module 13 Money (`balance.drill`).
 */
export function TodayBalanceCard({
  balance,
  asOf,
  tz,
  live = false,
}: {
  balance: TodayBalance;
  asOf: string;
  tz: string;
  live?: boolean;
}) {
  const href = drillHref(balance.drill) ?? '/admin/accounts';
  const moves = useLoad(() => accountsBalanceService.balance(true).then(b => b.movements.slice(0, 4)));
  useRefreshOn(moves.reload, asOf);
  return (
    <section className="glass mb-4 p-4 sm:p-5" aria-labelledby="today-balance" data-testid="today-balance">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="today-balance" className="text-[15px] font-bold text-muted">
          Society balance
        </h2>
        <Chip tone={live ? 'ok' : 'neutral'}>{balancePill(live, asOf, tz)}</Chip>
      </div>
      <Link
        href={href}
        className="mt-1 block"
        aria-label={`Society balance ${money(balance.totalPaise)}, open Money`}
      >
        <span
          className="text-[32px] font-bold tracking-tight tabular-nums max-[700px]:text-[28px]"
          data-testid="balance-total"
        >
          {money(balance.totalPaise)}
        </span>
      </Link>
      <div className="mt-3 grid grid-cols-2 gap-2 min-[900px]:grid-cols-4">
        <Part label="In bank" paise={balance.inBankPaise} />
        <Part
          label="Reaching bank"
          paise={balance.clearingPaise}
          note="UPI and card, settles next working day"
        />
        <Part label="Cash in hand" paise={balance.cashPaise} />
        <Part label="Cheques in clearing" paise={balance.chequesPaise} />
      </div>
      {moves.data && (
        <ul aria-label="Recent movements" className="mt-3 flex flex-col gap-1">
          {moves.data.length === 0 && <li className="text-[13.5px] text-muted">No movements yet.</li>}
          {moves.data.map(m => (
            <li key={m.journalEntryId} className="flex justify-between gap-2 text-[13.5px]">
              <span className="min-w-0 truncate">{m.label}</span>
              <span
                className={`shrink-0 tabular-nums ${
                  m.direction === 'UP' ? 'text-[#1f6b3a]' : m.direction === 'DOWN' ? 'text-bad' : 'text-muted'
                }`}
              >
                {m.direction === 'MOVE'
                  ? 'Moved'
                  : `${m.direction === 'UP' ? '+' : ''}${money(m.deltaTotalPaise)}`}
              </span>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-3 text-[13.5px]">
        <Link href={href} className="font-semibold underline">
          Open money
        </Link>
      </p>
    </section>
  );
}
