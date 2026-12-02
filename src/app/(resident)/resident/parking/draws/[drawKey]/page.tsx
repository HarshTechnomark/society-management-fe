import { notFound } from 'next/navigation';
import { MyDrawScreen } from '@/components/parking/me/MyDrawScreen';

export const metadata = { title: 'Lottery result' };

export default async function Page({ params }: { params: Promise<{ drawKey: string }> }) {
  const { drawKey } = await params;
  // BR-19-57 URL key, for example PLO-2026-27-000001
  if (!/^PLO-\d{4}-\d{2}-\d{6}$/.test(drawKey)) notFound();
  return <MyDrawScreen drawKey={drawKey} />;
}
