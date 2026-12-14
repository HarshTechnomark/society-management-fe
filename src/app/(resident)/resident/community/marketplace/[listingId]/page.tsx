import { notFound } from 'next/navigation';
import { routeId } from '@/components/community/keys';
import { ListingDetailScreen } from '@/components/community/resident/marketplace/MarketplaceScreens';

export const metadata = { title: 'Listing' };

/** Spec 26 section 11.4 listing detail. */
export default async function Page({ params }: { params: Promise<{ listingId: string }> }) {
  const id = routeId((await params).listingId);
  if (!id) notFound();
  return <ListingDetailScreen listingId={id} />;
}
