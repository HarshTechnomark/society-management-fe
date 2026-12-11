import { redirect } from 'next/navigation';
import { QrLandingScreen } from '@/components/helpdesk/resident/ReportIssueScreen';
import { QrNotRecognised } from '@/components/resident/qr/QrNotRecognised';
import { qrKind } from '@/lib/resident/deepLinks';

export const metadata = { title: 'QR code' };

/**
 * Spec 11.14 QR resolver: a building issue QR (module 15 `GET /me/building-issues/qr/:qrToken`) opens the report screen
 * with the location filled in; a parking sticker (module 19 `PKS-…`) opens Profile › Parking; anything else says the
 * code is not recognised. Old `/help/qr/<token>` links redirect here.
 */
export default async function Page({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const kind = qrKind(code);
  if (kind === 'PARKING') redirect('/resident/profile/parking');
  if (kind === 'BUILDING_ISSUE') return <QrLandingScreen qrToken={code} />;
  return <QrNotRecognised />;
}
