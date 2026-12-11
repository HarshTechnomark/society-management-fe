import { SosStatusScreen } from '@/components/resident/help/SosStatusScreen';

export const metadata = { title: 'SOS status' };

/** Spec 25 section 11.8 SOS status. */
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <SosStatusScreen id={/^\d{1,15}$/.test(id) ? Number(id) : 0} />;
}
