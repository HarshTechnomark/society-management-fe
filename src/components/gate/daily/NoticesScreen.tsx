'use client';
/**
 * F20 Notices to guards (spec 27 5.7, BE README 9.11): the last 20 from `GET /gate/notices`, pinned first. Read only;
 * the last answer is stored (sealed) for offline reading and replaced on every successful fetch. Text only.
 */
import { useMemo, useState } from 'react';
import { PERMISSIONS } from '@/constants/permissions';
import { useT } from '@/lib/i18n';
import { gateDailyService } from '@/services/gate/daily.service';
import { DailyScreen, ErrorNote, Row, SourceNote, useClock } from './DailyScreen';
import { dailyCodeKey } from './errorText';
import { useCachedList } from './listCache';
import { sortNotices } from './rules';
import type { GateNotice } from './types';

export function NoticesScreen() {
  return (
    <DailyScreen
      titleKey="gate.daily.notices.title"
      perm={PERMISSIONS.gate.visitors.view}
      testId="gate-notices"
    >
      <NoticesBody />
    </DailyScreen>
  );
}

function NoticesBody() {
  const { t } = useT();
  const time = useClock();
  const list = useCachedList<GateNotice[]>('notices', () => gateDailyService.notices());
  const notices = useMemo(() => sortNotices(list.data ?? []), [list.data]);
  const [open, setOpen] = useState<number | null>(null);
  const date = (iso: string) =>
    new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', numberingSystem: 'latn' }).format(
      new Date(iso),
    );

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <SourceNote source={list.source} at={list.at} />
      <ErrorNote
        error={list.error ? { key: dailyCodeKey(list.error.code), requestId: list.error.requestId } : null}
      />
      {list.source === 'loading' ? (
        <p>{t('gate.daily.loading')}</p>
      ) : notices.length === 0 ? (
        list.source !== 'none' && <p data-testid="gate-notices-empty">{t('gate.daily.notices.empty')}</p>
      ) : (
        <ul className="flex min-w-0 flex-col gap-[var(--g-gap)]" aria-label={t('gate.daily.notices.title')}>
          {notices.map(n => (
            <Row key={n.id} testId="gate-notice-row">
              <button
                type="button"
                className="flex w-full min-w-0 flex-col items-start gap-1 text-left"
                aria-expanded={open === n.id}
                onClick={() => setOpen(o => (o === n.id ? null : n.id))}
              >
                <span className="flex min-w-0 flex-wrap items-center gap-2">
                  {n.isPinned && (
                    <span className="g-chip g-tone-blue">📌 {t('gate.daily.notices.pinned')}</span>
                  )}
                  {(n.priority === 'HIGH' || n.priority === 'URGENT') && (
                    <span className="g-chip g-tone-amber">⚠ {t('gate.daily.notices.important')}</span>
                  )}
                  <span className="text-[var(--g-muted)]">
                    {date(n.publishedAt)} {time(n.publishedAt)}
                  </span>
                </span>
                <span className="text-[1.25rem] font-semibold break-words">{n.title}</span>
                <span className={`break-words whitespace-pre-line ${open === n.id ? '' : 'line-clamp-2'}`}>
                  {n.bodyText}
                </span>
              </button>
            </Row>
          ))}
        </ul>
      )}
    </div>
  );
}
