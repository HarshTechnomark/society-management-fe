import { redirect } from 'next/navigation';

/** Old deep link (notification links, "Review and confirm"): the Waitlist lives as a tab of Admin › Parking. */
export default function WaitlistPage() {
  redirect('/admin/parking?tab=waitlist');
}
