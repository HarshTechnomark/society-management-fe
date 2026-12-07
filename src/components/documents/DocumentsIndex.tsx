'use client';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { EmptyState } from '@/components/common/EmptyState';
import { Card, Page, PageHead } from '@/components/common/PageHead';
import { PlanLocked } from '@/components/subscription/FeatureGate';
import { useMe } from '@/lib/auth';
import { useDocumentsCaps, type DocumentsCaps } from './hooks';

/** Spec 11.1 areas of module 23 in menu order; each shows with its permission and plan. */
export const DOCUMENTS_AREAS: { href: string; label: string; show: (c: DocumentsCaps) => boolean }[] = [
  { href: '/admin/documents/library', label: 'Library', show: c => c.library.read },
  { href: '/admin/certificates', label: 'Certificates', show: c => c.certificates.read },
  { href: '/admin/registers/members', label: 'Registers', show: c => c.registers.read },
  { href: '/admin/rules', label: 'Rule book', show: c => c.rules.read },
  { href: '/admin/compliance', label: 'Compliance', show: c => c.compliance.read },
];

/** `/admin/documents`: opens the first area the member may see. */
export function DocumentsIndex() {
  const { ready } = useMe();
  const caps = useDocumentsCaps();
  const router = useRouter();
  const first = DOCUMENTS_AREAS.find(a => a.show(caps))?.href ?? null;
  useEffect(() => {
    if (ready && first) router.replace(first);
  }, [ready, first, router]);
  const head = (
    <PageHead title="Documents" sub="Library, certificates, registers, rule book and compliance." />
  );
  if (!ready || first)
    return (
      <Page>
        {head}
        <div className="skeleton h-40 w-full" />
      </Page>
    );
  return (
    <Page>
      {head}
      {caps.inPlan ? (
        <Card>
          <EmptyState title="Nothing to show" text="You do not have access to any documents area." />
        </Card>
      ) : (
        <PlanLocked title="Documents" />
      )}
    </Page>
  );
}
