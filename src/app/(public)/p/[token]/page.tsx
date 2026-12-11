import type { Metadata } from 'next';
import { PublicPassScreen } from '@/components/resident/publicPass/PublicPassScreen';

export const metadata: Metadata = {
  title: 'Gate pass',
  robots: { index: false, follow: false, nocache: true },
  referrer: 'no-referrer',
};

/** The guest's pass link `my.societyapp.in/p/<token>` (module 17 SMS / WhatsApp, module 25 Share): no sign-in. */
export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  return <PublicPassScreen token={(await params).token} />;
}
