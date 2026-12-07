'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { ConfirmReason } from '@/components/common/ConfirmReason';
import { EmptyState } from '@/components/common/EmptyState';
import { ErrorState } from '@/components/common/ErrorState';
import { Card, Page, PageHead } from '@/components/common/PageHead';
import { KV, Section, Tabs } from '@/components/residents/common';
import { PlanLocked } from '@/components/subscription/FeatureGate';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { useToast } from '@/components/ui/Toast';
import { Kpi } from '@/components/visitors/common';
import { ApiError } from '@/lib/apiClient';
import { inr, shortDate } from '@/lib/money';
import { vendorsService } from '@/services/vendors.vendors';
import type { VendorDetail } from '@/types/vendors';
import {
  ENTITY_TYPE_LABEL,
  PORTAL_STATUS_CHIP,
  VENDOR_CATEGORY_LABEL,
  VENDOR_STATUS_CHIP,
  isPlanError,
  isStale,
  plainVendorsError,
  ratingLabel,
  vendorsError,
} from '../format';
import { useVendorDetail, useVendorsCaps } from '../hooks';
import { BankPanel } from './BankPanel';
import { DeleteVendorDialog, InvitePortalDialog, StatusDialog } from './VendorDialogs';
import { VendorFormDialog } from './VendorFormDialog';
import {
  VendorActivity,
  VendorBills,
  VendorContracts,
  VendorDocuments,
  VendorPurchaseOrders,
  VendorWorkOrders,
} from './VendorTabs';
import { stateLabel } from './vendorForm';

type TabKey =
  'overview' | 'bank' | 'contracts' | 'purchase-orders' | 'bills' | 'work-orders' | 'documents' | 'activity';
type Dialog = 'EDIT' | 'STATUS' | 'INVITE' | 'REVOKE' | 'DELETE' | null;

const PORTAL_MEMBERSHIP_LABEL = {
  INVITED: 'Invitation pending',
  ACTIVE: 'Signed in',
  SUSPENDED: 'Login suspended',
  ENDED: 'Login ended',
};

/** "★ 4.5 (6)" (BR-21-14), only with the scorecard key. */
function Rating({ v }: { v: VendorDetail }) {
  if (!v.ratingCount || v.ratingAvg == null)
    return <span className="text-[13px] text-muted">No ratings yet</span>;
  return (
    <span
      className="text-[14px] font-semibold"
      aria-label={`Rating ${ratingLabel(v.ratingAvg, v.ratingCount)}`}
    >
      <span aria-hidden="true" className="text-gold-ink">
        ★
      </span>{' '}
      {ratingLabel(v.ratingAvg, v.ratingCount)}
    </span>
  );
}

/**
 * Admin › Vendors › vendor (spec 11 S3): header with code, status chip and rating; tabs Overview, Bank, Contracts,
 * Purchase orders, Bills, Work orders, Documents, Activity; actions Edit, Change status, Invite to work app / Revoke,
 * Delete. A missing vendor shows "Vendor not found".
 */
