import { ReportComplaintScreen } from '@/components/helpdesk/resident/ReportComplaintScreen';

export const metadata = { title: 'Raise a complaint' };

/** `?category=` preselects a category (the Pay hub links "Raise billing query" to `?category=BILLING`). */
export default async function Page({ searchParams }: { searchParams: Promise<{ category?: string }> }) {
  const { category } = await searchParams;
  return <ReportComplaintScreen initialCategory={typeof category === 'string' ? category : undefined} />;
}
