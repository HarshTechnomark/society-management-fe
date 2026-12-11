import { redirect } from 'next/navigation';
import { QrNotRecognised } from '@/components/resident/qr/QrNotRecognised';
import { qrKind } from '@/lib/resident/deepLinks';

export const metadata = { title: 'QR code' };

/**
 * A parking sticker QR that holds the module 19 number with its slashes (`/q/PKS/2026-27/000045`, spec 11.14) opens
 * Profile › Parking; any other multi-part code is not recognised.
 */
export default async function Page({ params }: { params: Promise<{ code: string; rest: string[] }> }) {
  const { code, rest } = await params;
  if (qrKind([code, ...rest].join('/')) === 'PARKING') redirect('/resident/profile/parking');
  return <QrNotRecognised />;
}
