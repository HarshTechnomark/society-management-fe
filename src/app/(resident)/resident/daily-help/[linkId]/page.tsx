import { notFound } from 'next/navigation';
import { HelpDetailScreen } from '@/components/staff/me/HelpDetailScreen';
import { StaffPlanGate } from '@/components/staff/StaffPlanGate';

export const metadata = { title: 'Daily help' };

export default async function Page({ params }: { params: Promise<{ linkId: string }> }) {
  const { linkId } = await params;
  const id = Number(linkId);
  if (!/^[1-9]\d{0,19}$/.test(linkId) || !Number.isSafeInteger(id)) notFound();
  return (
    <StaffPlanGate>
      <HelpDetailScreen linkId={id} />
    </StaffPlanGate>
  );
}
