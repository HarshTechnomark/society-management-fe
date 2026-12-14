'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import { SwitchAppButton } from '@/components/auth/SwitchAppButton';
import { Button } from '@/components/ui/Button';
import { Drawer } from '@/components/ui/Drawer';
import { cx } from '@/components/ui/cx';
import { NotificationBell } from '@/components/notifications/NotificationBell';
import { APPROVAL_REQUEST_KEYS } from '@/components/approvals/links';
import { useApprovalCounts } from '@/components/approvals/useApprovalCounts';
import { PERMISSIONS, type PermissionKey } from '@/constants/permissions';
import { hasPermission } from '@/hooks/usePermission';
import { hasFeature, useEntitlements } from '@/lib/entitlements';
import { signOut, useMe } from '@/lib/auth';
import type { Me } from '@/types/auth';

interface NavItem {
  href: string;
  label: string;
  /** Any one of these keys shows the link; empty means everyone. */
  keys: PermissionKey[];
  /** Hidden (not greyed) when the plan of the society lacks this entitlement. */
  feature?: string;
  /** Hidden unless the plan has at least one of these (module 21 Assets: register or meters, BR-21-60). */
  anyFeature?: string[];
  /** Shows the "waiting for me" count of `GET /approvals/counts` next to the label. */
  badge?: 'approvalsForMe';
}
interface NavGroup {
  title: string;
  items: NavItem[];
}

const S = PERMISSIONS.settings;
const U = PERMISSIONS.residents.units;
const R = PERMISSIONS.residents;
const F = PERMISSIONS.finance;
const AP = PERMISSIONS.approvals.inbox.view;
const HD = PERMISSIONS.helpdesk;
const CM = PERMISSIONS.communication;
const SEC = PERMISSIONS.security;
const AM = PERMISSIONS.amenities;
const PK = PERMISSIONS.parking;
const ST = PERMISSIONS.staff;
const VN = PERMISSIONS.vendors;
const GV = PERMISSIONS.governance;
const DC = PERMISSIONS.documents;
const CO = PERMISSIONS.community;

