import { notFound } from 'next/navigation';
import { routeId } from '@/components/community/keys';
import { EventEditScreen } from '@/components/community/resident/events/EventScreens';

export const metadata = { title: 'Edit event' };

/** Spec 26 section 11.3 edit an event (organiser draft or published event, or a withdrawn proposal). */
export default async function Page({ params }: { params: Promise<{ eventId: string }> }) {
  const id = routeId((await params).eventId);
  if (!id) notFound();
  return <EventEditScreen eventId={id} />;
}
