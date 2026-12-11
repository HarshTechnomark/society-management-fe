'use client';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { getMe, landingPath, loadMe, readSessionSummary } from '@/lib/auth';

/**
 * `/` of a role host (and of the single sign-in address): the signed-in person's app home, otherwise the sign-in page.
 * The resident host never gets here (its `/` is the Home tab).
 */
export function RootRedirect() {
  const router = useRouter();
  useEffect(() => {
    if (!getMe() && !readSessionSummary()) {
      router.replace('/login');
      return;
    }
    let live = true;
    void loadMe().then(me => {
      if (!live) return;
      router.replace(me && !me.offline ? landingPath(me, me.session.clientApp, null) : '/login');
    });
    return () => {
      live = false;
    };
  }, [router]);
  return <div className="min-h-dvh" aria-busy="true" />;
}
