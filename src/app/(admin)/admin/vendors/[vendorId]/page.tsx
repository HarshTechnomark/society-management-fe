import { notFound } from 'next/navigation';
import { VendorDetailScreen } from '@/components/vendors/vendor/VendorDetailScreen';
import { VENDORS_FEATURE, VENDORS_PERMS } from '@/components/vendors/keys';
import { VendorsPlanGate } from '@/components/vendors/VendorsPlanGate';

export const metadata = { title: 'Vendor' };

export default async function Page({ params }: { params: Promise<{ vendorId: string }> }) {
  const { vendorId } = await params;
  const id = Number(vendorId);
  if (!/^[1-9]\d{0,19}$/.test(vendorId) || !Number.isSafeInteger(id)) notFound();
  return (
    <VendorsPlanGate title="Vendors" view={VENDORS_PERMS.vendorsView} feature={VENDORS_FEATURE.vendorMaster}>
      <VendorDetailScreen vendorId={id} />
    </VendorsPlanGate>
  );
}
