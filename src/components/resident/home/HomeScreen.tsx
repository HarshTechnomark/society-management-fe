'use client';
/**
 * Home tab `/` (spec 25 section 11.5, BR-25-3, BR-25-4, BR-25-23). One `GET /me/home` call; every card renders by its
 * own status: HIDDEN draws nothing (except the dues line for a family member, 11.11), ERROR shows Retry for that card
 * only, EMPTY shows its empty line. Phone: one column in `layout.cardOrder`; desktop (≥ 1001 px): dues, visitors and
 * snapshot on the left, notices, issues, upcoming and actions on the right. Simple mode: three big buttons, the dues
 * card and the visitor approval banner only.
 */
import Link from 'next/link';
import { useState, type ReactNode } from 'react';
import { Button, buttonClasses } from '@/components/ui/Button';
import { cx } from '@/components/ui/cx';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { ApiError } from '@/lib/apiClient';
import { useT } from '@/lib/i18n';
import { useAppConfig } from '@/lib/resident/appConfig';
import { useOnline } from '@/lib/resident/online';
import { usePreferences } from '@/lib/resident/preferences';
import { residentHref } from '@/lib/resident/routes';
import type { AppFeatures, HomeCard, HomeCardKey, HomeCards, HomeData } from '@/types/resident';
import { DESKTOP_QUERY } from '../shell/ResidentShell';
import { Icon } from '../shell/icons';
import { CardError, LastUpdated, PageError, Skeleton } from '../states/States';
import { errorText } from '../states/errorKey';
import { ApprovalBanner, EmergencyBar, InboxLink, QuickActions, SimpleButtons } from './banners';
import {
  ActionsView,
  CardFrame,
  CommitteeView,
  DailyHelpView,
  DuesManagedByPrimary,
  DuesView,
  IssuesView,
  NoticesView,
  SnapshotView,
  UpcomingView,
  VisitorsView,
} from './cards';
import {
  allowedQuickActions,
  DEFAULT_QUICK_ACTIONS,
  desktopColumn,
  greetingKey,
  greetingPart,
  orderedCards,
} from './model';
import { PushPromptSlot } from './slots';
import { TipsCard } from './TipsCard';
import { useHome } from './useHome';

const TITLE_KEY = {
  dues: 'home.dues.title',
  snapshot: 'home.snapshot.title',
  visitors: 'home.visitors.title',
  notices: 'home.notices.title',
  issues: 'home.issues.title',
  upcoming: 'home.upcoming.title',
  dailyHelp: 'home.dailyHelp.title',
  actions: 'home.actions.title',
  tips: 'home.tips.title',
  committee: 'home.committee.title',
} as const;

type Home = ReturnType<typeof useHome>;

const body = <T,>(c: HomeCard<T> | undefined): (T & { status: 'OK' | 'EMPTY' }) | null =>
  c && (c.status === 'OK' || c.status === 'EMPTY') ? (c as T & { status: 'OK' | 'EMPTY' }) : null;

/** True when nothing but tips has content (first run: "Welcome to <society>"). */
function firstRun(cards: HomeCards): boolean {
  return (Object.keys(cards) as HomeCardKey[])
    .filter(k => !['header', 'layout', 'tips'].includes(k))
    .every(k => cards[k]?.status === 'HIDDEN' || cards[k]?.status === 'EMPTY');
}

