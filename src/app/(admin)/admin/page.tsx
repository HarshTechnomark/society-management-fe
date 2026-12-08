import { redirect } from 'next/navigation';

/** Module 24 spec 11.1: the admin landing is Today (`/admin/today`); sign-in flows still land on `/admin`. */
export default function Page() {
  redirect('/admin/today');
}
