import { RequestStatusScreen } from '@/components/resident/help/RequestStatusScreen';

export const metadata = { title: 'Request status' };

/** Spec 25 section 11.8 request status (module 14 approval request). */
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <RequestStatusScreen id={/^\d{1,15}$/.test(id) ? Number(id) : 0} />;
}
