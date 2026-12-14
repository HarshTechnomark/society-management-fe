import { notFound } from 'next/navigation';
import { routeId } from '@/components/community/keys';
import { PostDetailScreen } from '@/components/community/resident/feed/FeedScreens';

export const metadata = { title: 'Post' };

/** Spec 26 section 11.1 post detail. */
export default async function Page({ params }: { params: Promise<{ postId: string }> }) {
  const id = routeId((await params).postId);
  if (!id) notFound();
  return <PostDetailScreen postId={id} />;
}
