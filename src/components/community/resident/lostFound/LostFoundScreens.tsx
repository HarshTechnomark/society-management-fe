'use client';
/**
 * Part c: Lost and found (spec 11.6, US-26-12, BR-26-55 to 57, 6.7). List with All / Lost / Found / Mine, status
 * (open by default, returned, closed, expired), "At the security desk", category and search; detail with photos,
 * place, date and the claim flow: "This is mine" (FOUND) / "I found this" (LOST) with a message, the reporter's claim
 * card (Accept / Reject), "Mark as returned", Withdraw, Close and Delete; report form (Lost or Found, category, title,
 * description, private detail, date within 60 days, place from the location tree or text, security desk switch for
 * Found, 3 photos). Expiry notes on cards and the detail.
 */
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import { PageError, Skeleton } from '@/components/resident/states/States';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Checkbox } from '@/components/ui/Checkbox';
import { Chip } from '@/components/ui/Chip';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { Switch } from '@/components/ui/Switch';
import { Textarea } from '@/components/ui/Textarea';
import { useToast } from '@/components/ui/Toast';
import { useLoad } from '@/hooks/useLoad';
import { useT, type MessageKey } from '@/lib/i18n';
import { residentHref } from '@/lib/resident/routes';
import { lostFoundService } from '@/services/community/lostFound.service';
import { societySetupService } from '@/services/society-setup.service';
import {
  LOST_FOUND_CATEGORIES,
  type LostFoundCategory,
  type LostFoundItem,
  type LostFoundKind,
  type LostFoundListQuery,
} from '@/types/community';
import type { LocationNode } from '@/types/societySetup';
import { ResidentCommunityFrame } from '../ResidentCommunityFrame';
import { CreateLink } from '../Placeholder';
import { formatDate } from '../../format';
import { useCommunityAccess, useCommunityConfig, useCommunityPolling } from '../../hooks';
import {
  CardList,
  ConfirmDialog,
  ErrorLine,
  ExpiryNote,
  FilterTabs,
  TextDialog,
  daysBefore,
  societyToday,
  useCommunityAction,
  useLoadedItem,
} from '../../shared/ActionKit';
import { AuthorChip, StatusChip } from '../../shared/Chips';
import { PhotoGrid, PhotoUploader } from '../../shared/Photos';
import { ReportSheet } from '../../shared/SafetySheets';
import { canStartWrites } from '../marketplace/MarketplaceScreens';

type KindTab = 'ALL' | LostFoundKind | 'MINE';
type StatusFilter = '' | 'RETURNED' | 'CLOSED' | 'EXPIRED';
/** BR-26-55: `happenedOn` today or up to 60 days earlier. */
export const HAPPENED_MAX_DAYS = 60;

/** "Clubhouse, Near the gate" (node name and free text). */
export const placeText = (i: Pick<LostFoundItem, 'locationName' | 'locationText'>) =>
  [i.locationName, i.locationText].filter(Boolean).join(', ');

// ---------------------------------------------------------------- list

