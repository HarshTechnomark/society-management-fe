import { HelpHub } from '@/components/resident/help/HelpHub';

export const metadata = { title: 'Help' };

/** Help tab (spec 25 section 11.8): SOS, Call 112, emergency profile and request status above the module 15 Help home. */
export default function Page() {
  return <HelpHub />;
}
