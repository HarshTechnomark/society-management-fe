import { AddHelpScreen } from '@/components/staff/me/AddHelpScreen';
import { StaffPlanGate } from '@/components/staff/StaffPlanGate';
import { STAFF_PERMS } from '@/components/staff/format';

export const metadata = { title: 'Add help' };

export default function Page() {
  return (
    <StaffPlanGate title="Add help" view={STAFF_PERMS.residentCreate}>
      <AddHelpScreen />
    </StaffPlanGate>
  );
}
