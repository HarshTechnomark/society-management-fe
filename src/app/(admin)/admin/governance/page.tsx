import { GovernanceIndex } from '@/components/governance/GovernanceIndex';

export const metadata = { title: 'Governance' };

/** Spec 11.1 More › Governance: the first area the member may see. */
export default function Page() {
  return <GovernanceIndex />;
}
