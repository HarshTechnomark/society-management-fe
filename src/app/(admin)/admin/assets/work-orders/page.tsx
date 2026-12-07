import { redirectToTab, type AliasSearchParams } from '@/components/vendors/tabRedirect';

/** Spec 11 S11 `/assets/work-orders` is the Work orders tab of Assets. Query params such as `?open=` are kept. */
export default async function Page({ searchParams }: { searchParams: Promise<AliasSearchParams> }) {
  return redirectToTab('/admin/assets', 'work-orders', searchParams);
}
