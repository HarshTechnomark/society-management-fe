import { notFound } from 'next/navigation';
import { ApprovalPage } from '@/components/resident/visitors/ApprovalPage';

export const metadata = { title: 'Visitor approval' };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^\d{1,20}$/.test(id)) notFound();
  return <ApprovalPage entryId={Number(id)} />;
}
