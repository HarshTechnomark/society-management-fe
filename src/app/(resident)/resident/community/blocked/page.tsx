import { BlockedScreen } from '@/components/community/resident/safety/BlockedScreen';

export const metadata = { title: 'Blocked neighbours' };

/** Spec 26 section 11.2 Settings › Blocked neighbours. */
export default function Page() {
  return <BlockedScreen />;
}
