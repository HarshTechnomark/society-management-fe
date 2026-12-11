import { DailyHelpScreen } from '@/components/staff/me/DailyHelpScreen';
import { StaffPlanGate } from '@/components/staff/StaffPlanGate';

export const metadata = { title: 'Daily help' };

export default function Page() {
  return (
    <StaffPlanGate>
      <DailyHelpScreen />
    </StaffPlanGate>
  );
}
