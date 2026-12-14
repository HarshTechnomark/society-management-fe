import { EventNewScreen } from '@/components/community/resident/events/EventScreens';

export const metadata = { title: 'Create event' };

/** Spec 26 section 11.3 create or propose an event. */
export default function Page() {
  return <EventNewScreen />;
}
