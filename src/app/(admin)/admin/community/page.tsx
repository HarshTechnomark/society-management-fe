import { AdminCommunityIndex } from '@/components/community/admin/AdminCommunityFrame';

export const metadata = { title: 'Community' };

/** Spec 26 section 11: More › Community opens the first section the member may see. */
export default function Page() {
  return <AdminCommunityIndex />;
}
