import { notFound } from 'next/navigation';
import { routeId } from '@/components/community/keys';
import { GroupDetailScreen } from '@/components/community/resident/groups/GroupScreens';

export const metadata = { title: 'Group' };

/** Spec 26 section 11.5 group detail. */
export default async function Page({ params }: { params: Promise<{ groupId: string }> }) {
  const id = routeId((await params).groupId);
  if (!id) notFound();
  return <GroupDetailScreen groupId={id} />;
}
