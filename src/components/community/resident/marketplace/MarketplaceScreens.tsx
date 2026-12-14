'use client';
/**
 * Part c: Marketplace (spec 11.4, US-26-10, BR-26-42 to 48, 6.5). Grid with All / Sell / Wanted / Free / My listings,
 * category, search and price range; listing detail with photos, price, condition, seller first name and flat label
 * (never a phone), the BR-26-46 disclaimer, "I'm interested" (Premium `community.contact_privacy_relay` and contact
 * mode CONTACT_REQUEST), report; owner view with Edit, Mark as sold / Given away, Renew (2 at most), Delete and the
 * interest count; create / edit form (5 photos, ₹ → paise, prohibited-item and filter errors, approval hold).
 */
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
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
import { useT, type MessageKey, type MessageValues } from '@/lib/i18n';
import { residentHref } from '@/lib/resident/routes';
import { listingsService } from '@/services/community/listings.service';
import {
  LISTING_CATEGORIES,
  LISTING_TYPES,
  type ItemCondition,
  type Listing,
  type ListingCategory,
  type ListingListQuery,
  type ListingType,
} from '@/types/community';
import { ResidentCommunityFrame } from '../ResidentCommunityFrame';
import { CreateLink } from '../Placeholder';
import { rupees } from '../../format';
import { useCommunityConfig } from '../../hooks';
import {
  CardList,
  ConfirmDialog,
  ErrorLine,
  ExpiryNote,
  FilterTabs,
  TextDialog,
  useCommunityAction,
  useLoadedItem,
} from '../../shared/ActionKit';
import { AuthorChip, RelativeTime, StatusChip } from '../../shared/Chips';
import { PhotoGrid, PhotoUploader } from '../../shared/Photos';
import { ReportSheet } from '../../shared/SafetySheets';

export const CONDITIONS: ItemCondition[] = ['NEW', 'LIKE_NEW', 'GOOD', 'FAIR'];
/** BR-26-42: ₹1 to ₹1,00,000. */
export const PRICE_MIN_PAISE = 100;
export const PRICE_MAX_PAISE = 10_000_000;
export const MAX_RENEWALS = 2;

type MarketTab = 'ALL' | ListingType | 'MINE';
type Tr = (k: MessageKey, v?: MessageValues) => string;

/** "₹3,000", "Free", "Budget ₹2,000" or "Wanted". */
export function listingPrice(l: Pick<Listing, 'listingType' | 'pricePaise'>, t: Tr) {
  if (l.listingType === 'FREE') return t('community.listingType.FREE');
  if (l.listingType === 'BUY')
    return l.pricePaise !== null
      ? t('community.mkt.budget', { price: rupees(l.pricePaise) })
      : t('community.listingType.BUY');
  return rupees(l.pricePaise);
}

/** Rupees typed in the form → paise (null when empty or not a number). */
export function toPaise(raw: string): number | null {
  const v = raw.replace(/[,\s₹]/g, '');
  if (!v) return null;
  const n = Number(v);
  return Number.isFinite(n) ? Math.round(n * 100) : null;
}

/** BR-26-3: starting a listing needs `canWrite` and `canStartPosts` (ROLE_NOT_ALLOWED keeps `canWrite` true). */
export const canStartWrites = (c: { canWrite: boolean; canStartPosts: boolean } | null) =>
  !!c && c.canWrite && c.canStartPosts;

// ---------------------------------------------------------------- list

