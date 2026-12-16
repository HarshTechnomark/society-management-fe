import { notFound } from 'next/navigation';
import { ApprovalWaitingScreen } from '@/components/gate/visitors/ApprovalWaitingScreen';

export const metadata = { title: 'Waiting for approval' };

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ callFlat?: string }>;
}) {
  const { id } = await params;
  const { callFlat } = await searchParams;
  const entryId = Number(id);
  if (!Number.isInteger(entryId) || entryId <= 0) notFound();
  return <ApprovalWaitingScreen entryId={entryId} callFlat={callFlat === '1'} />;
}
