import { notFound } from 'next/navigation';
import { TicketDetailScreen } from '@/components/helpdesk/resident/TicketDetailScreen';

export const metadata = { title: 'Building issue' };

/** Spec 11.8 building issue detail: a building issue is a module 15 ticket, shown by the complaint detail screen. */
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^\d+$/.test(id)) notFound();
  return <TicketDetailScreen id={Number(id)} />;
}