export function MarketplaceScreen() {
  const { t } = useT();
  const { config } = useCommunityConfig();
  const [tab, setTab] = useState<MarketTab>('ALL');
  const [category, setCategory] = useState<ListingCategory | ''>('');
  const [search, setSearch] = useState('');
  const [min, setMin] = useState('');
  const [max, setMax] = useState('');
  const q = search.trim();
  const minP = toPaise(min);
  const maxP = toPaise(max);
  const query: ListingListQuery = {
    ...(tab === 'MINE' ? { mine: true } : tab !== 'ALL' ? { listingType: tab } : {}),
    ...(category ? { category } : {}),
    ...(q.length >= 2 ? { q: q.slice(0, 60) } : {}),
    ...(minP !== null && minP >= 0 ? { minPricePaise: minP } : {}),
    ...(maxP !== null && maxP >= 0 && (minP === null || maxP >= minP) ? { maxPricePaise: maxP } : {}),
  };
  const tabs: { key: MarketTab; label: string }[] = [
    { key: 'ALL', label: t('community.mkt.tab.all') },
    { key: 'SELL', label: t('community.listingType.SELL') },
    { key: 'BUY', label: t('community.listingType.BUY') },
    { key: 'FREE', label: t('community.listingType.FREE') },
    { key: 'MINE', label: t('community.mkt.tab.mine') },
  ];
  return (
    <ResidentCommunityFrame
      area="marketplace"
      lead={t('community.marketplace.lead')}
      actions={
        canStartWrites(config) ? (
          <CreateLink href="/community/marketplace/new" label={t('community.marketplace.create')} />
        ) : null
      }
    >
      <div className="flex flex-col gap-3">
        <FilterTabs tabs={tabs} value={tab} onChange={setTab} label={t('community.mkt.filters')} />
        <div className="grid grid-cols-2 gap-x-3 min-[900px]:grid-cols-4">
          <div className="col-span-2 min-[900px]:col-span-1">
            <Input
              label={t('community.c.search')}
              type="search"
              value={search}
              maxLength={60}
              onChange={e => setSearch(e.target.value)}
            />
          </div>
          <div className="col-span-2 min-[900px]:col-span-1">
            <Select
              label={t('community.c.category')}
              value={category}
              onChange={e => setCategory(e.target.value as ListingCategory | '')}
              options={[
                { value: '', label: t('community.c.allCategories') },
                ...LISTING_CATEGORIES.map(c => ({
                  value: c,
                  label: t(`community.mkt.cat.${c}` as MessageKey),
                })),
              ]}
            />
          </div>
          <Input
            label={t('community.mkt.minPrice')}
            inputMode="numeric"
            value={min}
            onChange={e => setMin(e.target.value)}
          />
          <Input
            label={t('community.mkt.maxPrice')}
            inputMode="numeric"
            value={max}
            onChange={e => setMax(e.target.value)}
          />
        </div>
        <CardList
          grid
          load={() => listingsService.list(query)}
          loadKey={JSON.stringify(query)}
          empty={tab === 'MINE' ? t('community.mkt.emptyMine') : t('community.marketplace.empty')}
          render={l => <ListingCard listing={l} mine={tab === 'MINE'} />}
        />
      </div>
    </ResidentCommunityFrame>
  );
}

export function ListingCard({ listing: l, mine = false }: { listing: Listing; mine?: boolean }) {
  const { t } = useT();
  const cover = l.photos[0];
  return (
    <Link
      href={residentHref(`/community/marketplace/${l.id}`)}
      className="glass flex h-full flex-col overflow-hidden hover:bg-white/80 focus-visible:outline-2"
      data-testid="listing-card"
    >
      {cover ? (
        // eslint-disable-next-line @next/next/no-img-element -- signed, short-lived file URL
        <img src={cover.url} alt="" loading="lazy" className="aspect-[4/3] w-full object-cover" />
      ) : (
        <div aria-hidden="true" className="aspect-[4/3] w-full bg-[rgba(20,35,44,0.06)]" />
      )}
      <div className="flex flex-1 flex-col gap-1 p-3">
        <span className="flex flex-wrap items-center gap-1.5">
          <Chip tone={l.listingType === 'FREE' ? 'ok' : l.listingType === 'BUY' ? 'info' : 'neutral'}>
            {t(`community.listingType.${l.listingType}` as MessageKey)}
          </Chip>
          {(mine || l.status !== 'ACTIVE') && <StatusChip status={soldLabel(l)} />}
        </span>
        <span className="line-clamp-2 text-[14.5px] font-bold break-words">{l.title}</span>
        <span className="text-[15px] font-semibold">{listingPrice(l, t)}</span>
        {l.seller.unitLabel && <span className="text-[12.5px] text-muted">{l.seller.unitLabel}</span>}
        {(l.status === 'ACTIVE' || l.status === 'EXPIRED') && (
          <ExpiryNote expiresAt={l.expiresAt} expired={l.status === 'EXPIRED'} />
        )}
      </div>
    </Link>
  );
}

