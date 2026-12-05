import { redirect } from 'next/navigation';

/** Spec 11.1 keeps domestic help as a tab of Staff; this address opens that tab. */
export default function Page() {
  redirect('/admin/staff?tab=help');
}
