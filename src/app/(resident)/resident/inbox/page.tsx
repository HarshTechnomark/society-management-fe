import { ResidentInbox } from '@/components/resident/inbox/ResidentInbox';

export const metadata = { title: 'Inbox' };

/** Spec 25 section 11.5 Inbox: module 16 notifications opened through the deep link router (11.14). */
export default function Page() {
  return <ResidentInbox />;
}
