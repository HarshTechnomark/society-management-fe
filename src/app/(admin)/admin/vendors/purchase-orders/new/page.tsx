import { PoEditorScreen } from '@/components/vendors/orders/PoEditorScreen';
import { VENDORS_FEATURE, VENDORS_PERMS } from '@/components/vendors/keys';
import { VendorsPlanGate } from '@/components/vendors/VendorsPlanGate';

export const metadata = { title: 'New purchase order' };

export default function Page() {
  return (
    <VendorsPlanGate
      title="Purchase orders"
      view={VENDORS_PERMS.poCreate}
      feature={VENDORS_FEATURE.purchaseOrders}
    >
      <PoEditorScreen />
    </VendorsPlanGate>
  );
}
