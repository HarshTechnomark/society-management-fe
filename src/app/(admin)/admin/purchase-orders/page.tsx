import { redirectToTab, type AliasSearchParams } from '@/components/vendors/tabRedirect';

/** Short address for the purchase order list (Purchase orders tab of Vendors). Query params such as `?open=` are kept. */
export default async function Page({ searchParams }: { searchParams: Promise<AliasSearchParams> }) {
  return redirectToTab('/admin/vendors', 'purchase-orders', searchParams);
}
