import { PostsAdminScreen } from '@/components/community/admin/AdminScreens';

export const metadata = { title: 'Community posts' };

/** Spec 26 section 11.9 Admin › Community › Posts. */
export default function Page() {
  return <PostsAdminScreen />;
}