export function VendorDetailScreen({ vendorId }: { vendorId: number }) {
  const caps = useVendorsCaps();
  const toast = useToast();
  const router = useRouter();
  const load = useVendorDetail(vendorId);
  const [tab, setTab] = useState<TabKey>('overview');
  const [dialog, setDialog] = useState<Dialog>(null);
  const [stale, setStale] = useState(false);

  const back = (
    <Link href="/admin/vendors" className="text-[13px] font-semibold text-muted hover:underline">
      ← All vendors
    </Link>
  );
  if (load.error != null) {
    const gone = load.error instanceof ApiError && load.error.status === 404;
    return (
      <Page>
        {back}
        <PageHead title="Vendor" />
        <Card>
          {gone ? (
            <EmptyState
              title="Vendor not found"
              text="This vendor does not exist or was deleted."
              action={
                <Button size="sm" onClick={() => router.push('/admin/vendors')}>
                  Back to vendors
                </Button>
              }
            />
          ) : isPlanError(load.error) ? (
            <PlanLocked title="Vendors" />
          ) : (
            <ErrorState
              error={plainVendorsError(load.error)}
              action={
                <Button size="sm" onClick={load.reload}>
                  Try again
                </Button>
              }
            />
          )}
        </Card>
      </Page>
    );
  }
  const v = load.data;
  if (!v)
    return (
      <Page>
        {back}
        <div aria-busy="true" aria-label="Loading">
          <div className="skeleton mb-3 mt-3 h-14 w-2/3" />
          <div className="skeleton h-64 w-full" />
        </div>
      </Page>
    );

  const changed = (message: string) => {
    toast.show(message);
    setDialog(null);
    setStale(false);
    load.reload();
  };
  const staleOnly = (e: unknown) => {
    if (isStale(e)) {
      setDialog(null);
      setStale(true);
    }
  };

  const tabs: { key: TabKey; label: string }[] = [
    { key: 'overview', label: 'Overview' },
    ...(caps.bank.read ? [{ key: 'bank' as const, label: 'Bank' }] : []),
    ...(caps.contracts.read ? [{ key: 'contracts' as const, label: 'Contracts' }] : []),
    ...(caps.po.read ? [{ key: 'purchase-orders' as const, label: 'Purchase orders' }] : []),
    ...(caps.bills.read ? [{ key: 'bills' as const, label: 'Bills' }] : []),
    ...(caps.workOrders.read ? [{ key: 'work-orders' as const, label: 'Work orders' }] : []),
    { key: 'documents', label: 'Documents' },
    { key: 'activity', label: 'Activity' },
  ];
  const current = tabs.find(t => t.key === tab)?.key ?? 'overview';
  const [statusLabel, statusTone] = VENDOR_STATUS_CHIP[v.status];
  const portalOn = v.portalStatus === 'ENABLED';
  // An invitation not yet accepted shows as pending rather than "Work app on".
  const [portalLabel, portalTone] =
    portalOn && v.portalMembership === 'INVITED'
      ? (['Invitation pending', 'warn'] as const)
      : PORTAL_STATUS_CHIP[v.portalStatus];

  const actions = (
    <>
      {caps.vendors.delete && !portalOn && (
        <Button variant="ghost" onClick={() => setDialog('DELETE')}>
          Delete
        </Button>
      )}
      {caps.vendors.portal && portalOn && (
        <Button variant="danger-soft" onClick={() => setDialog('REVOKE')}>
          Revoke work app
        </Button>
      )}
      {caps.vendors.portal && !portalOn && v.status === 'ACTIVE' && (
        <Button variant="glass" onClick={() => setDialog('INVITE')}>
          Invite to work app
        </Button>
      )}
      {caps.vendors.status && (
        <Button variant="glass" onClick={() => setDialog('STATUS')}>
          Change status
        </Button>
      )}
      {caps.vendors.edit && <Button onClick={() => setDialog('EDIT')}>Edit</Button>}
    </>
  );

  return (
    <Page>
      {back}
      <div className="mt-2">
        <PageHead
          title={v.legalName}
          sub={[v.vendorCode, v.tradeName].filter(Boolean).join(' · ')}
          actions={actions}
        />
      </div>
      <div className="-mt-3 mb-4 flex flex-wrap items-center gap-2">
        <Chip tone={statusTone}>{statusLabel}</Chip>
        <Chip>{VENDOR_CATEGORY_LABEL[v.primaryCategory]}</Chip>
        {caps.vendors.portal || portalOn ? <Chip tone={portalTone}>{portalLabel}</Chip> : null}
        {v.kycHasExpired && <Chip tone="bad">KYC expired</Chip>}
        {caps.vendors.rating && <Rating v={v} />}
      </div>
      {stale && (
        <div className="mb-3">
          <Alert tone="warn">
            Someone else changed this vendor.{' '}
            <Button size="xs" variant="glass" onClick={() => (setStale(false), load.reload())}>
              Reload
            </Button>
          </Alert>
        </div>
      )}
      {v.status !== 'ACTIVE' && v.statusReason && (
        <div className="mb-3">
          <Alert tone={v.status === 'BLACKLISTED' ? 'bad' : 'warn'}>
            {statusLabel}
            {v.statusChangedAt ? ` since ${shortDate(v.statusChangedAt)}` : ''}
            {v.status === 'BLACKLISTED' && v.blacklistedUntil
              ? ` until ${shortDate(v.blacklistedUntil)}`
              : ''}
            : {v.statusReason}
          </Alert>
        </div>
      )}
      <Card>
        <Tabs label="Vendor" tabs={tabs} value={current} onChange={setTab} />
        <div role="tabpanel" id={`panel-${current}`} aria-labelledby={`tab-${current}`}>
          {current === 'overview' && <Overview v={v} />}
          {current === 'bank' && (
            <BankPanel vendor={v} onChanged={load.reload} onStale={() => setStale(true)} />
          )}
          {current === 'contracts' && (
            <VendorContracts vendorId={v.id} vendorLabel={`${v.legalName} (${v.vendorCode})`} />
          )}
          {current === 'purchase-orders' && <VendorPurchaseOrders vendorId={v.id} />}
          {current === 'bills' && <VendorBills vendorId={v.id} />}
          {current === 'work-orders' && <VendorWorkOrders vendorId={v.id} />}
          {current === 'documents' && <VendorDocuments v={v} />}
          {current === 'activity' && <VendorActivity v={v} />}
        </div>
      </Card>

      {dialog === 'EDIT' && (
        <VendorFormDialog
          vendor={v}
          onClose={() => setDialog(null)}
          onDone={() => {
            setDialog(null);
            setStale(false);
            load.reload();
          }}
          onOpenOther={id => (setDialog(null), router.push(`/admin/vendors/${id}`))}
        />
      )}
      {dialog === 'STATUS' && (
        <StatusDialog
          vendor={v}
          canBlacklist={caps.vendors.blacklist}
          onClose={() => setDialog(null)}
          onError={staleOnly}
          onDone={r => changed(`${v.legalName} is now ${VENDOR_STATUS_CHIP[r.status][0].toLowerCase()}.`)}
        />
      )}
      {dialog === 'INVITE' && (
        <InvitePortalDialog
          vendor={v}
          onClose={() => setDialog(null)}
          onError={staleOnly}
          onDone={() => changed(`Invitation sent to ${v.contactName}.`)}
        />
      )}
      {dialog === 'DELETE' && (
        <DeleteVendorDialog
          vendor={v}
          onClose={() => setDialog(null)}
          onError={staleOnly}
          onDone={() => {
            toast.show(`${v.legalName} deleted.`);
            router.push('/admin/vendors');
          }}
        />
      )}
      <ConfirmReason
        open={dialog === 'REVOKE'}
        title={`Revoke the work app login of ${v.legalName}`}
        description="The vendor can no longer see or update work in the work app."
        confirmLabel="Revoke"
        maxLength={300}
        onCancel={() => setDialog(null)}
        onConfirm={async reason => {
          try {
            await vendorsService.revokePortal(v.id, { reason, version: v.version });
            changed('Work app login revoked.');
          } catch (e) {
            if (isStale(e)) staleOnly(e);
            else toast.show(vendorsError(e), 'error');
          }
        }}
      />
    </Page>
  );
}