// ---------------------------------------------------------------- detail

export function ListingDetailScreen({ listingId }: { listingId: number }) {
  const { t } = useT();
  const { item, setItem, error, reload } = useLoadedItem(() => listingsService.get(listingId), listingId);
  return (
    <ResidentCommunityFrame area="marketplace" title={t('community.marketplace.detail')} segments={false}>
      {error ? (
        <PageError error={error} onRetry={reload} />
      ) : !item ? (
        <Skeleton lines={6} card />
      ) : (
        <ListingDetail listing={item} onChange={setItem} />
      )}
    </ResidentCommunityFrame>
  );
}

function ListingDetail({ listing: l, onChange }: { listing: Listing; onChange: (l: Listing) => void }) {
  const { t } = useT();
  const toast = useToast();
  const router = useRouter();
  const { config } = useCommunityConfig();
  const act = useCommunityAction();
  const [editing, setEditing] = useState(false);
  const [dialog, setDialog] = useState<null | 'sold' | 'delete' | 'interest' | 'report'>(null);
  const [shareMobile, setShareMobile] = useState(false);
  const [sent, setSent] = useState(false);
  const owner = l.seller.isMe;
  const close = () => setDialog(null);

  if (editing)
    return (
      <ListingForm
        initial={l}
        onCancel={() => setEditing(false)}
        onSaved={next => {
          onChange(next);
          setEditing(false);
          toast.show(t('community.c.saved'), 'success');
        }}
      />
    );

  const renewsLeft = Math.max(0, MAX_RENEWALS - l.renewCount);
  const canEdit = owner && (l.status === 'ACTIVE' || l.status === 'PENDING_REVIEW');
  const canSell = owner && l.status === 'ACTIVE';
  const canRenew = owner && (l.status === 'ACTIVE' || l.status === 'EXPIRED') && renewsLeft > 0;
  const canDelete = owner && ['ACTIVE', 'PENDING_REVIEW', 'EXPIRED', 'SOLD'].includes(l.status);
  const relay =
    !owner &&
    l.contactMode === 'CONTACT_REQUEST' &&
    !!config?.contactRequestsEnabled &&
    l.status === 'ACTIVE';

  async function renew() {
    const next = await act.run(() => listingsService.renew(l.id, l.version));
    if (next) {
      onChange(next);
      toast.show(t('community.mkt.renewed'), 'success');
    }
  }

  return (
    <div className="grid gap-4 min-[900px]:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      <article className="glass flex min-w-0 flex-col gap-3 p-5" data-testid="listing-detail">
        <PhotoGrid photos={l.photos} alt={l.title} strip={l.photos.length > 1} />
        <div className="flex flex-wrap items-center gap-1.5">
          <Chip tone="neutral">{t(`community.listingType.${l.listingType}` as MessageKey)}</Chip>
          <Chip tone="neutral">{t(`community.mkt.cat.${l.category}` as MessageKey)}</Chip>
          {l.status !== 'ACTIVE' && <StatusChip status={soldLabel(l)} />}
        </div>
        <h2 className="text-[20px] font-bold break-words">{l.title}</h2>
        <p className="text-[18px] font-semibold" data-testid="listing-price">
          {listingPrice(l, t)}
          {l.listingType === 'SELL' && l.isNegotiable && (
            <span className="ml-2 text-[13px] font-medium text-muted">{t('community.mkt.negotiable')}</span>
          )}
        </p>
        {l.itemCondition && (
          <p className="text-[14px]">
            {t('community.mkt.condition')}: {t(`community.mkt.cond.${l.itemCondition}` as MessageKey)}
          </p>
        )}
        {l.description && <p className="text-[15px] break-words whitespace-pre-line">{l.description}</p>}
        <div className="flex flex-wrap items-center gap-2">
          <AuthorChip author={l.seller} />
          <RelativeTime iso={l.publishedAt} />
        </div>
        {(l.status === 'ACTIVE' || l.status === 'EXPIRED') && (
          <ExpiryNote expiresAt={l.expiresAt} expired={l.status === 'EXPIRED'} />
        )}
        <p className="text-[12.5px] text-muted" data-testid="listing-disclaimer">
          {l.disclaimer || t('community.mkt.disclaimer')}
        </p>
      </article>

      <aside className="flex min-w-0 flex-col gap-3">
        <ErrorLine error={act.error} />
        {owner ? (
          <section className="glass flex flex-col gap-3 p-5" data-testid="listing-owner">
            <h3 className="text-[15px] font-bold">{t('community.mkt.yourListing')}</h3>
            {l.status === 'PENDING_REVIEW' && <Alert tone="warn">{t('community.mkt.held')}</Alert>}
            {l.statusReason && (l.status === 'HIDDEN' || l.status === 'REMOVED') && (
              <Alert tone="bad">{t('community.c.reason', { reason: l.statusReason })}</Alert>
            )}
            {l.interestCount !== null && (
              <p className="text-[14px]">{t('community.mkt.interestCount', { count: l.interestCount })}</p>
            )}
            <div className="flex flex-wrap gap-2">
              {canEdit && (
                <Button size="sm" variant="glass" onClick={() => setEditing(true)}>
                  {t('community.c.edit')}
                </Button>
              )}
              {canSell && (
                <Button size="sm" onClick={() => setDialog('sold')}>
                  {l.listingType === 'FREE' ? t('community.mkt.markGiven') : t('community.mkt.markSold')}
                </Button>
              )}
              {canRenew && (
                <Button size="sm" variant="glass" loading={act.busy} onClick={() => void renew()}>
                  {t('community.mkt.renew')}
                </Button>
              )}
              {canDelete && (
                <Button size="sm" variant="danger-soft" onClick={() => setDialog('delete')}>
                  {t('community.c.delete')}
                </Button>
              )}
            </div>
            {(l.status === 'ACTIVE' || l.status === 'EXPIRED') && (
              <p className="text-[12.5px] text-muted" data-testid="renewals-left">
                {t('community.mkt.renewalsLeft', { count: renewsLeft })}
              </p>
            )}
          </section>
        ) : (
          <section className="glass flex flex-col gap-3 p-5" data-testid="listing-contact">
            <h3 className="text-[15px] font-bold">{t('community.mkt.contact')}</h3>
            {relay ? (
              <>
                <p className="text-[13.5px] text-muted">{t('community.mkt.relayLead')}</p>
                {sent ? (
                  <Alert tone="ok">{t('community.mkt.interestSent')}</Alert>
                ) : (
                  <Button onClick={() => setDialog('interest')} disabled={!config?.canWrite}>
                    {t('community.mkt.interested')}
                  </Button>
                )}
              </>
            ) : (
              <p className="text-[14px]">
                {l.seller.unitLabel
                  ? t('community.mkt.contactFlat', { flat: l.seller.unitLabel })
                  : t('community.mkt.contactNoFlat')}
              </p>
            )}
            <button
              type="button"
              className="self-start text-[13px] font-semibold text-muted underline"
              onClick={() => setDialog('report')}
            >
              {t('community.c.report')}
            </button>
          </section>
        )}
      </aside>

      <ConfirmDialog
        open={dialog === 'sold'}
        title={l.listingType === 'FREE' ? t('community.mkt.markGivenQ') : t('community.mkt.markSoldQ')}
        text={t('community.mkt.markSoldText')}
        confirmLabel={l.listingType === 'FREE' ? t('community.mkt.markGiven') : t('community.mkt.markSold')}
        onConfirm={async () => onChange(await listingsService.markSold(l.id, l.version))}
        onClose={close}
      />
      <ConfirmDialog
        open={dialog === 'delete'}
        danger
        title={t('community.mkt.deleteQ')}
        text={t('community.c.deleteText')}
        confirmLabel={t('community.c.delete')}
        onConfirm={async () => {
          await listingsService.remove(l.id);
          toast.show(t('community.c.deleted'), 'success');
          router.push(residentHref('/community/marketplace'));
        }}
        onClose={close}
      />
      <TextDialog
        open={dialog === 'interest'}
        title={t('community.mkt.interested')}
        description={t('community.mkt.interestLead')}
        label={t('community.c.message')}
        min={3}
        max={200}
        confirmLabel={t('community.mkt.sendRequest')}
        onSubmit={async message => {
          await listingsService.interest(l.id, { message, ...(shareMobile ? { shareMobile: true } : {}) });
          setSent(true);
          setShareMobile(false);
          toast.show(t('community.mkt.interestSent'), 'success');
        }}
        onClose={close}
      >
        <Checkbox
          className="mt-3"
          label={t('community.mkt.shareMobile')}
          checked={shareMobile}
          onChange={e => setShareMobile(e.target.checked)}
        />
      </TextDialog>
      <ReportSheet open={dialog === 'report'} onClose={close} targetType="LISTING" targetId={l.id} />
    </div>
  );
}

