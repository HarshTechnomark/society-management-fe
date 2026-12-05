import { GateInsideScreen } from '@/components/staff/gate/GateInsideScreen';
import { StaffPlanGate } from '@/components/staff/StaffPlanGate';
import { STAFF_FEATURE, STAFF_PERMS } from '@/components/staff/format';

export const metadata = { title: 'Staff inside now' };

export default function Page() {
  return (
    <StaffPlanGate title="Inside now" view={STAFF_PERMS.gate} feature={STAFF_FEATURE.gateEntry}>
      <GateInsideScreen />
    </StaffPlanGate>
  );
}
