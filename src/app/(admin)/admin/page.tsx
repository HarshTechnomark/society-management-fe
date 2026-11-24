import { ApprovalsWaitingCard } from '@/components/approvals/home/ApprovalsWaitingCard';
import { LiveCollectionsCard } from '@/components/payments/collections/LiveCollectionsCard';
import { SocietyBalanceCard } from '@/components/accounts/balance/SocietyBalanceCard';
import { IssuesCard } from '@/components/helpdesk/admin/IssuesCard';
import { GateCard } from '@/components/visitors/GateCard';
import { SetupBanner } from '@/components/setup/SetupBanner';

export const metadata = { title: 'Society admin' };

export default function Page() {
  return (
    <main className="mx-auto max-w-xl p-6">
      <SetupBanner />
      <ApprovalsWaitingCard />
      <SocietyBalanceCard />
      <LiveCollectionsCard />
      <IssuesCard />
      <GateCard />
      <div className="glass p-8">
        <h1 className="text-2xl font-bold tracking-tight">Society admin</h1>
        <p className="mt-2 text-muted">
          Society admin screens (modules 08 to 24). Served on admin.societyapp.in.
        </p>
      </div>
    </main>
  );
}
