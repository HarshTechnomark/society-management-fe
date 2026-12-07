import { notFound } from 'next/navigation';
import { routeId } from '@/components/governance/keys';
import { redirectToTab, type AliasSearchParams } from '@/components/vendors/tabRedirect';

/** The minutes of a meeting (module 14 `MINUTES` card, minutes notifications) are the Minutes tab of its detail. */
export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ meetingId: string }>;
  searchParams: Promise<AliasSearchParams>;
}) {
  const id = routeId((await params).meetingId);
  if (!id) notFound();
  return redirectToTab(`/admin/governance/meetings/${id}`, 'minutes', searchParams);
}
