import { notFound } from 'next/navigation';
import { AssetDetailScreen } from '@/components/vendors/assets/AssetDetailScreen';
import { VENDORS_FEATURE, VENDORS_PERMS } from '@/components/vendors/keys';
import { VendorsPlanGate } from '@/components/vendors/VendorsPlanGate';

export const metadata = { title: 'Asset' };

export default async function Page({ params }: { params: Promise<{ assetId: string }> }) {
  const { assetId } = await params;
  const id = Number(assetId);
  if (!/^[1-9]\d{0,19}$/.test(assetId) || !Number.isSafeInteger(id)) notFound();
  return (
    <VendorsPlanGate title="Assets" view={VENDORS_PERMS.assetsView} feature={VENDORS_FEATURE.assetRegister}>
      <AssetDetailScreen assetId={id} />
    </VendorsPlanGate>
  );
}
