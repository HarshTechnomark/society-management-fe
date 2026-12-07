import { redirectToTab, type AliasSearchParams } from '@/components/vendors/tabRedirect';

/** Spec 11 S4 `/vendors/contracts` is the Contracts tab of Vendors. Query params such as `?open=` are kept. */
export default async function Page({ searchParams }: { searchParams: Promise<AliasSearchParams> }) {
  return redirectToTab('/admin/vendors', 'contracts', searchParams);
}