export function LostFoundScreen() {
  const { t } = useT();
  const { config } = useCommunityConfig();
  const [tab, setTab] = useState<KindTab>('ALL');
  const [status, setStatus] = useState<StatusFilter>('');
  const [atDesk, setAtDesk] = useState(false);
  const [category, setCategory] = useState<LostFoundCategory | ''>('');
  const [search, setSearch] = useState('');
  const q = search.trim();
  const query: LostFoundListQuery = {
    ...(tab === 'MINE' ? { mine: true } : tab !== 'ALL' ? { kind: tab } : {}),
    ...(status ? { status } : {}),
    ...(atDesk && tab !== 'LOST' ? { heldAtDesk: true } : {}),
    ...(category ? { category } : {}),
    ...(q.length >= 2 ? { q: q.slice(0, 60) } : {}),
  };
  return (
    <ResidentCommunityFrame
      area="lostFound"
      lead={t('community.lostFound.lead')}
      actions={
        canStartWrites(config) ? (
          <CreateLink href="/community/lost-found/new" label={t('community.lostFound.create')} />
        ) : null
      }
    >
      <div className="flex flex-col gap-3">
        <FilterTabs
          tabs={[
            { key: 'ALL', label: t('community.lf.tab.all') },
            { key: 'LOST', label: t('community.lostFound.kind.LOST') },
            { key: 'FOUND', label: t('community.lostFound.kind.FOUND') },
            { key: 'MINE', label: t('community.lf.tab.mine') },
          ]}
          value={tab}
          onChange={setTab}
          label={t('community.lf.filters')}
        />
        <div className="grid grid-cols-2 gap-x-3 min-[900px]:grid-cols-3">
          <div className="col-span-2 min-[900px]:col-span-1">
            <Input
              label={t('community.c.search')}
              type="search"
              value={search}
              maxLength={60}
              onChange={e => setSearch(e.target.value)}
            />
          </div>
          <Select
            label={t('community.c.category')}
            value={category}
            onChange={e => setCategory(e.target.value as LostFoundCategory | '')}
            options={[
              { value: '', label: t('community.c.allCategories') },
              ...LOST_FOUND_CATEGORIES.map(c => ({
                value: c,
                label: t(`community.lf.cat.${c}` as MessageKey),
              })),
            ]}
          />
          <Select
            label={t('community.lf.statusFilter')}
            value={status}
            onChange={e => setStatus(e.target.value as StatusFilter)}
            options={[
              { value: '', label: t('community.lf.status.open') },
              { value: 'RETURNED', label: t('community.status.RETURNED') },
              { value: 'CLOSED', label: t('community.status.CLOSED') },
              { value: 'EXPIRED', label: t('community.status.EXPIRED') },
            ]}
          />
        </div>
        {tab !== 'LOST' && (
          <Checkbox
            label={t('community.lf.atDeskFilter')}
            checked={atDesk}
            onChange={e => setAtDesk(e.target.checked)}
          />
        )}
        <CardList
          grid
          load={() => lostFoundService.list(query)}
          loadKey={JSON.stringify(query)}
          empty={tab === 'MINE' ? t('community.lf.emptyMine') : t('community.lostFound.empty')}
          render={i => <LostFoundCard item={i} />}
        />
      </div>
    </ResidentCommunityFrame>
  );
}

export function LostFoundCard({ item: i }: { item: LostFoundItem }) {
  const { t } = useT();
  const cover = i.photos[0];
  const place = placeText(i);
  return (
    <Link
      href={residentHref(`/community/lost-found/${i.id}`)}
      className="glass flex h-full flex-col overflow-hidden hover:bg-white/80 focus-visible:outline-2"
      data-testid="lostfound-card"
    >
      {cover && (
        // eslint-disable-next-line @next/next/no-img-element -- signed, short-lived file URL
        <img src={cover.url} alt="" loading="lazy" className="aspect-[4/3] w-full object-cover" />
      )}
      <div className="flex flex-1 flex-col gap-1 p-3">
        <span className="flex flex-wrap items-center gap-1.5">
          <Chip tone={i.kind === 'LOST' ? 'warn' : 'info'}>
            {t(`community.lostFound.kind.${i.kind}` as MessageKey)}
          </Chip>
          <Chip tone="neutral">{t(`community.lf.cat.${i.category}` as MessageKey)}</Chip>
          <StatusChip status={i.status} />
        </span>
        <span className="line-clamp-2 text-[14.5px] font-bold break-words">{i.title}</span>
        {place && <span className="text-[12.5px] text-muted">{place}</span>}
        {i.happenedOn && <span className="text-[12.5px] text-muted">{formatDate(i.happenedOn)}</span>}
        {i.heldAtDesk && <span className="text-[12.5px] font-semibold">{t('community.lf.atDesk')}</span>}
        {(i.status === 'OPEN' || i.status === 'CLAIM_PENDING') && <ExpiryNote expiresAt={i.expiresAt} />}
      </div>
    </Link>
  );
}

// ---------------------------------------------------------------- detail

export function LostFoundDetailScreen({ itemId }: { itemId: number }) {
  const { t } = useT();
  const {
    item,
    setItem,
    error,
    reload,
    loaded: data,
  } = useLoadedItem(() => lostFoundService.get(itemId), itemId);
  // the other party acts on the claim: refresh every 30 s while open (no socket client yet)
  useCommunityPolling(reload, !!data);
  return (
    <ResidentCommunityFrame area="lostFound" title={t('community.lostFound.detail')} segments={false}>
      {error ? (
        <PageError error={error} onRetry={reload} />
      ) : !item ? (
        <Skeleton lines={6} card />
      ) : (
        <LostFoundDetail item={item} onChange={setItem} />
      )}
    </ResidentCommunityFrame>
  );
}