/** "Given away" instead of "Sold" for a free item (BR-26-45). */
const soldLabel = (l: Listing) => (l.status === 'SOLD' && l.listingType === 'FREE' ? 'GIVEN_AWAY' : l.status);

// ---------------------------------------------------------------- create / edit

export function ListingNewScreen() {
  const { t } = useT();
  const router = useRouter();
  const [held, setHeld] = useState<Listing | null>(null);
  return (
    <ResidentCommunityFrame area="marketplace" title={t('community.marketplace.create')} segments={false}>
      {held ? (
        <div className="glass flex flex-col items-start gap-3 p-5" data-testid="listing-held">
          <Alert tone="warn">{t('community.mkt.heldCreated')}</Alert>
          <Link href={residentHref(`/community/marketplace/${held.id}`)} className="font-semibold underline">
            {t('community.mkt.openListing')}
          </Link>
        </div>
      ) : (
        <ListingForm
          onCancel={() => router.push(residentHref('/community/marketplace'))}
          onSaved={l =>
            l.status === 'PENDING_REVIEW'
              ? setHeld(l)
              : router.push(residentHref(`/community/marketplace/${l.id}`))
          }
        />
      )}
    </ResidentCommunityFrame>
  );
}

interface FormErrors {
  title?: string;
  price?: string;
  condition?: string;
}

