import { notFound } from 'next/navigation';
import { ReceiptDetail } from '@/components/resident/pay/ReceiptDetail';

export const metadata = { title: 'Receipt' };

export default async function Page({ params }: { params: Promise<{ paymentId: string }> }) {
  const { paymentId } = await params;
  if (!/^\d{1,20}$/.test(paymentId)) notFound();
  return <ReceiptDetail paymentId={Number(paymentId)} />;
}
