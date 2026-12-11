import { notFound } from 'next/navigation';
import { PassDetail } from '@/components/resident/visitors/PassDetail';

export const metadata = { title: 'Pass' };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^\d{1,20}$/.test(id)) notFound();
  return <PassDetail passId={Number(id)} />;
}
