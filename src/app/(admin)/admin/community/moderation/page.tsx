import { ModerationScreen } from '@/components/community/admin/AdminScreens';

export const metadata = { title: 'Community moderation' };

/** Spec 26 section 11.8 Admin › Community › Moderation. */
export default function Page() {
  return <ModerationScreen />;
}
