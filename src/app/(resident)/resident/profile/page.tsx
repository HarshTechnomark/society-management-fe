import { ProfileHub } from '@/components/resident/profile/ProfileHub';

export const metadata = { title: 'Profile' };

/** Profile tab (spec 25 sections 11.10, 11.11); Sign out and Open other app stay at the end (`AccountActions`). */
export default function Page() {
  return <ProfileHub />;
}
