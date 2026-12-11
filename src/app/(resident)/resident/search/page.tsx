import { Suspense } from 'react';
import { SearchScreen } from '@/components/resident/search/SearchScreen';

export const metadata = { title: 'Search' };

/** Search `/search?q=` (spec 25 sections 8.7 and 11.5). */
export default function Page() {
  return (
    <Suspense fallback={null}>
      <SearchScreen />
    </Suspense>
  );
}
