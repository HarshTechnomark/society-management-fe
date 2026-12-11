'use client';
import { useState } from 'react';
import { Card, Page, PageHead } from '@/components/common/PageHead';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { useLoad } from '@/hooks/useLoad';
import { useT } from '@/lib/i18n';
import { addDaysIST, todayIST } from '@/lib/indiaDate';
import { useActiveUnit } from '@/lib/resident/units';
import { residentVisitorsService as svc } from '@/services/residentVisitors.service';
import type { VisitorType } from '@/types/visitors';
import { Empty, PageError, Skeleton } from '../states/States';
import {
  VisitorPhoto,
  VisitorsNav,
  dateTimeText,
  timeText,
  useFeatures,
  useSocietyZone,
  visitTone,
} from './common';

const TYPES: VisitorType[] = ['GUEST', 'DELIVERY', 'CAB', 'SERVICE', 'OTHER'];

/** Visitors › History (spec 11.7): past visits of the active flat, by date range and type (last 365 days, BR-17-27). */
export function HistoryScreen() {
  const { t, locale } = useT();
  const zone = useSocietyZone();
  const f = useFeatures();
  const { activeUnitId, loading: unitsLoading } = useActiveUnit();
  const unit = activeUnitId ?? 0;
  const [from, setFrom] = useState(() => addDaysIST(todayIST(), -30));
  const [to, setTo] = useState(() => todayIST());
  const [type, setType] = useState<'' | VisitorType>('');
  const [page, setPage] = useState(1);
  const valid = !!from && !!to && from <= to;
  const list = useLoad(
    () =>
      unit && f?.walkInApproval && valid
        ? svc.visits({ unitId: unit, from, to, page, limit: 20 })
        : Promise.resolve(null),
    `history-${unit}-${from}-${to}-${page}-${!!f?.walkInApproval}`,
  );
  const items = (list.data?.items ?? []).filter(v => !type || v.visitorType === type);

  let body;
  if (!f || (unitsLoading && !unit)) body = <Skeleton lines={5} card />;
  else if (!f.walkInApproval)
    body = <Empty title={t('visitors.unavailable')} text={t('visitors.unavailableText')} />;
  else if (!unit) body = <Empty title={t('shell.flat.none')} />;
  else if (!valid) body = <Empty title={t('visitors.history.badRange')} />;
  else if (list.error) body = <PageError error={list.error} onRetry={list.reload} />;
  else if (list.loading || !list.data) body = <Skeleton lines={5} card />;
  else if (items.length === 0)
    body = (
      <Card>
        <Empty title={t('visitors.history.empty')} />
      </Card>
    );
  else
    body = (
      <Card>
        <ul className="divide-y divide-[var(--line)]" aria-label={t('visitors.nav.history')}>
          {items.map(v => (
            <li key={v.id} className="flex items-center gap-3 py-2.5" data-testid="history-row">
              <VisitorPhoto entryId={v.id} hasPhoto={false} name={v.visitor.name} size={40} />
              <div className="min-w-0 flex-1 text-[14px]">
                <p className="font-semibold">{v.visitor.name}</p>
                <p className="text-[12.5px] text-muted">
                  {t('visitors.type', { type: v.visitorType })} · {dateTimeText(v.createdAt, locale, zone)}
                  {v.checkedOutAt ? ` – ${timeText(v.checkedOutAt, locale, zone)}` : ''}
                  {v.decidedByName ? ` · ${t('visitors.history.by', { name: v.decidedByName })}` : ''}
                </p>
              </div>
              <Chip tone={visitTone(v.status)}>{t('visitors.status', { status: v.status })}</Chip>
            </li>
          ))}
        </ul>
        {list.data.totalPages > 1 && (
          <nav className="mt-3 flex items-center justify-between" aria-label={t('visitors.pages')}>
            <Button size="sm" variant="glass" disabled={page <= 1} onClick={() => setPage(p => p - 1)}>
              {t('visitors.prev')}
            </Button>
            <span className="text-[13px]">{t('visitors.pageOf', { page, total: list.data.totalPages })}</span>
            <Button
              size="sm"
              variant="glass"
              disabled={page >= list.data.totalPages}
              onClick={() => setPage(p => p + 1)}
            >
              {t('visitors.next')}
            </Button>
          </nav>
        )}
      </Card>
    );

  return (
    <Page>
      <PageHead title={t('visitors.history.title')} sub={t('visitors.history.sub')} />
      <VisitorsNav />
      {f?.walkInApproval && (
        <div className="grid grid-cols-2 gap-x-3 min-[700px]:grid-cols-3">
          <Input
            label={t('visitors.history.from')}
            type="date"
            min={addDaysIST(todayIST(), -365)}
            max={todayIST()}
            value={from}
            onChange={e => {
              setFrom(e.target.value);
              setPage(1);
            }}
          />
          <Input
            label={t('visitors.history.to')}
            type="date"
            max={todayIST()}
            value={to}
            onChange={e => {
              setTo(e.target.value);
              setPage(1);
            }}
          />
          <Select
            label={t('visitors.history.type')}
            value={type}
            onChange={e => setType(e.target.value as '' | VisitorType)}
            options={[
              { value: '', label: t('visitors.history.allTypes') },
              ...TYPES.map(v => ({ value: v, label: t('visitors.type', { type: v }) })),
            ]}
          />
        </div>
      )}
      {body}
    </Page>
  );
}
