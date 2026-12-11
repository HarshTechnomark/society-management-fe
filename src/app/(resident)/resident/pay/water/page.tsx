import { ConsumptionScreen } from '@/components/vendors/me/ConsumptionScreen';
import { VENDORS_FEATURE, VENDORS_PERMS } from '@/components/vendors/keys';
import { VendorsPlanGate } from '@/components/vendors/VendorsPlanGate';

export const metadata = { title: 'Water usage' };

/** Spec 11 S14 (Home › Pay › Water usage, module 25): own flat consumption, 8.9.6. */
export default function Page() {
  return (
    <VendorsPlanGate
      title="Water usage"
      view={VENDORS_PERMS.residentDues}
      feature={VENDORS_FEATURE.residentConsumption}
    >
      <ConsumptionScreen />
    </VendorsPlanGate>
  );
}
