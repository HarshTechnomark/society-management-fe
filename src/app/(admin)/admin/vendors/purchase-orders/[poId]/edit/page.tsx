import { notFound } from 'next/navigation';
import { PoEditorScreen } from '@/components/vendors/orders/PoEditorScreen';
import { VENDORS_FEATURE, VENDORS_PERMS } from '@/components/vendors/keys';
import { VendorsPlanGate } from '@/components/vendors/VendorsPlanGate';

export const metadata = { title: 'Edit purchase order' };

export default async function Page({ params }: { params: Promise<{ poId: string }> }) {
  const { poId } = await params;
  const id = Number(poId);
  if (!/^[1-9]\d{0,19}$/.test(poId) || !Number.isSafeInteger(id)) notFound();
  return (
    <VendorsPlanGate
      title="Purchase orders"
      view={VENDORS_PERMS.poEdit}
      feature={VENDORS_FEATURE.purchaseOrders}
    >
      <PoEditorScreen poId={id} />
    </VendorsPlanGate>
  );
}
