import { MemberScreen } from '@/components/resident/profile/MemberScreen';

export const metadata = { title: 'Household member' };

/** Spec 25 section 11.10 household member (module 09 `/me/household`). */
export default async function Page({ params }: { params: Promise<{ linkId: string }> }) {
  const { linkId } = await params;
  return <MemberScreen linkId={/^\d{1,15}$/.test(linkId) ? Number(linkId) : 0} />;
}
