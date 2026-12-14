import { EventsAdminScreen } from '@/components/community/admin/AdminScreens';

export const metadata = { title: 'Community events' };

/** Spec 26 section 11.10 Admin › Community › Events. */
export default function Page() {
  return <EventsAdminScreen />;
}
