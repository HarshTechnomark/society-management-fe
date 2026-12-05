'use client';
import { useState } from 'react';
import { Segments } from '@/components/residents/common';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Input } from '@/components/ui/Input';
import { Kpi, LoadState, Pager, Table, cardTd as td, cardTr as tr } from '@/components/visitors/common';
import { useLoad } from '@/hooks/useLoad';
import { staffService, staffVerificationsService } from '@/services/staff.people';
import { attendanceService } from '@/services/staff.roster';
import type { StaffListQuery } from '@/types/staff';
import {
  CATEGORY_GROUPS,
  CATEGORY_LABEL,
  EMPLOYER_LABEL,
  LOGIN_STATUS_CHIP,
  STAFF_STATUS_CHIP,
  VERIFICATION_CHIP,
  plainStaffError,
} from '../format';
import { useStaffCaps } from '../hooks';
import { StaffDrawer } from './StaffDrawer';
import { useStaffChangedTick } from './staffEvents';
import { StaffFormDialog } from './StaffFormDialog';
import { Avatar } from './staffView';

export type StaffSegment = 'all' | 'security' | 'housekeeping' | 'technical' | 'agency' | 'exited';
const SEGMENTS: { key: StaffSegment; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'security', label: 'Security' },
  { key: 'housekeeping', label: 'Housekeeping' },
  { key: 'technical', label: 'Technical' },
  { key: 'agency', label: 'Agency' },
  { key: 'exited', label: 'Exited' },
];

/** The 8.2 query of a segment, search and page (search goes only from 2 characters; the API default hides EXITED). */
export function staffListQuery(segment: StaffSegment, q: string, page: number): StaffListQuery {
  const text = q.trim();
  return {
    ...(segment === 'security' || segment === 'housekeeping' || segment === 'technical'
      ? { category: CATEGORY_GROUPS[segment] }
      : {}),
    ...(segment === 'agency' ? { employerType: 'AGENCY' as const } : {}),
    ...(segment === 'exited' ? { status: ['EXITED' as const] } : {}),
    ...(text.length >= 2 ? { q: text.slice(0, 60) } : {}),
    page,
    limit: 20,
  };
}

const total = (r: { items: unknown[]; pagination?: { total: number } }) =>
  r.pagination?.total ?? r.items.length;

/** KPI row (11.1): Active, Inside now, Verification due (30 days), Agency. A tile the member cannot read shows "-". */
function StaffKpis({ tick }: { tick: number }) {
  const caps = useStaffCaps();
  const kpi = useLoad(async () => {
    const quiet = <T,>(p: Promise<T>) => p.catch(() => null);
    const [active, agency, inside, due] = await Promise.all([
      quiet(staffService.list({ status: ['ACTIVE'], limit: 1 }).then(total)),
      quiet(staffService.list({ employerType: 'AGENCY', limit: 1 }).then(total)),
      caps.attendance.read ? quiet(attendanceService.inside().then(r => r.staff.length)) : null,
      caps.verifications.read
        ? quiet(
            staffVerificationsService
              .list({ personType: 'STAFF', expiringWithinDays: 30, limit: 1 })
              .then(total),
          )
        : null,
    ]);
    return { active, agency, inside, due };
  }, `kpi-${tick}-${caps.attendance.read}-${caps.verifications.read}`);
  const v = (n: number | null | undefined) => (n == null ? '-' : n);
  return (
    <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4" aria-label="Staff figures" role="group">
      <Kpi label="Active" value={v(kpi.data?.active)} tone="ok" />
      <Kpi label="Inside now" value={v(kpi.data?.inside)} />
      <Kpi label="Verification due" value={v(kpi.data?.due)} tone={kpi.data?.due ? 'warn' : undefined} />
      <Kpi label="Agency" value={v(kpi.data?.agency)} />
    </div>
  );
}

