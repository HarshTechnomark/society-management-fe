import { redirectToTab, type AliasSearchParams } from '@/components/vendors/tabRedirect';

/** Spec 11 S13 `/assets/meters` is the Meters tab of Assets. Query params such as `?open=` are kept. */
export default async function Page({ searchParams }: { searchParams: Promise<AliasSearchParams> }) {
  return redirectToTab('/admin/assets', 'meters', searchParams);
}
