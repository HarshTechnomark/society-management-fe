'use client';
import Link from 'next/link';
import { PayScreen } from '@/components/payments/resident/PayScreen';
import { useWaterUsageShown } from '@/components/vendors/me/waterUsageNav';
import { useT, type MessageKey } from '@/lib/i18n';
import { useAppConfig } from '@/lib/resident/appConfig';
import { useOnline } from '@/lib/resident/online';
import { useCachedAt } from '@/lib/resident/pwa/swClient';
import { residentHref } from '@/lib/resident/routes';
import { useActiveUnit } from '@/lib/resident/units';
import type { AppFeature, AppFeatures, UnitRelation } from '@/types/resident';
import { LastUpdated } from '../states/States';

interface PayLink {
  key: string;
  path: string;
  label: MessageKey;
  hint: MessageKey;
  /** Any one of these app-config features shows the link. */
  features: AppFeature[];
}

/** The Pay tab's own screens (spec 11.6), each shown only when app-config says the resident may use it (BR-25-13). */
export const PAY_LINKS: PayLink[] = [
  {
    key: 'invoices',
    path: '/pay/invoices',
    label: 'pay.links.invoices',
    hint: 'pay.links.invoices.hint',
    features: ['dues'],
  },
  {
    key: 'receipts',
    path: '/pay/receipts',
    label: 'pay.links.receipts',
    hint: 'pay.links.receipts.hint',
    features: ['receipts'],
  },
  {
    key: 'statement',
    path: '/pay/statement',
    label: 'pay.links.statement',
    hint: 'pay.links.statement.hint',
    features: ['statement'],
  },
  {
    key: 'advance',
    path: '/pay/advance',
    label: 'pay.links.advance',
    hint: 'pay.links.advance.hint',
    features: ['advance'],
  },
  {
    key: 'autopay',
    path: '/pay/autopay',
    label: 'pay.links.autopay',
    hint: 'pay.links.autopay.hint',
    features: ['autopay'],
  },
  {
    key: 'collections',
    path: '/pay/collections',
    label: 'pay.links.collections',
    hint: 'pay.links.collections.hint',
    features: ['collections'],
  },
  {
    key: 'deposits',
    path: '/pay/deposits',
    label: 'pay.links.deposits',
    hint: 'pay.links.deposits.hint',
    features: ['deposits'],
  },
  {
    key: 'water',
    path: '/pay/water',
    label: 'pay.links.water',
    hint: 'pay.links.water.hint',
    features: ['waterUsage'],
  },
  {
    key: 'offline',
    path: '/pay/offline',
    label: 'pay.links.offline',
    hint: 'pay.links.offline.hint',
    features: ['declaredTransfer'],
  },
  {
    key: 'query',
    path: '/help/new?category=BILLING',
    label: 'pay.links.query',
    hint: 'pay.links.query.hint',
    features: ['helpdesk'],
  },
];

/** Flat relations that may open the statement (spec 11.6, BR-11-62: owners only; a tenant would get a 404). */
const STATEMENT_RELATIONS: (UnitRelation | null)[] = ['OWNER', 'CO_OWNER', null];

/**
 * The links `features` allows; water usage also needs a billable meter (`water` false hides it); the statement is only
 * for an owner of the active flat (`relation` null = not known yet, kept).
 */
export function payLinks(
  features: AppFeatures | null | undefined,
  water = true,
  relation: UnitRelation | null = null,
): PayLink[] {
  if (!features) return [];
  return PAY_LINKS.filter(
    l =>
      l.features.some(f => features[f]) &&
      (l.key !== 'water' || water) &&
      (l.key !== 'statement' || STATEMENT_RELATIONS.includes(relation)),
  );
}

/** The "More in Pay" grid under the pay list. */
export function PayLinks() {
  const { t } = useT();
  const { config } = useAppConfig();
  const wantsWater = !!config?.features.waterUsage;
  const water = useWaterUsageShown(config?.society ? `pay-${config.society.id}` : null, wantsWater);
  const { activeUnit } = useActiveUnit();
  const links = payLinks(config?.features, water, activeUnit?.relation ?? null);
  if (links.length === 0) return null;
  return (
    <nav aria-label={t('pay.links.title')} className="mt-5">
      <h2 className="mb-2 text-[17px] font-bold">{t('pay.links.title')}</h2>
      <ul className="grid grid-cols-2 gap-2.5 min-[1001px]:grid-cols-3">
        {links.map(l => (
          <li key={l.key}>
            <Link
              href={residentHref(l.path)}
              data-testid={`pay-link-${l.key}`}
              className="glass flex min-h-[72px] flex-col justify-center rounded-[18px] px-3.5 py-3 hover:bg-white/90"
            >
              <span className="text-[14.5px] font-bold">{t(l.label)}</span>
              <span className="text-[12.5px] text-muted">{t(l.hint)}</span>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/**
 * Pay tab entry `/pay` (spec 11.6): the module 12 pay list for the active flat of the shell, Pay disabled with a reason
 * while offline (BR-25-13), then the links to the other Pay screens.
 */
export function PayHub() {
  const { t } = useT();
  const online = useOnline();
  const { activeUnitId } = useActiveUnit();
  // offline: the worker served the pay list from its cache (11.2), so say how old it is
  const cachedPayables = useCachedAt('/me/payables');
  const cachedDues = useCachedAt('/me/dues');
  const cached = cachedPayables ?? cachedDues;
  return (
    <PayScreen unitId={activeUnitId} payDisabledReason={online ? null : t('offline.needsInternet')}>
      {cached && <LastUpdated at={cached.storedAt} />}
      <PayLinks />
    </PayScreen>
  );
}