/** Links to the admin pages that exist today (modules 02, 03, 05, 07 to 14). */
export const ADMIN_NAV: NavGroup[] = [
  {
    // Spec 24 section 11: Today (every plan, the admin landing) and Reports (any report set in the plan).
    title: 'Overview',
    items: [
      { href: '/admin/today', label: 'Today', keys: [PERMISSIONS.dashboard.today.view] },
      {
        href: '/admin/reports',
        label: 'Reports',
        keys: [PERMISSIONS.reports.reports.view],
        anyFeature: [
          'reports.standard_finance_reports',
          'reports.standard_operations_reports',
          'reports.standard_security_reports',
        ],
      },
    ],
  },
  {
    title: 'Approvals',
    items: [
      // Makers who only submit still reach "Submitted by me".
      {
        href: '/admin/approvals',
        label: 'Approvals',
        keys: [AP, ...APPROVAL_REQUEST_KEYS],
        badge: 'approvalsForMe',
      },
      { href: '/admin/approvals/rules', label: 'Approval rules', keys: [S.approvalRules.view] },
      { href: '/admin/approvals/settings', label: 'Approval settings', keys: [S.approvalRules.view] },
      // Out of plan, the screen explains the upgrade and still lists and revokes old delegations.
      { href: '/admin/approvals/delegations', label: 'Delegations', keys: [AP, S.approvalRules.view] },
    ],
  },
  {
    title: 'Setup',
    items: [
      { href: '/admin/setup', label: 'Set up your society', keys: [S.society.view] },
      { href: '/admin/profile', label: 'Society profile', keys: [S.society.view] },
      { href: '/admin/buildings', label: 'Buildings', keys: [U.view] },
      { href: '/admin/units', label: 'Flats', keys: [U.view] },
      { href: '/admin/locations', label: 'Locations', keys: [U.view] },
      { href: '/admin/holidays', label: 'Holidays', keys: [S.society.view] },
      { href: '/admin/settings', label: 'Settings', keys: [S.society.view] },
      { href: '/admin/settings/billing', label: 'Billing rules', keys: [S.billingRules.view] },
      {
        href: '/admin/settings/billing/opening-balances',
        label: 'Opening arrears',
        keys: [PERMISSIONS.finance.billing.view],
      },
    ],
  },
  {
    title: 'People',
    items: [
      { href: '/admin/residents', label: 'Residents', keys: [R.people.view] },
      { href: '/admin/team', label: 'Team', keys: [S.members.view] },
      { href: '/admin/roles', label: 'Roles', keys: [S.roles.view] },
    ],
  },
  {
    title: 'Billing',
    items: [
      { href: '/admin/billing/runs', label: 'Billing runs', keys: [F.billing.view] },
      { href: '/admin/billing/invoices', label: 'Invoices', keys: [F.billing.view] },
      { href: '/admin/billing/dues', label: 'Dues', keys: [F.billing.view] },
    ],
  },
  {
    title: 'Money',
    items: [
      { href: '/admin/payments', label: 'Payments', keys: [F.payments.view] },
      { href: '/admin/payments/cheques', label: 'Cheques', keys: [F.payments.view] },
      { href: '/admin/collections', label: 'Collections', keys: [F.collections.view] },
      { href: '/admin/payments/refunds', label: 'Refunds', keys: [F.payments.view] },
      { href: '/admin/payments/orders', label: 'Payment orders', keys: [F.payments.view] },
      {
        href: '/admin/payments/links',
        label: 'Payment links',
        keys: [F.payments.view],
        feature: 'payments.payment_links',
      },
      {
        href: '/admin/payments/autopay',
        label: 'AutoPay',
        keys: [F.payments.view],
        feature: 'payments.upi_autopay_mandates',
      },
    ],
  },
  {
    title: 'Accounts',
    items: [
      { href: '/admin/accounts', label: 'Society balance', keys: [F.accounts.view] },
      { href: '/admin/accounts/cash-book', label: 'Cash book', keys: [F.expenses.view] },
      { href: '/admin/accounts/expenses', label: 'Expenses', keys: [F.expenses.view] },
      { href: '/admin/accounts/funds', label: 'Funds', keys: [F.accounts.view] },
      { href: '/admin/accounts/bank', label: 'Bank accounts', keys: [F.bank.view] },
      { href: '/admin/accounts/settlements', label: 'Settlements', keys: [F.bank.view] },
      { href: '/admin/accounts/bank/statements', label: 'Bank statements', keys: [F.bank.view] },
      { href: '/admin/accounts/deposits', label: 'Deposits', keys: [F.accounts.view] },
      { href: '/admin/accounts/ledger', label: 'Chart of accounts', keys: [F.accounts.view] },
      { href: '/admin/accounts/journals', label: 'Journals', keys: [F.accounts.view] },
      { href: '/admin/accounts/opening-balances', label: 'Opening balances', keys: [F.accounts.view] },
      { href: '/admin/accounts/reports', label: 'Reports', keys: [F.accounts.view] },
      { href: '/admin/accounts/periods', label: 'Periods and year close', keys: [F.accounts.view] },
    ],
  },
  {
    title: 'Communication',
    items: [
      { href: '/admin/notices', label: 'Notices', keys: [CM.notices.view] },
      {
        href: '/admin/surveys',
        label: 'Surveys',
        keys: [CM.surveys.view],
        feature: 'communication.surveys_with_analytics',
      },
    ],
  },
  {
    title: 'Issues',
    items: [
      { href: '/admin/issues', label: 'Issues', keys: [HD.tickets.view] },
      { href: '/admin/settings/helpdesk', label: 'Helpdesk settings', keys: [HD.settings.view] },
      {
        href: '/admin/emergency',
        label: 'Emergencies',
        keys: [PERMISSIONS.communication.emergency.create, PERMISSIONS.security.incidents.view],
      },
    ],
  },
  {
    title: 'Gate and security',
    items: [
      { href: '/admin/visitors', label: 'Visitors and gate', keys: [SEC.visitors.view] },
      {
        href: '/admin/security',
        label: 'Security',
        keys: [SEC.guards.view, SEC.incidents.view, SEC.accessCards.view],
      },
    ],
  },
  {
    // Spec 19 section 11: "Parking" (icon `car`) between Visitors and Reports; this nav has no icons.
    title: 'Parking',
    items: [
      {
        href: '/admin/parking',
        label: 'Parking',
        keys: [PK.slots.view, PK.vehicles.view, PK.violations.view],
        feature: 'parking.parking_structure',
      },
    ],
  },
  {
    // Spec 20 section 11: "Staff" (icon `users`) for `staff.society_staff.view` or `staff.domestic_help.view`.
    title: 'Staff',
    items: [
      {
        href: '/admin/staff',
        label: 'Staff',
        keys: [ST.societyStaff.view, ST.domesticHelp.view, ST.attendance.view],
        feature: 'staff.worker_master',
      },
    ],
  },
  {
    // Spec 21 section 11: "Vendors" (icon `truck`) and "Assets" (icon `wrench`). Meters alone stay reachable on a
    // Standard plan with metered billing (BR-21-60).
    title: 'Vendors and assets',
    items: [
      {
        href: '/admin/vendors',
        label: 'Vendors',
        keys: [VN.vendors.view, VN.purchaseOrders.view],
        feature: 'procurement.vendor_master',
      },
      {
        href: '/admin/assets',
        label: 'Assets',
        keys: [VN.assets.view],
        anyFeature: [
          'assets.asset_register',
          'assets.meter_registry_and_readings',
          'billing.metered_water_slabs',
        ],
      },
    ],
  },
  {
    title: 'Amenities',
    items: [
      {
        href: '/admin/amenities',
        label: 'Amenities',
        keys: [AM.amenities.view],
        feature: 'amenities.amenity_catalogue',
      },
      {
        href: '/admin/bookings',
        label: 'Bookings',
        keys: [AM.bookings.view],
        feature: 'amenities.amenity_catalogue',
      },
      {
        href: '/admin/amenities/blackouts',
        label: 'Blackouts',
        keys: [AM.amenities.view],
        feature: 'amenities.blackout_maintenance',
      },
    ],
  },
  {
    // Spec 22 section 11.1 More › Governance (Premium): one link per area, each with its view key and plan key.
    title: 'Governance',
    items: [
      {
        href: '/admin/governance/meetings',
        label: 'Meetings',
        keys: [GV.meetings.view],
        feature: 'governance.meeting_scheduler',
      },
      {
        href: '/admin/governance/resolutions',
        label: 'Resolutions',
        keys: [GV.meetings.view],
        feature: 'governance.resolutions_register',
      },
      {
        href: '/admin/governance/action-items',
        label: 'Action items',
        keys: [GV.meetings.view],
        feature: 'governance.action_items_tracker',
      },
      {
        href: '/admin/governance/polls',
        label: 'Polls',
        keys: [GV.polls.view],
        feature: 'governance.polls_engine',
      },
      {
        href: '/admin/governance/elections',
        label: 'Elections',
        keys: [GV.elections.view],
        feature: 'governance.society_elections',
      },
      {
        href: '/admin/settings/governance',
        label: 'Governance settings',
        keys: [GV.meetings.view],
        feature: 'governance.meeting_scheduler',
      },
    ],
  },
  {
    // Spec 23 section 11.1 (Documents, registers and compliance): each link with its view key and plan key.
    title: 'Documents and compliance',
    items: [
      {
        href: '/admin/documents/library',
        label: 'Library',
        keys: [DC.documents.view],
        feature: 'documents.folder_repository',
      },
      {
        href: '/admin/documents/packs',
        label: 'Packs',
        keys: [DC.documents.edit],
        feature: 'documents.handover_pack',
      },
      {
        href: '/admin/certificates',
        label: 'Certificates',
        keys: [DC.certificates.view],
        feature: 'documents.certificate_desk',
      },
      {
        href: '/admin/registers/members',
        label: 'Register of members',
        keys: [DC.registers.view],
        feature: 'documents.statutory_registers',
      },
      {
        href: '/admin/registers/share-certificates',
        label: 'Share certificates',
        keys: [DC.registers.view],
        feature: 'documents.statutory_registers',
      },
      {
        href: '/admin/registers/nominations',
        label: 'Nominations',
        keys: [DC.registers.view],
        feature: 'documents.statutory_registers',
      },
      {
        href: '/admin/rules',
        label: 'Rule book',
        keys: [DC.rules.view],
        feature: 'documents.rule_book_and_fines',
      },
      {
        href: '/admin/rules/violations',
        label: 'Violations',
        keys: [DC.rules.view],
        feature: 'documents.rule_book_and_fines',
      },
      {
        href: '/admin/compliance',
        label: 'Compliance calendar',
        keys: [DC.compliance.view],
        feature: 'documents.compliance_calendar',
      },
      {
        href: '/admin/settings/certificates',
        label: 'Certificate settings',
        keys: [DC.certificates.view],
        feature: 'documents.certificate_desk',
      },
      {
        href: '/admin/settings/documents',
        label: 'Documents settings',
        keys: [DC.documents.view, DC.rules.view, DC.compliance.view],
        feature: 'documents.folder_repository',
      },
    ],
  },
  {
    // Spec 26 section 11: More › Community (Moderation, Posts, Events, Marketplace, Groups, Lost and found,
    // Restrictions, Settings as tabs inside). Standard and above; hidden on Starter.
    title: 'Community',
    items: [
      {
        href: '/admin/community',
        label: 'Community',
        keys: [CO.posts.view, CO.events.view],
        anyFeature: [
          'community.community_feed',
          'community.moderation_and_safety_layer',
          'community.events_with_rsvp',
          'community.marketplace_and_classifieds',
          'community.interest_groups_and_clubs',
          'community.lost_and_found',
        ],
      },
    ],
  },
  {
    title: 'Account',
    items: [
      { href: '/admin/notifications', label: 'Notifications', keys: [] },
      { href: '/admin/settings/notifications', label: 'Notification settings', keys: [] },
      { href: '/admin/settings/subscription', label: 'Subscription', keys: [S.subscription.view] },
      { href: '/admin/settings/support-access', label: 'Support access', keys: [S.supportAccess.view] },
      { href: '/admin/settings/data-export', label: 'Data export', keys: [S.dataExport.view] },
      { href: '/admin/audit', label: 'Audit trail', keys: [S.auditLog.view] },
      { href: '/admin/support', label: 'Help and support', keys: [] },
    ],
  },
];

