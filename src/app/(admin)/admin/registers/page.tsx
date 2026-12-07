import { redirect } from 'next/navigation';

/** `/admin/registers` opens the register of members. */
export default function Page() {
  redirect('/admin/registers/members');
}