export function HomeScreen() {
  const { t } = useT();
  const home = useHome();
  const { config } = useAppConfig();
  const { prefs } = usePreferences();
  const online = useOnline();
  const desktop = useMediaQuery(DESKTOP_QUERY);
  const [hour] = useState(() => new Date().getHours());
  const features: AppFeatures = config?.features ?? {};
  const tz = config?.society?.timezone;

  const data = home.data;
  const header = body(data?.cards.header);
  const layout = body(data?.cards.layout);
  const name = header?.greetingName?.trim() || null;
  const greeting = t(greetingKey(greetingPart(hour), !!name), { name: name ?? '' });
  const simple = layout?.simpleMode ?? prefs?.simpleMode ?? false;

  const title = (
    <div className="flex flex-col gap-3">
      <div className="flex items-start justify-between gap-3">
        <h1 className="text-[26px] font-bold leading-tight tracking-tight min-[1001px]:text-[30px]">
          {greeting}
        </h1>
        <div className="flex shrink-0 items-center gap-2">
          {header && <InboxLink unread={header.unreadNotifications} />}
          {home.hasSociety && (
            <Button
              size="sm"
              variant="glass"
              className="min-h-[44px]"
              disabled={!online}
              loading={home.loading && !!data}
              onClick={() => void home.load(true)}
              aria-label={t('home.refresh')}
            >
              ↻<span className="sr-only min-[1001px]:not-sr-only">{t('home.refresh')}</span>
            </Button>
          )}
        </div>
      </div>
      {!simple && (
        <Link
          href={residentHref('/search')}
          className="glass flex min-h-[48px] items-center gap-2 rounded-full px-4 text-[14.5px] text-muted"
        >
          <Icon name="search" size={18} />
          {t('home.searchPill')}
        </Link>
      )}
      {data && (home.fromCache || !online) && <LastUpdated at={home.loadedAt} ttlMs={5 * 60_000} />}
    </div>
  );

  // BR-25-35: no society or no flat yet → join card
  if (!home.hasSociety || (data && data.unitId === null && config && config.units.length === 0))
    return (
      <Page>
        {title}
        <JoinCard />
      </Page>
    );

  if (!data) {
    if (home.loading || !home.ready)
      return (
        <Page>
          {title}
          <Skeleton card lines={4} />
          <Skeleton card lines={3} />
          <Skeleton card lines={3} />
        </Page>
      );
    // 402: the Home summary is not in the plan; keep the greeting and the quick actions the caller may use
    if (home.error instanceof ApiError && home.error.status === 402)
      return (
        <Page>
          {title}
          <p className="glass p-4 text-[14px] text-muted">{errorText(home.error)}</p>
          <QuickActions keys={allowedQuickActions(DEFAULT_QUICK_ACTIONS, features)} />
        </Page>
      );
    return (
      <Page>
        {title}
        <PageError error={home.error} onRetry={() => void home.load(true)} />
      </Page>
    );
  }

  const visitors = body(data.cards.visitors);
  const pending = visitors?.pending ?? [];
  const top = (
    <>
      {header && <EmergencyBar header={header} />}
      <ApprovalBanner
        pending={pending}
        canDecide={features.walkInApproval !== false}
        online={online}
        drop={home.dropPending}
        refresh={() => void home.refreshCards(['visitors', 'header'])}
      />
    </>
  );

  const render = (k: HomeCardKey) => (
    <HomeCardView
      key={k}
      k={k}
      data={data}
      home={home}
      online={online}
      features={features}
      tz={tz}
      society={config?.society?.name ?? null}
    />
  );

  if (simple)
    return (
      <Page>
        {title}
        {top}
        <SimpleButtons
          visitors={!!features.visitors}
          complaint={!!features.helpdesk}
          sos={features.sos !== false}
        />
        {render('dues')}
        <Link
          href={residentHref('/profile/appearance')}
          className="text-center text-[14px] font-semibold underline"
        >
          {t('home.simple.change')}
        </Link>
      </Page>
    );

  const order = orderedCards(layout?.cardOrder, layout?.hiddenCards);
  const quick = <QuickActions keys={layout?.quickActions ?? []} />;
  const slots = <PushPromptSlot />;

  if (desktop) {
    const left = order.filter(k => desktopColumn(k) === 'left');
    const right = order.filter(k => desktopColumn(k) === 'right');
    return (
      <Page wide>
        {title}
        {top}
        <div
          className="grid grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] items-start gap-4"
          data-testid="home-columns"
        >
          <div className="flex flex-col gap-4" data-testid="home-col-left">
            {left.slice(0, left.indexOf('dues') + 1).map(render)}
            {quick}
            {left.slice(left.indexOf('dues') + 1).map(render)}
          </div>
          <div className="flex flex-col gap-4" data-testid="home-col-right">
            {slots}
            {right.map(render)}
          </div>
        </div>
      </Page>
    );
  }

  const duesAt = order.indexOf('dues');
  return (
    <Page>
      {title}
      {top}
      {order.slice(0, duesAt + 1).map(render)}
      {quick}
      {slots}
      {order.slice(duesAt + 1).map(render)}
    </Page>
  );
}

function Page({ children, wide }: { children: ReactNode; wide?: boolean }) {
  return (
    <div
      className={cx('mx-auto flex w-full flex-col gap-4 px-4 py-4', wide ? 'max-w-[960px]' : 'max-w-[640px]')}
    >
      {children}
    </div>
  );
}

function JoinCard() {
  const { t } = useT();
  return (
    <CardFrame id="join" title={t('home.join.title')}>
      <p className="text-[14px] text-muted">{t('home.join.text')}</p>
      <Link href={residentHref('/join')} className={cx(buttonClasses('primary', 'md'), 'mt-3')}>
        {t('home.join.cta')}
      </Link>
    </CardFrame>
  );
}

/** One card by key and status (BR-25-4). */
function HomeCardView({
  k,
  data,
  home,
  online,
  features,
  tz,
  society,
}: {
  k: HomeCardKey;
  data: HomeData;
  home: Home;
  online: boolean;
  features: AppFeatures;
  tz?: string;
  society: string | null;
}) {
  const { t } = useT();
  const card = data.cards[k];
  if (!card) return null;
  const titleKey = TITLE_KEY[k as keyof typeof TITLE_KEY];
  if (home.refreshing.includes(k)) return <Skeleton card lines={3} />;
  if (card.status === 'HIDDEN')
    return k === 'dues' && card.reason === 'NO_PERMISSION' ? <DuesManagedByPrimary /> : null;
  if (card.status === 'ERROR')
    return (
      <CardError title={titleKey ? t(titleKey) : undefined} onRetry={() => void home.refreshCards([k])} />
    );
  const empty = card.status === 'EMPTY';
  const c = data.cards;
  switch (k) {
    case 'dues':
      return <DuesView card={body(c.dues)!} online={online} empty={empty} />;
    case 'snapshot':
      return <SnapshotView card={body(c.snapshot)!} tz={tz} />;
    case 'visitors':
      return <VisitorsView card={body(c.visitors)!} canInvite={!!features.passes} />;
    case 'notices':
      return <NoticesView card={body(c.notices)!} tz={tz} />;
    case 'issues':
      return <IssuesView card={body(c.issues)!} tz={tz} />;
    case 'upcoming':
      return <UpcomingView card={body(c.upcoming)!} tz={tz} />;
    case 'dailyHelp':
      return <DailyHelpView card={body(c.dailyHelp)!} />;
    case 'actions':
      return <ActionsView card={body(c.actions)!} />;
    case 'tips':
      return (
        <TipsCard
          card={body(c.tips)!}
          welcome={firstRun(c) ? society : null}
          onSimpleMode={() => void home.load(false)}
        />
      );
    case 'committee':
      return <CommitteeView card={body(c.committee)!} />;
    default:
      return null;
  }
}
