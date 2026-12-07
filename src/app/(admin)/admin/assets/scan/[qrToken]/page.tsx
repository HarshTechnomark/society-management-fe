import { notFound } from 'next/navigation';
import { AssetScanScreen } from '@/components/vendors/scan/AssetScanScreen';
import { QR_TOKEN, VENDORS_FEATURE, VENDORS_PERMS } from '@/components/vendors/keys';
import { VendorsPlanGate } from '@/components/vendors/VendorsPlanGate';

export const metadata = { title: 'Asset tag' };

/** A scanned asset tag (8.5.4, BR-21-50): `/admin/assets/scan/<16 letters or digits>`. */
export default async function Page({ params }: { params: Promise<{ qrToken: string }> }) {
  const { qrToken } = await params;
  if (!QR_TOKEN.test(qrToken)) notFound();
  return (
    <VendorsPlanGate title="Asset tags" view={VENDORS_PERMS.assetsView} feature={VENDORS_FEATURE.qrInfoPage}>
      <AssetScanScreen qrToken={qrToken} />
    </VendorsPlanGate>
  );
}