type LfDialog =
  null | 'claim' | 'accept' | 'reject' | 'withdraw' | 'returned' | 'close' | 'delete' | 'report';

function LostFoundDetail({
  item: i,
  onChange,
}: {
  item: LostFoundItem;
  onChange: (i: LostFoundItem) => void;
}) {
  const { t } = useT();
  const toast = useToast();
  const router = useRouter();
  const { config } = useCommunityConfig();
  const { can } = useCommunityAccess();
  const [dialog, setDialog] = useState<LfDialog>(null);
  const close = () => setDialog(null);
  const reporter = i.reporter.isMe;
  const claimant = !!i.counterparty?.isMe;
  const place = placeText(i);
  const claimLabel = i.kind === 'FOUND' ? t('community.lf.claimMine') : t('community.lf.claimFound');
  const canClaim = !reporter && i.status === 'OPEN' && !!config?.canWrite;
  const canReturn = i.status === 'CLAIM_ACCEPTED' && (reporter || claimant || can('community.posts.edit'));
  const canWithdraw =
    (claimant && (i.status === 'CLAIM_PENDING' || i.status === 'CLAIM_ACCEPTED')) ||
    (reporter && i.status === 'CLAIM_ACCEPTED');
  const canClose = i.status === 'OPEN' && (reporter || can('community.posts.edit'));
  const canDelete =
    reporter &&
    ['OPEN', 'CLAIM_PENDING', 'CLAIM_ACCEPTED', 'CLOSED', 'EXPIRED', 'RETURNED'].includes(i.status);
  const done = (next: LostFoundItem, msg: string) => {
    onChange(next);
    toast.show(msg, 'success');
  };

  return (
    <div className="grid gap-4 min-[900px]:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      <article className="glass flex min-w-0 flex-col gap-3 p-5" data-testid="lostfound-detail">
        <PhotoGrid photos={i.photos} alt={i.title} strip={i.photos.length > 1} />
        <div className="flex flex-wrap items-center gap-1.5">
          <Chip tone={i.kind === 'LOST' ? 'warn' : 'info'}>
            {t(`community.lostFound.kind.${i.kind}` as MessageKey)}
          </Chip>
          <Chip tone="neutral">{t(`community.lf.cat.${i.category}` as MessageKey)}</Chip>
          <StatusChip status={i.status} />
        </div>
        <h2 className="text-[20px] font-bold break-words">{i.title}</h2>
        {i.description && <p className="text-[15px] break-words whitespace-pre-line">{i.description}</p>}
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-[14px]">
          {place && (
            <>
              <dt className="text-muted">{t('community.lf.place')}</dt>
              <dd>{place}</dd>
            </>
          )}
          {i.happenedOn && (
            <>
              <dt className="text-muted">
                {i.kind === 'LOST' ? t('community.lf.lostOn') : t('community.lf.foundOn')}
              </dt>
              <dd>{formatDate(i.happenedOn)}</dd>
            </>
          )}
        </dl>
        {i.heldAtDesk && <Alert tone="info">{t('community.lf.atDeskText')}</Alert>}
        {reporter && i.verificationNote && (
          <p className="text-[13px]" data-testid="verification-note">
            <span className="font-semibold">{t('community.lf.privateDetail')}: </span>
            {i.verificationNote}
          </p>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <AuthorChip author={i.reporter} />
        </div>
        {(i.status === 'OPEN' || i.status === 'CLAIM_PENDING') && <ExpiryNote expiresAt={i.expiresAt} />}
        {i.status === 'EXPIRED' && <ExpiryNote expiresAt={i.expiresAt} expired />}
      </article>

      <aside className="flex min-w-0 flex-col gap-3">
        {i.status === 'HIDDEN' && reporter && <Alert tone="warn">{t('community.lf.hidden')}</Alert>}
        {i.counterparty && (i.status === 'CLAIM_PENDING' || i.status === 'CLAIM_ACCEPTED') && (
          <section className="glass flex flex-col gap-2 p-5" data-testid="claim-card">
            <h3 className="text-[15px] font-bold">
              {claimant ? t('community.lf.yourClaim') : t('community.lf.claimTitle')}
            </h3>
            {!claimant && <AuthorChip author={i.counterparty} />}
            {claimant && <AuthorChip author={i.reporter} />}
            {i.claimMessage && (
              <p className="text-[14px] break-words whitespace-pre-line">“{i.claimMessage}”</p>
            )}
            <p className="text-[13px] text-muted">
              {i.status === 'CLAIM_PENDING'
                ? claimant
                  ? t('community.lf.waitingReporter')
                  : t('community.lf.claimPendingText')
                : t('community.lf.claimAcceptedText')}
            </p>
            <div className="flex flex-wrap gap-2">
              {reporter && i.status === 'CLAIM_PENDING' && (
                <>
                  <Button size="sm" onClick={() => setDialog('accept')}>
                    {t('community.lf.accept')}
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => setDialog('reject')}>
                    {t('community.lf.reject')}
                  </Button>
                </>
              )}
              {canReturn && (
                <Button size="sm" onClick={() => setDialog('returned')}>
                  {t('community.lf.markReturned')}
                </Button>
              )}
              {canWithdraw && (
                <Button size="sm" variant="ghost" onClick={() => setDialog('withdraw')}>
                  {claimant ? t('community.lf.withdraw') : t('community.lf.reopen')}
                </Button>
              )}
            </div>
          </section>
        )}
        {i.status === 'RETURNED' && <Alert tone="ok">{t('community.lf.returnedText')}</Alert>}
        {!reporter && i.status === 'CLAIM_PENDING' && !claimant && (
          <Alert tone="info">{t('community.err.LOSTFOUND_CLAIM_PENDING')}</Alert>
        )}
        {(canClaim || canClose || canDelete || !reporter) && (
          <section className="glass flex flex-wrap gap-2 p-5" data-testid="lostfound-actions">
            {canClaim && <Button onClick={() => setDialog('claim')}>{claimLabel}</Button>}
            {canClose && (
              <Button size="sm" variant="glass" onClick={() => setDialog('close')}>
                {t('community.lf.close')}
              </Button>
            )}
            {canDelete && (
              <Button size="sm" variant="danger-soft" onClick={() => setDialog('delete')}>
                {t('community.c.delete')}
              </Button>
            )}
            {!reporter && (
              <button
                type="button"
                className="self-center text-[13px] font-semibold text-muted underline"
                onClick={() => setDialog('report')}
              >
                {t('community.c.report')}
              </button>
            )}
          </section>
        )}
        <p className="text-[12.5px] text-muted">{t('community.lf.noPhones')}</p>
      </aside>

      <TextDialog
        open={dialog === 'claim'}
        title={claimLabel}
        description={i.kind === 'FOUND' ? t('community.lf.claimMineLead') : t('community.lf.claimFoundLead')}
        label={t('community.c.message')}
        min={5}
        max={500}
        confirmLabel={t('community.lf.sendClaim')}
        onSubmit={async message =>
          done(await lostFoundService.claim(i.id, { message }), t('community.lf.claimSent'))
        }
        onClose={close}
      />
      <ConfirmDialog
        open={dialog === 'accept'}
        title={t('community.lf.acceptQ')}
        text={t('community.lf.acceptText')}
        confirmLabel={t('community.lf.accept')}
        onConfirm={async () =>
          done(await lostFoundService.accept(i.id, i.version), t('community.lf.accepted'))
        }
        onClose={close}
      />
      <TextDialog
        open={dialog === 'reject'}
        title={t('community.lf.rejectQ')}
        label={t('community.c.noteOptional')}
        max={200}
        confirmLabel={t('community.lf.reject')}
        onSubmit={async note =>
          done(await lostFoundService.reject(i.id, i.version, note || undefined), t('community.lf.rejected'))
        }
        onClose={close}
      />
      <TextDialog
        open={dialog === 'returned'}
        title={t('community.lf.returnedQ')}
        label={t('community.c.noteOptional')}
        max={200}
        confirmLabel={t('community.lf.markReturned')}
        onSubmit={async note =>
          done(
            await lostFoundService.returned(i.id, i.version, note || undefined),
            t('community.lf.returnedDone'),
          )
        }
        onClose={close}
      />
      <ConfirmDialog
        open={dialog === 'withdraw'}
        title={claimant ? t('community.lf.withdrawQ') : t('community.lf.reopenQ')}
        confirmLabel={claimant ? t('community.lf.withdraw') : t('community.lf.reopen')}
        onConfirm={async () => done(await lostFoundService.withdraw(i.id, i.version), t('community.c.saved'))}
        onClose={close}
      />
      <ConfirmDialog
        open={dialog === 'close'}
        title={t('community.lf.closeQ')}
        text={t('community.lf.closeText')}
        confirmLabel={t('community.lf.close')}
        onConfirm={async () => done(await lostFoundService.close(i.id, i.version), t('community.lf.closed'))}
        onClose={close}
      />
      <ConfirmDialog
        open={dialog === 'delete'}
        danger
        title={t('community.lf.deleteQ')}
        text={t('community.c.deleteText')}
        confirmLabel={t('community.c.delete')}
        onConfirm={async () => {
          await lostFoundService.remove(i.id);
          toast.show(t('community.c.deleted'), 'success');
          router.push(residentHref('/community/lost-found'));
        }}
        onClose={close}
      />
      <ReportSheet open={dialog === 'report'} onClose={close} targetType="LOST_FOUND" targetId={i.id} />
    </div>
  );
}

// ---------------------------------------------------------------- report form

/** Every ACTIVE place of the location tree as one list ("A Wing › Floor 3 › Lobby"). */
export function flattenLocations(
  nodes: LocationNode[],
  parent: string[] = [],
): { id: number; label: string }[] {
  return nodes.flatMap(n => {
    const path = [...parent, n.name];
    return [
      { id: n.id, label: n.pathLabel ?? path.join(' › ') },
      ...flattenLocations(n.children ?? [], path),
    ];
  });
}

function LocationSelect({
  value,
  onChange,
}: {
  value: number | null;
  onChange: (id: number | null) => void;
}) {
  const { t } = useT();
  const tree = useLoad(() => societySetupService.locations({ status: 'ACTIVE' }), 'community-locations');
  const options = useMemo(() => flattenLocations(tree.data ?? []), [tree.data]);
  if (tree.loading) return <div className="skeleton mb-4 h-12 w-full" />;
  if (tree.error || options.length === 0) return null;
  return (
    <Select
      label={t('community.lf.placeNode')}
      value={value === null ? '' : String(value)}
      onChange={e => onChange(e.target.value ? Number(e.target.value) : null)}
      options={[
        { value: '', label: t('community.lf.pickPlace') },
        ...options.map(o => ({ value: String(o.id), label: o.label })),
      ]}
    />
  );
}

interface LfErrors {
  title?: string;
  date?: string;
  place?: string;
}

export function LostFoundNewScreen() {
  const { t } = useT();
  const router = useRouter();
  const { config } = useCommunityConfig();
  const act = useCommunityAction();
  const today = societyToday();
  const [kind, setKind] = useState<LostFoundKind>('LOST');
  const [category, setCategory] = useState<LostFoundCategory>('KEYS');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [verification, setVerification] = useState('');
  const [happenedOn, setHappenedOn] = useState(today);
  const [nodeId, setNodeId] = useState<number | null>(null);
  const [placeFree, setPlaceFree] = useState('');
  const [atDesk, setAtDesk] = useState(false);
  const [photoIds, setPhotoIds] = useState<number[]>([]);
  const [uploading, setUploading] = useState(false);
  const [errors, setErrors] = useState<LfErrors>({});
  const [held, setHeld] = useState<LostFoundItem | null>(null);
  const maxPhotos = config?.limits.lostFoundPhotosMax ?? 3;
  const earliest = daysBefore(today, HAPPENED_MAX_DAYS);

  function validate(): LfErrors {
    const e: LfErrors = {};
    const len = title.trim().length;
    if (len < 3 || len > 100) e.title = t('community.c.lengthHint', { min: 3, max: 100 });
    if (!happenedOn || happenedOn > today || happenedOn < earliest) e.date = t('community.lf.dateRange');
    const free = placeFree.trim().length;
    if (nodeId === null && free === 0) e.place = t('community.lf.placeRequired');
    else if (free > 0 && free < 3) e.place = t('community.c.lengthHint', { min: 3, max: 120 });
    return e;
  }

  async function submit() {
    const e = validate();
    setErrors(e);
    if (Object.keys(e).length) return;
    const saved = await act.run(() =>
      lostFoundService.create({
        kind,
        category,
        title: title.trim(),
        happenedOn,
        ...(description.trim() ? { description: description.trim() } : {}),
        ...(verification.trim() ? { verificationNote: verification.trim() } : {}),
        ...(nodeId !== null ? { locationNodeId: nodeId } : {}),
        ...(placeFree.trim() ? { locationText: placeFree.trim() } : {}),
        ...(kind === 'FOUND' && atDesk ? { heldAtDesk: true } : {}),
        ...(photoIds.length ? { photoFileIds: photoIds } : {}),
      }),
    );
    if (!saved) return;
    // a society-word hit is created HIDDEN and checked by the committee (BE README D7)
    if (saved.status === 'HIDDEN') setHeld(saved);
    else router.push(residentHref(`/community/lost-found/${saved.id}`));
  }

  return (
    <ResidentCommunityFrame area="lostFound" title={t('community.lostFound.create')} segments={false}>
      {held ? (
        <div className="glass flex flex-col items-start gap-3 p-5" data-testid="lostfound-held">
          <Alert tone="warn">{t('community.lf.hidden')}</Alert>
          <Link href={residentHref(`/community/lost-found/${held.id}`)} className="font-semibold underline">
            {t('community.lf.openItem')}
          </Link>
        </div>
      ) : (
        <form
          className="glass flex max-w-[720px] flex-col gap-1 p-5"
          data-testid="lostfound-form"
          noValidate
          onSubmit={e => {
            e.preventDefault();
            void submit();
          }}
        >
          <ErrorLine error={act.error} />
          <fieldset className="mb-4">
            <legend className="mb-2 text-[13px] font-semibold">{t('community.lf.kindLabel')}</legend>
            <FilterTabs
              tabs={[
                { key: 'LOST' as const, label: t('community.lf.iLost') },
                { key: 'FOUND' as const, label: t('community.lf.iFound') },
              ]}
              value={kind}
              onChange={setKind}
              label={t('community.lf.kindLabel')}
            />
          </fieldset>
          <Select
            label={t('community.c.category')}
            value={category}
            onChange={e => setCategory(e.target.value as LostFoundCategory)}
            options={LOST_FOUND_CATEGORIES.map(c => ({
              value: c,
              label: t(`community.lf.cat.${c}` as MessageKey),
            }))}
          />
          <Input
            label={t('community.c.title')}
            required
            value={title}
            maxLength={100}
            error={errors.title}
            onChange={e => setTitle(e.target.value)}
          />
          <Textarea
            label={t('community.c.description')}
            value={description}
            maxLength={1000}
            rows={3}
            hint={t('community.c.maxHint', { max: 1000 })}
            onChange={e => setDescription(e.target.value)}
          />
          <Input
            label={t('community.lf.privateDetail')}
            value={verification}
            maxLength={200}
            hint={t('community.lf.privateHint')}
            onChange={e => setVerification(e.target.value)}
          />
          <Input
            label={kind === 'LOST' ? t('community.lf.lostOn') : t('community.lf.foundOn')}
            type="date"
            required
            value={happenedOn}
            min={earliest}
            max={today}
            error={errors.date}
            onChange={e => setHappenedOn(e.target.value)}
          />
          <LocationSelect value={nodeId} onChange={setNodeId} />
          <Input
            label={t('community.lf.placeText')}
            value={placeFree}
            maxLength={120}
            error={errors.place}
            hint={t('community.lf.placeHint')}
            onChange={e => setPlaceFree(e.target.value)}
          />
          {kind === 'FOUND' && (
            <div className="mb-4 flex items-center justify-between gap-3">
              <span className="text-[14px]">{t('community.lf.atDeskSwitch')}</span>
              <Switch checked={atDesk} onChange={setAtDesk} label={t('community.lf.atDeskSwitch')} />
            </div>
          )}
          <div className="mb-4">
            <p className="mb-2 text-[13px] font-semibold">{t('community.c.photos', { max: maxPhotos })}</p>
            <PhotoUploader
              max={maxPhotos}
              value={photoIds}
              onChange={setPhotoIds}
              onBusyChange={setUploading}
            />
          </div>
          <div className="mt-2 flex flex-wrap justify-end gap-2">
            <Button variant="ghost" onClick={() => router.push(residentHref('/community/lost-found'))}>
              {t('community.action.cancel')}
            </Button>
            <Button type="submit" loading={act.busy} disabled={uploading || !canStartWrites(config)}>
              {t('community.lf.submit')}
            </Button>
          </div>
        </form>
      )}
    </ResidentCommunityFrame>
  );
}
