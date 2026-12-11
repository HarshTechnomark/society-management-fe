import { HomeScreen } from '@/components/resident/home/HomeScreen';

export const metadata = { title: 'Home' };

/** Home tab `/` (spec 25 section 11.5): cards from `GET /me/home`, simple mode (BR-25-23). */
export default function Page() {
  return <HomeScreen />;
}
