import { CommunityGrid } from '@/components/resident/community/CommunityGrid';

export const metadata = { title: 'Community' };

/** Community tab (spec 25 section 11.9): tiles from app-config features; module 26 tiles hidden. */
export default function Page() {
  return <CommunityGrid />;
}