export function ListingForm({
  initial,
  onSaved,
  onCancel,
}: {
  initial?: Listing;
  onSaved: (l: Listing) => void;
  onCancel: () => void;
}) {
  const { t } = useT();
  const { config } = useCommunityConfig();
  const act = useCommunityAction();
  const [type, setType] = useState<ListingType>(initial?.listingType ?? 'SELL');
  const [category, setCategory] = useState<ListingCategory>(initial?.category ?? 'FURNITURE');
  const [title, setTitle] = useState(initial?.title ?? '');
  const [description, setDescription] = useState(initial?.description ?? '');
  const [price, setPrice] = useState(initial?.pricePaise != null ? String(initial.pricePaise / 100) : '');
  const [negotiable, setNegotiable] = useState(initial?.isNegotiable ?? false);
  const [condition, setCondition] = useState<ItemCondition | ''>(initial?.itemCondition ?? '');
  const [photoIds, setPhotoIds] = useState<number[]>(initial?.photos.map(p => p.fileId) ?? []);
  const [uploading, setUploading] = useState(false);
  const [relay, setRelay] = useState(initial?.contactMode === 'CONTACT_REQUEST');
  const [errors, setErrors] = useState<FormErrors>({});
  const maxPhotos = config?.limits.listingPhotosMax ?? 5;
  const allowed = initial ? true : canStartWrites(config);
  const held = config?.listingApprovalMode === 'ALL' && !config.isModerator;

  function validate(): FormErrors {
    const e: FormErrors = {};
    const len = title.trim().length;
    if (len < 3 || len > 100) e.title = t('community.c.lengthHint', { min: 3, max: 100 });
    const paise = toPaise(price);
    if (type === 'SELL' && paise === null) e.price = t('community.mkt.priceRequired');
    if (type !== 'FREE' && paise !== null && (paise < PRICE_MIN_PAISE || paise > PRICE_MAX_PAISE))
      e.price = t('community.mkt.priceRange');
    if (type !== 'BUY' && !condition) e.condition = t('community.mkt.conditionRequired');
    return e;
  }

  async function submit() {
    const e = validate();
    setErrors(e);
    if (Object.keys(e).length) return;
    const paise = toPaise(price);
    const fields = {
      category,
      title: title.trim(),
      description: description.trim(),
      ...(type !== 'FREE' && paise !== null ? { pricePaise: paise } : {}),
      ...(type === 'SELL' ? { isNegotiable: negotiable } : {}),
      ...(type !== 'BUY' && condition ? { itemCondition: condition } : {}),
      photoFileIds: photoIds,
      ...(config?.contactRequestsEnabled || initial?.contactMode === 'CONTACT_REQUEST'
        ? { contactMode: relay ? ('CONTACT_REQUEST' as const) : ('FLAT_LABEL' as const) }
        : {}),
    };
    const saved = await act.run(() =>
      initial
        ? listingsService.update(initial.id, { ...fields, version: initial.version })
        : listingsService.create({ listingType: type, ...fields }),
    );
    if (saved) onSaved(saved);
  }

  return (
    <form
      className="glass flex max-w-[720px] flex-col gap-1 p-5"
      data-testid="listing-form"
      noValidate
      onSubmit={e => {
        e.preventDefault();
        void submit();
      }}
    >
      <ErrorLine error={act.error} />
      {held && <Alert tone="info">{t('community.mkt.approvalNote')}</Alert>}
      <p className="mb-3 text-[12.5px] text-muted">{t('community.mkt.rules')}</p>
      {!initial && (
        <fieldset className="mb-4">
          <legend className="mb-2 text-[13px] font-semibold">{t('community.mkt.type')}</legend>
          <FilterTabs
            tabs={LISTING_TYPES.map(k => ({ key: k, label: t(`community.listingType.${k}` as MessageKey) }))}
            value={type}
            onChange={setType}
            label={t('community.mkt.type')}
          />
        </fieldset>
      )}
      <Select
        label={t('community.c.category')}
        value={category}
        onChange={e => setCategory(e.target.value as ListingCategory)}
        options={LISTING_CATEGORIES.map(c => ({
          value: c,
          label: t(`community.mkt.cat.${c}` as MessageKey),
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
        maxLength={2000}
        rows={4}
        hint={t('community.c.maxHint', { max: 2000 })}
        onChange={e => setDescription(e.target.value)}
      />
      {type !== 'FREE' && (
        <Input
          label={type === 'BUY' ? t('community.mkt.budgetLabel') : t('community.mkt.priceLabel')}
          required={type === 'SELL'}
          inputMode="decimal"
          value={price}
          error={errors.price}
          hint={t('community.mkt.priceHint')}
          onChange={e => setPrice(e.target.value)}
        />
      )}
      {type === 'SELL' && (
        <div className="mb-4 flex items-center justify-between gap-3">
          <span className="text-[14px]">{t('community.mkt.negotiable')}</span>
          <Switch checked={negotiable} onChange={setNegotiable} label={t('community.mkt.negotiable')} />
        </div>
      )}
      {type !== 'BUY' && (
        <Select
          label={t('community.mkt.condition')}
          required
          value={condition}
          error={errors.condition}
          onChange={e => setCondition(e.target.value as ItemCondition | '')}
          options={[
            { value: '', label: t('community.mkt.pickCondition') },
            ...CONDITIONS.map(c => ({ value: c, label: t(`community.mkt.cond.${c}` as MessageKey) })),
          ]}
        />
      )}
      <div className="mb-4">
        <p className="mb-2 text-[13px] font-semibold">{t('community.c.photos', { max: maxPhotos })}</p>
        <PhotoUploader
          max={maxPhotos}
          value={photoIds}
          existing={initial?.photos}
          onChange={setPhotoIds}
          onBusyChange={setUploading}
        />
      </div>
      {config?.contactRequestsEnabled && (
        <div className="mb-4 flex items-start justify-between gap-3" data-testid="contact-mode">
          <span className="text-[14px]">
            <span className="block font-semibold">{t('community.mkt.relayLabel')}</span>
            <span className="text-[12.5px] text-muted">{t('community.mkt.relayHint')}</span>
          </span>
          <Switch checked={relay} onChange={setRelay} label={t('community.mkt.relayLabel')} />
        </div>
      )}
      <div className="mt-2 flex flex-wrap justify-end gap-2">
        <Button variant="ghost" onClick={onCancel}>
          {t('community.action.cancel')}
        </Button>
        <Button type="submit" loading={act.busy} disabled={uploading || !allowed}>
          {initial ? t('community.c.save') : t('community.mkt.publish')}
        </Button>
      </div>
    </form>
  );
}