function Overview({ v }: { v: VendorDetail }) {
  const caps = useVendorsCaps();
  const c = v.counts;
  return (
    <>
      {v.kycHasExpired && (
        <div className="mb-3">
          <Alert tone="bad">A KYC document of this vendor has expired. Upload the renewed document.</Alert>
        </div>
      )}
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-3" role="group" aria-label="Vendor figures">
        {caps.po.read && <Kpi label="Open purchase orders" value={c.openPurchaseOrders} />}
        {caps.bills.read && (
          <Kpi label="Unpaid bills" value={c.unpaidBills} tone={c.unpaidBills ? 'warn' : undefined} />
        )}
        {caps.bills.read && <Kpi label="Outstanding" value={inr(c.outstandingPaise)} />}
        {caps.contracts.read && <Kpi label="Active contracts" value={c.activeContracts} />}
        {caps.workOrders.read && <Kpi label="Open work orders" value={c.openWorkOrders} />}
        {caps.assets.read && <Kpi label="Assets supplied" value={c.assetsSupplied} />}
      </div>
      <div className="grid grid-cols-1 gap-x-8 md:grid-cols-2">
        <Section title="Basic">
          <dl>
            <KV label="Legal name">{v.legalName}</KV>
            {v.tradeName && <KV label="Trade name">{v.tradeName}</KV>}
            <KV label="Entity">{ENTITY_TYPE_LABEL[v.entityType]}</KV>
            <KV label="Categories">
              {[v.primaryCategory, ...v.otherCategories].map(x => VENDOR_CATEGORY_LABEL[x]).join(', ')}
            </KV>
          </dl>
        </Section>
        <Section title="GST and PAN">
          <dl>
            <KV label="GSTIN">{v.gstin ?? 'Not registered'}</KV>
            <KV label="PAN">{v.pan ?? '-'}</KV>
            <KV label="State">{stateLabel(v.stateCode)}</KV>
            {v.msmeUdyamNo && <KV label="Udyam">{v.msmeUdyamNo}</KV>}
          </dl>
        </Section>
        <Section title="Contact">
          <dl>
            <KV label="Contact person">{v.contactName}</KV>
            <KV label="Mobile">{v.mobile}</KV>
            {v.altMobile && <KV label="Other mobile">{v.altMobile}</KV>}
            {v.email && <KV label="Email">{v.email}</KV>}
            {v.portalMembership && <KV label="Work app">{PORTAL_MEMBERSHIP_LABEL[v.portalMembership]}</KV>}
          </dl>
        </Section>
        <Section title="Address">
          <p className="text-[14px]">
            {[v.addressLine1, v.addressLine2, v.city, v.pincode].filter(Boolean).join(', ') || 'Not given'}
          </p>
        </Section>
        <Section title="TDS and terms">
          <dl>
            <KV label="TDS section">{v.defaultTdsSection === 'NONE' ? 'None' : v.defaultTdsSection}</KV>
            {v.defaultTdsRatePct != null && <KV label="TDS rate">{Number(v.defaultTdsRatePct)} %</KV>}
            <KV label="Payment terms">{v.paymentTermsDays} days</KV>
          </dl>
        </Section>
        {v.notes && (
          <Section title="Notes">
            <p className="whitespace-pre-wrap text-[14px]">{v.notes}</p>
          </Section>
        )}
      </div>
    </>
  );
}