/** Admin › Staff › Society staff (spec 11.1): KPI row, search, segments, table, Staff drawer, Add staff. */
export function SocietyStaffTab() {
  const caps = useStaffCaps();
  const outside = useStaffChangedTick();
  const [segment, setSegment] = useState<StaffSegment>('all');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [tick, setTick] = useState(0);
  const [open, setOpen] = useState<number | null>(null);
  const [adding, setAdding] = useState(false);
  const query = staffListQuery(segment, q, page);
  const load = useLoad(
    () =>
      staffService.list(query).catch(e => {
        throw plainStaffError(e);
      }),
    `${JSON.stringify(query)}-${tick}-${outside}`,
  );
  const changed = () => setTick(t => t + 1);
  const add = caps.staff.create ? <Button onClick={() => setAdding(true)}>Add staff</Button> : undefined;

  return (
    <div>
      <StaffKpis tick={tick + outside} />
      <div className="mb-1 flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-[220px] flex-1">
          <Input
            label="Search"
            type="search"
            placeholder="Name, employee code or last 4 digits of mobile"
            value={q}
            maxLength={60}
            onChange={e => (setQ(e.target.value), setPage(1))}
          />
        </div>
        {add && <div className="pb-4">{add}</div>}
      </div>
      <Segments
        label="Staff group"
        options={SEGMENTS}
        value={segment}
        onChange={k => (setSegment(k), setPage(1))}
      />
      <LoadState
        load={load}
        feature="Staff"
        isEmpty={d => d.items.length === 0}
        empty={
          segment === 'all' && !q.trim()
            ? {
                title: 'No staff yet',
                text: 'No staff yet. Add your housekeeping, security and maintenance team.',
                action: add,
              }
            : { title: 'No staff match', text: 'Try another group or search.' }
        }
      >
        {data => (
          <>
            <Table
              cards
              caption="Society staff"
              head={['Name', 'Category', 'Employer', 'Status', 'Police verification', 'Login', 'Inside', '']}
            >
              {data.items.map(s => {
                const login = LOGIN_STATUS_CHIP[s.login?.status ?? 'NONE'];
                return (
                  <tr key={s.id} className={tr}>
                    <td data-label="Name" className={td}>
                      <span className="flex items-center gap-2">
                        <Avatar name={s.name} />
                        <span className="min-w-0">
                          <span className="block font-semibold">{s.name}</span>
                          <span className="block text-[12.5px] text-muted">
                            {[s.employeeCode, s.mobile].filter(Boolean).join(' · ')}
                          </span>
                        </span>
                      </span>
                    </td>
                    <td data-label="Category" className={td}>
                      {CATEGORY_LABEL[s.category]}
                    </td>
                    <td data-label="Employer" className={td}>
                      {s.vendor ? s.vendor.name : EMPLOYER_LABEL[s.employerType]}
                    </td>
                    <td data-label="Status" className={td}>
                      <Chip tone={STAFF_STATUS_CHIP[s.status][1]}>{STAFF_STATUS_CHIP[s.status][0]}</Chip>
                    </td>
                    <td data-label="Police verification" className={td}>
                      <Chip tone={VERIFICATION_CHIP[s.verificationStatus][1]}>
                        {VERIFICATION_CHIP[s.verificationStatus][0]}
                      </Chip>
                    </td>
                    <td data-label="Login" className={td}>
                      <Chip tone={login[1]}>{login[0]}</Chip>
                    </td>
                    <td data-label="Inside" className={td}>
                      {s.insideNow ? <Chip tone="info">Inside</Chip> : <span className="text-muted">-</span>}
                    </td>
                    <td data-label="" className={`${td} text-right`}>
                      <Button
                        size="xs"
                        variant="glass"
                        aria-label={`Open ${s.name}`}
                        onClick={() => setOpen(s.id)}
                      >
                        Open
                      </Button>
                    </td>
                  </tr>
                );
              })}
            </Table>
            <Pager
              page={page}
              totalPages={data.pagination?.totalPages ?? 1}
              onPage={setPage}
              label="Pages of staff"
            />
          </>
        )}
      </LoadState>
      {open != null && (
        <StaffDrawer
          key={open}
          id={open}
          onClose={() => setOpen(null)}
          onChanged={changed}
          onOpen={setOpen}
        />
      )}
      {adding && (
        <StaffFormDialog
          onClose={() => setAdding(false)}
          onDone={s => {
            setAdding(false);
            changed();
            setOpen(s.id);
          }}
          onOpenOther={id => (setAdding(false), setOpen(id))}
        />
      )}
    </div>
  );
}
