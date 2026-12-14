import { notFound } from 'next/navigation';
import { routeId } from '@/components/community/keys';
import { LostFoundDetailScreen } from '@/components/community/resident/lostFound/LostFoundScreens';

export const metadata = { title: 'Item' };

/** Spec 26 section 11.6 item detail and claim. */
export default async function Page({ params }: { params: Promise<{ itemId: string }> }) {
  const id = routeId((await params).itemId);
  if (!id) notFound();
  return <LostFoundDetailScreen itemId={id} />;
}
