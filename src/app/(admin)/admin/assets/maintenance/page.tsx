import { redirectToTab, type AliasSearchParams } from '@/components/vendors/tabRedirect';

/** Spec 11 S10 `/assets/maintenance` is the Maintenance tab of Assets. Query params such as `?open=` are kept. */
export default async function Page({ searchParams }: { searchParams: Promise<AliasSearchParams> }) {
  return redirectToTab('/admin/assets', 'maintenance', searchParams);
}
