import { redirectToTab, type AliasSearchParams } from '@/components/vendors/tabRedirect';

/** The purchase order list is the Purchase orders tab of Vendors. Query params such as `?open=` are kept. */
export default async function Page({ searchParams }: { searchParams: Promise<AliasSearchParams> }) {
  return redirectToTab('/admin/vendors', 'purchase-orders', searchParams);
}
