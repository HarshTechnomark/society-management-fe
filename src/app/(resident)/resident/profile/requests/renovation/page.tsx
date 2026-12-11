import { MyRequestsScreen } from '@/components/residents/app/MyRequestsScreen';

export const metadata = { title: 'Renovation permit' };

/** Spec 25 section 11.10: the module 09 requests screen opened on this kind. */
export default function Page() {
  return <MyRequestsScreen initial="renovation" />;
}
