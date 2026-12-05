import { GateStaffScreen } from '@/components/staff/gate/GateStaffScreen';
import { StaffPlanGate } from '@/components/staff/StaffPlanGate';
import { STAFF_FEATURE, STAFF_PERMS } from '@/components/staff/format';

export const metadata = { title: 'Staff and help' };

export default function Page() {
  return (
    <StaffPlanGate title="Staff and help entry" view={STAFF_PERMS.gate} feature={STAFF_FEATURE.gateEntry}>
      <GateStaffScreen />
    </StaffPlanGate>
  );
}
