import { notFound, redirect } from 'next/navigation';

/** Spec 11.9 `/community/bookings/[id]`: My bookings opens a booking's detail from `?booking=<id>` (module 18). */
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^\d+$/.test(id)) notFound();
  redirect(`/resident/community/bookings?booking=${id}`);
}
