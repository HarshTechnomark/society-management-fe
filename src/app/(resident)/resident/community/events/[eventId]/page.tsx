import { notFound } from 'next/navigation';
import { routeId } from '@/components/community/keys';
import { EventDetailScreen } from '@/components/community/resident/events/EventScreens';

export const metadata = { title: 'Event' };

/** Spec 26 section 11.3 event detail with RSVP. */
export default async function Page({ params }: { params: Promise<{ eventId: string }> }) {
  const id = routeId((await params).eventId);
  if (!id) notFound();
  return <EventDetailScreen eventId={id} />;
}
