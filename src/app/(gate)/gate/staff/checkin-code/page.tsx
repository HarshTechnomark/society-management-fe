import { CheckinCodeScreen } from '@/components/staff/gate/CheckinCodeScreen';
import { StaffPlanGate } from '@/components/staff/StaffPlanGate';
import { STAFF_FEATURE, STAFF_PERMS } from '@/components/staff/format';

export const metadata = { title: 'Self check-in code' };

export default function Page() {
  return (
    <StaffPlanGate title="Self check-in code" view={STAFF_PERMS.gate} feature={STAFF_FEATURE.selfCheckIn}>
      <CheckinCodeScreen />
    </StaffPlanGate>
  );
}