export function visibleAdminNav(me: Me | null): NavGroup[] {
  if (!me) return [];
  return ADMIN_NAV.map(g => ({
    ...g,
    items: g.items.filter(
      i =>
        (i.keys.length === 0 || i.keys.some(k => hasPermission(me, k))) &&
        (!i.feature || hasFeature(i.feature)) &&
        (!i.anyFeature || i.anyFeature.some(f => hasFeature(f))),
    ),
  })).filter(g => g.items.length > 0);
}

/** The most specific link wins, so `/admin/settings/subscription` does not light up "Settings". */
export function activeHref(path: string): string | null {
  const all = ADMIN_NAV.flatMap(g => g.items.map(i => i.href));
  const hits = all.filter(h => path === h || path.startsWith(h + '/'));
  return hits.sort((a, b) => b.length - a.length)[0] ?? null;
}

function NavLinks({
  groups,
  forMe,
  onNavigate,
}: {
  groups: NavGroup[];
  forMe: number;
  onNavigate?: () => void;
}) {
  const path = usePathname() ?? '';
  const current = activeHref(path);
  return (
    <>
      {groups.map(g => (
        <div key={g.title} className="mb-4">
          <p className="px-3 pb-1 text-[11px] font-bold uppercase tracking-wider text-faint">{g.title}</p>
          <ul>
            {g.items.map(i => (
              <li key={i.href}>
                <Link
                  href={i.href}
                  onClick={onNavigate}
                  aria-current={current === i.href ? 'page' : undefined}
                  className={cx(
                    'block rounded-full px-3 py-2 text-[14px] font-semibold',
                    current === i.href ? 'bg-navy text-[#FDF8EE]' : 'text-ink-2 hover:bg-black/5',
                  )}
                >
                  {i.label}
                  {i.badge === 'approvalsForMe' && forMe > 0 && (
                    <span
                      aria-label={`${forMe} waiting for you`}
                      className="ml-2 inline-block min-w-[20px] rounded-full bg-bad px-1.5 text-center text-[11.5px] font-bold text-white"
                    >
                      {forMe > 99 ? '99+' : forMe}
                    </span>
                  )}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </>
  );
}

/** Sidebar on desktop; top bar with a menu sheet on phones. */
export function AdminNav({ children }: { children: ReactNode }) {
  const { me } = useMe();
  useEntitlements(); // the menu follows the plan
  const [open, setOpen] = useState(false);
  const groups = visibleAdminNav(me);
  const path = usePathname() ?? '';
  const counts = useApprovalCounts(!!me && hasPermission(me, AP), path);
  const forMe = counts?.forMe ?? 0;
  const signOutButton = (
    <>
      <SwitchAppButton />
      <Button variant="glass" size="sm" onClick={() => void signOut()}>
        Sign out
      </Button>
    </>
  );
  return (
    <div className="min-[900px]:flex">
      <aside
        aria-label="Admin sections"
        className="hidden w-[232px] shrink-0 border-r border-[var(--line)] min-[900px]:sticky min-[900px]:top-0 min-[900px]:block min-[900px]:h-screen min-[900px]:overflow-y-auto min-[900px]:p-4"
      >
        <div className="flex items-center justify-between px-3 pb-4 pt-2">
          <p className="text-[18px] font-bold tracking-tight">SocietyApp</p>
          <NotificationBell app="ADMIN" refreshKey={path} />
        </div>
        <nav aria-label="Admin">
          {me ? <NavLinks groups={groups} forMe={forMe} /> : <div className="skeleton mx-3 h-40" />}
        </nav>
        <div className="px-3 pt-2">{signOutButton}</div>
      </aside>
      <div className="min-w-0 flex-1">
        <header className="sticky top-0 z-30 flex items-center justify-between gap-3 border-b border-[var(--line)] bg-[rgba(251,247,240,0.95)] px-4 py-2.5 min-[900px]:hidden">
          <p className="text-[16px] font-bold">SocietyApp admin</p>
          <div className="flex items-center gap-2">
            <NotificationBell app="ADMIN" refreshKey={path} />
            <Button variant="glass" size="sm" aria-haspopup="dialog" onClick={() => setOpen(true)}>
              Menu
            </Button>
          </div>
        </header>
        <Drawer open={open} onClose={() => setOpen(false)} title="Menu">
          <nav aria-label="Admin menu">
            <NavLinks groups={groups} forMe={forMe} onNavigate={() => setOpen(false)} />
          </nav>
          <div className="pt-2">{signOutButton}</div>
        </Drawer>
        {children}
      </div>
    </div>
  );
}
