'use client';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { EmptyState } from '@/components/common/EmptyState';
import { ErrorState } from '@/components/common/ErrorState';
import { Card, Page, PageHead } from '@/components/common/PageHead';
import { Button, buttonClasses } from '@/components/ui/Button';
import { Checkbox } from '@/components/ui/Checkbox';
import { Chip } from '@/components/ui/Chip';
import { Select } from '@/components/ui/Select';
import type { MyHelpLink } from '@/types/staff';
import { LINK_STATUS_CHIP, TODAY_CHIP, maskLabel, plainStaffError, slotLabel } from '../format';
import { useMyHelp } from '../hooks';
import { HelpFace } from './ScheduleFields';
import { DAILY_HELP_PATH, helpPath, todayText, useMyHelpCaps } from './daily';

export const EMPTY_TEXT =
  'Add your maid, cook or driver so the gate can let them in and you know when they come and go.';

/** One line of days and slots: "Mon-Sat · 07:30-09:00, 18:30-20:00". */
export function scheduleLine(l: Pick<MyHelpLink, 'schedule'>): string {
  const s = l.schedule;
  const slots = [slotLabel(s.slot1From, s.slot1To), slotLabel(s.slot2From, s.slot2To)].filter(Boolean);
  return `${maskLabel(s.workDaysMask)} · ${slots.join(', ')}`;
}

type Flat = { unitId: number; unitLabel: string };

/** Spec 11.2 Daily help list (8.19): one card per link with today's chip; Add help; tap → detail. */
export function DailyHelpScreen() {
  const caps = useMyHelpCaps();
  const [unitId, setUnitId] = useState('');
  const [includeEnded, setIncludeEnded] = useState(false);
  const q = useMemo(
    () => ({ unitId: unitId ? Number(unitId) : undefined, includeEnded: includeEnded || undefined }),
    [unitId, includeEnded],
  );
  const list = useMyHelp(q);
  const items = list.data;
  // Flats seen in an unfiltered answer: the flat filter stays while one flat is picked.
  const [flats, setFlats] = useState<Flat[]>([]);
  if (items && !unitId) {
    const fresh = items.filter((l, i) => items.findIndex(x => x.unitId === l.unitId) === i);
    if (fresh.some(l => !flats.some(f => f.unitId === l.unitId)))
      setFlats([
        ...flats,
        ...fresh
          .filter(l => !flats.some(f => f.unitId === l.unitId))
          .map(l => ({ unitId: l.unitId, unitLabel: l.unitLabel })),
      ]);
  }
  const many = flats.length > 1;

  return (
    <Page>
      <PageHead
        title="Daily help"
        sub="Your maid, cook, driver and other help: who came today and when."
        actions={
          caps.add ? (
            <Link
              href={unitId ? `${DAILY_HELP_PATH}/add?unitId=${unitId}` : `${DAILY_HELP_PATH}/add`}
              className={buttonClasses('primary', 'sm')}
            >
              Add help
            </Link>
          ) : undefined
        }
      />
      <div className="mb-4 flex flex-wrap items-end gap-3">
        {many && (
          <div className="w-48">
            <Select
              label="Flat"
              value={unitId}
              onChange={e => setUnitId(e.target.value)}
              options={[
                { value: '', label: 'All my flats' },
                ...flats.map(f => ({ value: String(f.unitId), label: f.unitLabel })),
              ]}
            />
          </div>
        )}
        <Checkbox
          label="Show removed help"
          checked={includeEnded}
          onChange={e => setIncludeEnded(e.target.checked)}
        />
      </div>
      {list.loading ? (
        <div className="skeleton h-48 w-full" />
      ) : list.error ? (
        <ErrorState
          error={plainStaffError(list.error)}
          action={<Button onClick={list.reload}>Retry</Button>}
        />
      ) : !items?.length ? (
        <EmptyState
          title="No help added yet"
          text={EMPTY_TEXT}
          action={
            caps.add ? (
              <Link href={`${DAILY_HELP_PATH}/add`} className={buttonClasses('primary', 'sm')}>
                Add help
              </Link>
            ) : undefined
          }
        />
      ) : (
        <ul aria-label="My daily help" className="grid gap-3 sm:grid-cols-2">
          {items.map(l => (
            <li key={l.linkId}>
              <HelpCard link={l} many={many} ratings={caps.ratings} />
            </li>
          ))}
        </ul>
      )}
    </Page>
  );
}

function HelpCard({ link, many, ratings }: { link: MyHelpLink; many: boolean; ratings: boolean }) {
  const today = link.status === 'ACTIVE' ? todayText(link.today) : null;
  const [sLabel, sTone] = LINK_STATUS_CHIP[link.status] ?? [link.status, 'neutral'];
  return (
    <Link
      href={helpPath(link.linkId)}
      aria-label={`${link.help.name}, ${link.unitLabel}`}
      className="block rounded-[22px] focus-visible:outline-2 focus-visible:outline-navy"
    >
      <Card className="h-full transition hover:bg-white/70">
        <HelpFace
          name={link.help.name}
          helpType={link.help.helpType}
          verificationStatus={link.help.verificationStatus}
          rating={ratings ? { avg: link.help.ratingAvg, count: link.help.ratingCount } : null}
        >
          {many && <Chip tone="neutral">{link.unitLabel}</Chip>}
          {link.status !== 'ACTIVE' && <Chip tone={sTone}>{sLabel}</Chip>}
          {today && <Chip tone={TODAY_CHIP[today.state][1]}>{today.text}</Chip>}
        </HelpFace>
        <p className="mt-2 text-[13px] text-muted">{scheduleLine(link)}</p>
        {link.status === 'PENDING_APPROVAL' && (
          <p className="mt-1 text-[12.5px] text-muted">
            The society office has to approve her before the gate lets her in.
          </p>
        )}
      </Card>
    </Link>
  );
}
