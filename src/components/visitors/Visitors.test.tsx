import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  GATE_FEATURES,
  blacklistRaw,
  deliveryRaw,
  entryRaw,
  list,
  passRaw,
  summaryRaw,
} from '@/test/gateFixtures';
import { err, mockApi, navigationMock, ok, resetAll } from '@/test/helpers';
import { signInAs } from '@/test/residentsHelpers';
import { ToastProvider } from '@/components/ui/Toast';
import { visibleAdminNav } from '@/components/setup/AdminNav';
import { sampleMe } from '@/test/helpers';
import { blacklistBody, blacklistErrors } from './BlacklistTab';
import { GateCard, resetGateCardMemory } from './GateCard';
import { initialLogFilters, logQuery } from './LogTab';
import { emptyPassForm, passBody, passErrors } from './NewPassModal';
import { VisitorsScreen } from './VisitorsScreen';
import { visitorsService } from '@/services/visitors.service';

vi.mock('next/navigation', () => navigationMock());
beforeEach(() => {
  resetAll();
  resetGateCardMemory();
});

const VIEW = ['security.visitors.view'];
const ALL = ['security.visitors.view', 'security.visitors.edit', 'security.visitors.export'];
const PATROL = ['visitor.guard_patrolling_with_qr_checkpoints'];
const wrap = (ui: React.ReactNode) => render(<ToastProvider>{ui}</ToastProvider>);

describe('Visitors and gate page', () => {
  it('shows KPIs, guards on duty, the log and no edit or export without the keys', async () => {
    signInAs(VIEW, PATROL);
    mockApi({
      'GET /visitors/summary': ok(summaryRaw()),
      'GET /visitors/entries': ok([entryRaw()], 'OK', list([1])),
    });
    wrap(<VisitorsScreen />);
    expect(await screen.findByText('4 inside now')).toBeInTheDocument();
    expect(screen.getByText('Patrol compliance')).toBeInTheDocument();
    expect(screen.getByText('93%')).toBeInTheDocument();
    expect(screen.getByRole('meter', { name: 'Patrol of Pradeep Singh' })).toHaveAttribute(
      'aria-valuenow',
      '92',
    );
    expect(screen.getByText('No SOS alerts today')).toBeInTheDocument();
    const table = await screen.findByRole('table', { name: 'Visitor log' });
    expect(within(table).getByText('Rahul Mehta')).toBeInTheDocument();
    expect(within(table).getByText('Meeting · Web push')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Export CSV' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Mark exited' })).not.toBeInTheDocument();
  });

  it('hides the patrol tile without Premium patrol and shows a red SOS banner', async () => {
    signInAs(VIEW, []);
    mockApi({
      'GET /visitors/summary': ok(
        summaryRaw({
          openSos: [
            { id: 9001, category: 'MEDICAL', unitLabel: 'B-504', createdAt: new Date().toISOString() },
          ],
        }),
      ),
      'GET /visitors/entries': ok([]),
    });
    wrap(<VisitorsScreen />);
    expect(await screen.findByText('4 inside now')).toBeInTheDocument();
    expect(screen.queryByText('Patrol compliance')).not.toBeInTheDocument();
    expect(screen.getByText(/SOS Medical · B-504/).closest('a')).toHaveAttribute(
      'href',
      '/admin/security?tab=sos',
    );
    expect(await screen.findByText('No visitors')).toBeInTheDocument();
  });

  it('maps the segment chips and search to the 8.11.1 filters', async () => {
    signInAs(VIEW);
    const api = mockApi({ 'GET /visitors/summary': ok(summaryRaw()), 'GET /visitors/entries': ok([]) });
    wrap(<VisitorsScreen />);
    await screen.findByText('No visitors');
    await userEvent.click(screen.getByRole('button', { name: 'Inside now' }));
    await waitFor(() => {
      const u = new URL(String(api.fn.mock.calls.at(-1)?.[0]));
      expect(u.searchParams.get('status')).toBe('INSIDE');
    });
    await userEvent.click(screen.getByRole('button', { name: 'Cabs' }));
    await waitFor(() => {
      const u = new URL(String(api.fn.mock.calls.at(-1)?.[0]));
      expect(u.searchParams.get('visitorType')).toBe('CAB');
      expect(u.searchParams.get('status')).toBeNull();
    });
  });

  it('marks an inside visitor exited with a reason and the version', async () => {
    signInAs(ALL, GATE_FEATURES);
    const api = mockApi({
      'GET /visitors/summary': ok(summaryRaw()),
      'GET /visitors/entries': ok([entryRaw()]),
      'POST /visitors/entries/9021/exit': ok(entryRaw({ status: 'EXITED' })),
    });
    wrap(<VisitorsScreen />);
    await userEvent.click(await screen.findByRole('button', { name: 'Mark exited' }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.type(within(dialog).getByLabelText(/Reason/), 'Left by back gate');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Mark exited' }));
    await waitFor(() =>
      expect(api.last('POST', '/visitors/entries/9021/exit')?.body).toEqual({
        reason: 'Left by back gate',
        version: 2,
      }),
    );
  });

  it('opens the row drawer with the photo, masked mobile, watchlist and timeline', async () => {
    signInAs(VIEW);
    mockApi({
      'GET /visitors/summary': ok(summaryRaw()),
      'GET /visitors/entries': ok([entryRaw()]),
      'GET /visitors/entries/9021': ok({
        ...entryRaw({ watchlist: { entryId: 5, reason: 'Argued with guard' }, syncConflict: 'CLOCK_SKEW' }),
        timeline: [{ at: '2026-10-30T12:30:00.000Z', label: 'Approved on the app', byName: 'Neha Shah' }],
      }),
      'GET /visitors/entries/9021/photo-url': ok({ url: 'https://files.example/p.jpg' }),
    });
    wrap(<VisitorsScreen />);
    await userEvent.click(await screen.findByRole('row', { name: 'Open visit of Rahul Mehta' }));
    expect(await screen.findByAltText('Photo of Rahul Mehta')).toHaveAttribute(
      'src',
      'https://files.example/p.jpg',
    );
    expect(screen.getByText('98XXXXX678')).toBeInTheDocument();
    expect(screen.getByText(/Argued with guard/)).toBeInTheDocument();
    expect(screen.getByText('The gate device clock was wrong')).toBeInTheDocument();
    expect(screen.getByText('Approved on the app')).toBeInTheDocument();
  });

  it('exports the CSV with the log filters', async () => {
    signInAs(ALL, GATE_FEATURES);
    const createUrl = vi.fn(() => 'blob:x');
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: createUrl, revokeObjectURL: vi.fn() }));
    const api = mockApi({
      'GET /visitors/summary': ok(summaryRaw()),
      'GET /visitors/entries': ok([]),
      'GET /visitors/entries/export': err(422, 'EXPORT_TOO_LARGE'),
    });
    wrap(<VisitorsScreen />);
    await screen.findByText('No visitors');
    await userEvent.click(screen.getByRole('button', { name: 'Export CSV' }));
    expect(
      await screen.findByText('The export is over 10,000 rows. Choose a shorter period.'),
    ).toBeInTheDocument();
    const u = new URL(String(api.last('GET', '/visitors/entries/export') && api.fn.mock.calls.at(-1)?.[0]));
    expect(u.searchParams.get('page')).toBeNull();
  });

  it('shows the upgrade card when the plan lacks the visitor log', async () => {
    signInAs(VIEW);
    mockApi({
      'GET /visitors/summary': err(402, 'FEATURE_NOT_IN_PLAN'),
      'GET /visitors/entries': err(402, 'FEATURE_NOT_IN_PLAN'),
    });
    wrap(<VisitorsScreen />);
    expect(await screen.findByText(/The visitor log is not available in your plan/)).toBeInTheDocument();
  });

  it('shows the error with its reference', async () => {
    signInAs(VIEW);
    mockApi({
      'GET /visitors/summary': ok(summaryRaw()),
      'GET /visitors/entries': err(500, 'INTERNAL_ERROR'),
    });
    wrap(<VisitorsScreen />);
    expect(await screen.findByText('req_test')).toBeInTheDocument();
  });
});

describe('tabs', () => {
  it('lists passes and cancels one', async () => {
    signInAs(ALL, GATE_FEATURES);
    const api = mockApi({
      'GET /visitors/summary': ok(summaryRaw()),
      'GET /visitors/entries': ok([]),
      'GET /visitors/passes': ok([
        passRaw(),
        passRaw({ id: 78, hostType: 'SOCIETY', unitLabel: null, visitorName: 'Diwali guests' }),
      ]),
      'POST /visitors/passes/77/cancel': ok(passRaw({ status: 'CANCELLED' })),
    });
    wrap(<VisitorsScreen />);
    await userEvent.click(screen.getByRole('tab', { name: 'Passes' }));
    expect(await screen.findByText('Society event')).toBeInTheDocument();
    expect(screen.getAllByText('0 of 1')).toHaveLength(2);
    // passes show the masked mobile only, with no reveal action (BR-17-59)
    expect(screen.getAllByText(/98XXXXX111/)).toHaveLength(2);
    expect(screen.queryByRole('button', { name: /reveal|show number/i })).not.toBeInTheDocument();
    await userEvent.click(screen.getAllByRole('button', { name: 'Cancel' })[0]);
    const dialog = await screen.findByRole('dialog');
    const reason = within(dialog).getByLabelText('Reason (optional)');
    expect(reason).not.toBeRequired();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Cancel pass' }));
    await waitFor(() => expect(api.last('POST', '/visitors/passes/77/cancel')?.body).toEqual({ version: 1 }));
  });

  it('hides Export CSV on a plan without the visitor log (Starter)', async () => {
    signInAs(ALL, []);
    mockApi({
      'GET /visitors/summary': ok(summaryRaw()),
      'GET /visitors/entries': err(402, 'FEATURE_NOT_IN_PLAN'),
    });
    wrap(<VisitorsScreen />);
    expect(await screen.findByText('4 inside now')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Export CSV' })).not.toBeInTheDocument();
  });

  it('does not send a blacklist edit that changes nothing', async () => {
    signInAs(ALL, GATE_FEATURES);
    const api = mockApi({
      'GET /visitors/summary': ok(summaryRaw()),
      'GET /visitors/entries': ok([]),
      'GET /visitors/blacklist': ok([blacklistRaw()]),
      'PATCH /visitors/blacklist/5': ok(blacklistRaw()),
    });
    wrap(<VisitorsScreen />);
    await userEvent.click(screen.getByRole('tab', { name: 'Blacklist' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Edit' }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(await within(dialog).findByText('Nothing changed.')).toBeInTheDocument();
    expect(api.last('PATCH', '/visitors/blacklist/5')).toBeUndefined();
  });

  it('marks a parcel returned', async () => {
    signInAs(ALL, GATE_FEATURES);
    const api = mockApi({
      'GET /visitors/summary': ok(summaryRaw()),
      'GET /visitors/entries': ok([]),
      'GET /visitors/deliveries': ok([deliveryRaw()]),
      'POST /visitors/deliveries/41/return': ok(deliveryRaw({ status: 'RETURNED' })),
    });
    wrap(<VisitorsScreen />);
    await userEvent.click(screen.getByRole('tab', { name: 'Deliveries' }));
    expect(await screen.findByText('30 h')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Mark returned' }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.type(within(dialog).getByLabelText(/Reason/), 'Refused');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Mark returned' }));
    await waitFor(() =>
      expect(api.last('POST', '/visitors/deliveries/41/return')?.body).toEqual({
        reason: 'Refused',
        version: 1,
      }),
    );
  });

  it('adds a blacklist entry with the mobile and blocks a name-only block', async () => {
    signInAs(ALL, GATE_FEATURES);
    const api = mockApi({
      'GET /visitors/summary': ok(summaryRaw()),
      'GET /visitors/entries': ok([]),
      'GET /visitors/blacklist': ok([blacklistRaw()]),
      'POST /visitors/blacklist': ok(blacklistRaw()),
    });
    wrap(<VisitorsScreen />);
    await userEvent.click(screen.getByRole('tab', { name: 'Blacklist' }));
    expect(await screen.findByText('XXXXXX0021')).toBeInTheDocument();
    await userEvent.click(screen.getAllByRole('button', { name: 'Add' })[0]);
    const dialog = await screen.findByRole('dialog');
    await userEvent.type(within(dialog).getByLabelText(/Name/), 'Ravi K');
    await userEvent.type(within(dialog).getByLabelText(/^Reason/), 'Stole a cycle');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Add' }));
    expect(await within(dialog).findByText(/name-only entry can only be Watch/)).toBeInTheDocument();
    await userEvent.type(within(dialog).getByLabelText(/Mobile/), '+91 98200 00021');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Add' }));
    await waitFor(() =>
      expect(api.last('POST', '/visitors/blacklist')?.body).toEqual({
        personName: 'Ravi K',
        mobile: '9820000021',
        action: 'BLOCK',
        reason: 'Stole a cycle',
      }),
    );
  });
});

describe('admin home and menu', () => {
  it('GateCard shows inside count, guards and the latest three', async () => {
    signInAs(VIEW);
    mockApi({ 'GET /visitors/summary': ok(summaryRaw()) });
    wrap(<GateCard />);
    expect(await screen.findByTestId('gate-inside')).toHaveTextContent('4 visitors inside now');
    expect(screen.getByText('1 guard on duty')).toBeInTheDocument();
    expect(screen.getByText('Asha Patil')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open' })).toHaveAttribute('href', '/admin/visitors');
  });
  it('GateCard stays hidden without the key or after a 402', async () => {
    signInAs([]);
    const first = wrap(<GateCard />);
    expect(screen.queryByText('At the gate')).not.toBeInTheDocument();
    first.unmount();
    signInAs(VIEW);
    mockApi({ 'GET /visitors/summary': err(402, 'FEATURE_NOT_IN_PLAN') });
    const second = wrap(<GateCard />);
    await waitFor(() => expect(second.container.querySelector('[data-testid="gate-inside"]')).toBeNull());
  });
  it('the menu shows Visitors and Security for the right keys', () => {
    const groups = visibleAdminNav(sampleMe({ permissions: ['security.incidents.view'] }));
    const items = groups.flatMap(g => g.items.map(i => i.href));
    expect(items).toContain('/admin/security');
    expect(items).not.toContain('/admin/visitors');
  });
});

describe('form rules', () => {
  it('logQuery maps segments and defaults the end date to the start', () => {
    expect(logQuery({ ...initialLogFilters, segment: 'INSIDE' })).toMatchObject({
      status: 'INSIDE',
      visitorType: undefined,
    });
    expect(logQuery({ ...initialLogFilters, segment: 'SERVICE', from: '2026-11-01' })).toMatchObject({
      visitorType: 'SERVICE',
      from: '2026-11-01',
      to: '2026-11-01',
    });
  });
  it('passErrors and passBody follow the pass type', () => {
    expect(Object.keys(passErrors(emptyPassForm))).toEqual(
      expect.arrayContaining(['unitId', 'visitorName', 'validFrom']),
    );
    const rec = {
      ...emptyPassForm,
      passType: 'RECURRING' as const,
      unitId: 340,
      visitorName: 'Maid Sunita',
      visitorMobile: '09820011111',
      startDate: '2026-11-20',
      endDate: '2027-05-20',
      daysOfWeek: ['FRI' as const, 'MON' as const],
      windowStart: '07:00',
      windowEnd: '09:00',
    };
    expect(passErrors(rec)).toEqual({});
    expect(passBody(rec)).toEqual({
      passType: 'RECURRING',
      hostType: 'UNIT',
      unitId: 340,
      visitorType: 'GUEST',
      visitorName: 'Maid Sunita',
      visitorMobile: '9820011111',
      sendToVisitor: true,
      guestCount: 1,
      startDate: '2026-11-20',
      endDate: '2027-05-20',
      daysOfWeek: ['MON', 'FRI'],
      windowStart: '07:00',
      windowEnd: '09:00',
    });
    const one = passBody({
      ...emptyPassForm,
      unitId: 1,
      visitorName: 'A B',
      validFrom: '2026-11-20T10:00',
      validUntil: '2026-11-20T12:00',
    });
    expect(one.validFrom).toBe('2026-11-20T10:00:00+05:30');
    expect(one.maxEntries).toBe(1);
    expect(one.startDate).toBeUndefined();
  });
  it('blacklist rules', () => {
    const base = {
      personName: '',
      mobile: '',
      vehicleNumber: '',
      action: 'WATCH' as const,
      reason: 'Fight at gate',
      expiresAt: '',
    };
    expect(blacklistErrors(base, false).personName).toBeDefined();
    expect(blacklistErrors({ ...base, vehicleNumber: 'mh 12-ab 1234', action: 'BLOCK' }, false)).toEqual({});
    expect(blacklistBody({ ...base, vehicleNumber: 'mh 12-ab 1234' }).vehicleNumber).toBe('MH12AB1234');
  });
});

describe('spec 11.1 details', () => {
  it('lays out a phone: KPIs 2 by 2, rows as labelled cards, guards card after the list', async () => {
    signInAs(ALL, PATROL);
    mockApi({
      'GET /visitors/summary': ok(summaryRaw()),
      'GET /visitors/entries': ok([entryRaw()]),
    });
    wrap(<VisitorsScreen />);
    const kpis = await screen.findByTestId('gate-kpis');
    expect(kpis).toHaveClass('grid-cols-2', 'md:grid-cols-4');
    expect(within(kpis).getAllByText(/Inside now|Entries today|Deliveries|Patrol compliance/)).toHaveLength(
      4,
    );
    const table = await screen.findByRole('table', { name: 'Visitor log' });
    expect(table).toHaveClass('max-sm:block');
    const row = within(table).getByRole('row', { name: 'Open visit of Rahul Mehta' });
    expect(row).toHaveClass('max-sm:block', 'max-sm:rounded-2xl');
    const cells = within(row).getAllByRole('cell');
    expect(cells.map(c => c.getAttribute('data-label'))).toEqual([
      'Visitor',
      'To flat',
      'Gate',
      'In',
      'Out',
      '',
    ]);
    expect(cells[0].className).toContain('max-sm:before:content-[attr(data-label)]');
    const guards = screen.getByRole('list', { name: 'Guards on duty' });
    expect(table.compareDocumentPosition(guards) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('shows KPI skeletons while the summary loads and the guard shift start time', async () => {
    signInAs(VIEW);
    let release: (v: unknown) => void = () => undefined;
    const pending = new Promise(r => (release = r));
    mockApi({
      'GET /visitors/summary': () => ok(summaryRaw()),
      'GET /visitors/entries': ok([]),
    });
    const spy = vi.spyOn(visitorsService, 'summary').mockImplementation(() =>
      pending.then(() => ({
        insideNow: 2,
        entriesToday: 3,
        deliveriesToday: 1,
        waitingNow: 0,
        parcelsAtGate: 0,
        patrolCompliancePct: null,
        guardsOnDuty: [
          {
            userId: 88,
            name: 'Pradeep Singh',
            gate: 'Gate 1',
            since: '2026-10-30T02:27:41.120Z',
            patrolPct: null,
          },
        ],
        openSos: [],
        latestInside: [],
      })),
    );
    wrap(<VisitorsScreen />);
    expect(await screen.findAllByTestId('kpi-skeleton')).toHaveLength(4);
    release(null);
    expect(await screen.findByText('2 inside now')).toBeInTheDocument();
    expect(screen.queryByTestId('kpi-skeleton')).not.toBeInTheDocument();
    expect(screen.getByText('Gate 1 · since 7:57 am')).toBeInTheDocument();
    expect(screen.queryByRole('meter')).not.toBeInTheDocument();
    spy.mockRestore();
  });

  it('says the dashboard is not in the plan in the guards card on a 402 summary', async () => {
    signInAs(VIEW);
    mockApi({
      'GET /visitors/summary': err(402, 'FEATURE_NOT_IN_PLAN'),
      'GET /visitors/entries': ok([]),
    });
    wrap(<VisitorsScreen />);
    expect(
      await screen.findByText('The gate dashboard is not part of your current plan.'),
    ).toBeInTheDocument();
    expect(screen.queryByTestId('gate-kpis')).not.toBeInTheDocument();
    expect(screen.queryByText(/numbers could not be loaded/)).not.toBeInTheDocument();
  });

  const openRevealDrawer = (mobileReply: Parameters<typeof mockApi>[0][string]) => {
    signInAs([...VIEW, 'residents.contacts.view']);
    const api = mockApi({
      'GET /visitors/summary': ok(summaryRaw()),
      'GET /visitors/entries': ok([entryRaw()]),
      'GET /visitors/entries/9021': ok({ ...entryRaw(), timeline: [] }),
      'GET /visitors/entries/9021/photo-url': err(404, 'PHOTO_NOT_AVAILABLE'),
      'GET /visitors/entries/9021/mobile': mobileReply,
    });
    wrap(<VisitorsScreen />);
    return api;
  };
  const revealCalls = (api: ReturnType<typeof mockApi>) =>
    api.calls.filter(c => c.method === 'GET' && c.path === '/visitors/entries/9021/mobile').length;

  it('shows the masked mobile and fetches the full one once on Show number', async () => {
    const api = openRevealDrawer(ok({ mobile: '9876500678' }));
    await userEvent.click(await screen.findByRole('row', { name: 'Open visit of Rahul Mehta' }));
    expect(await screen.findByText('98XXXXX678')).toBeInTheDocument();
    expect(screen.queryByText('9876500678')).not.toBeInTheDocument();
    expect(screen.getByText('The photo is not available.')).toBeInTheDocument();
    expect(revealCalls(api)).toBe(0);
    await userEvent.click(screen.getByRole('button', { name: 'Show number' }));
    expect(await screen.findByText('9876500678')).toBeInTheDocument();
    expect(screen.queryByText('98XXXXX678')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Show number' })).not.toBeInTheDocument();
    expect(revealCalls(api)).toBe(1);
  });

  it('does not keep a revealed number across drawers', async () => {
    const api = openRevealDrawer(ok({ mobile: '9876500678' }));
    await userEvent.click(await screen.findByRole('row', { name: 'Open visit of Rahul Mehta' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Show number' }));
    expect(await screen.findByText('9876500678')).toBeInTheDocument();
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: /close/i }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await userEvent.click(screen.getByRole('row', { name: 'Open visit of Rahul Mehta' }));
    expect(await screen.findByRole('button', { name: 'Show number' })).toBeInTheDocument();
    expect(screen.queryByText('9876500678')).not.toBeInTheDocument();
    expect(revealCalls(api)).toBe(1);
  });

  it('says so when the visitor was anonymised', async () => {
    openRevealDrawer(ok({ mobile: null }));
    await userEvent.click(await screen.findByRole('row', { name: 'Open visit of Rahul Mehta' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Show number' }));
    expect(await screen.findByText('The number is no longer stored for this visitor.')).toBeInTheDocument();
    expect(screen.getByText('98XXXXX678')).toBeInTheDocument();
  });

  it('shows a plain message when the reveal fails', async () => {
    openRevealDrawer(err(404, 'VISITOR_ENTRY_NOT_FOUND'));
    await userEvent.click(await screen.findByRole('row', { name: 'Open visit of Rahul Mehta' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Show number' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Could not show the number: This visit no longer exists.',
    );
    expect(screen.getByText('98XXXXX678')).toBeInTheDocument();
  });

  it('has no reveal button and no Mark exited in the drawer for a viewer', async () => {
    signInAs(VIEW);
    mockApi({
      'GET /visitors/summary': ok(summaryRaw()),
      'GET /visitors/entries': ok([entryRaw({ hasPhoto: false })]),
      'GET /visitors/entries/9021': ok({ ...entryRaw({ hasPhoto: false }), timeline: [] }),
    });
    wrap(<VisitorsScreen />);
    await userEvent.click(await screen.findByRole('row', { name: 'Open visit of Rahul Mehta' }));
    const drawer = await screen.findByRole('dialog');
    expect(await within(drawer).findByText('98XXXXX678')).toBeInTheDocument();
    expect(within(drawer).getByText(/No photo/)).toBeInTheDocument();
    expect(within(drawer).queryByRole('button', { name: 'Show number' })).not.toBeInTheDocument();
    expect(within(drawer).queryByRole('button', { name: 'Mark exited' })).not.toBeInTheDocument();
  });

  it('downloads the CSV with the segment filter and no paging', async () => {
    signInAs(ALL, GATE_FEATURES);
    const createUrl = vi.fn(() => 'blob:x');
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: createUrl, revokeObjectURL: vi.fn() }));
    mockApi({ 'GET /visitors/summary': ok(summaryRaw()), 'GET /visitors/entries': ok([]) });
    const spy = vi
      .spyOn(visitorsService, 'exportCsv')
      .mockResolvedValue(new Blob(['a,b'], { type: 'text/csv' }));
    wrap(<VisitorsScreen />);
    await screen.findByText('No visitors');
    await userEvent.click(screen.getByRole('button', { name: 'Deliveries' }));
    await userEvent.click(screen.getByRole('button', { name: 'Export CSV' }));
    await waitFor(() => expect(createUrl).toHaveBeenCalled());
    expect(spy.mock.calls[0][0]).toMatchObject({
      visitorType: 'DELIVERY',
      page: undefined,
      limit: undefined,
    });
    spy.mockRestore();
  });

  it('shows the upgrade card on the passes, deliveries and blacklist tabs and hides edit buttons for viewers', async () => {
    signInAs(VIEW);
    mockApi({
      'GET /visitors/summary': ok(summaryRaw()),
      'GET /visitors/entries': ok([]),
      'GET /visitors/passes': ok([passRaw()]),
      'GET /visitors/deliveries': err(402, 'FEATURE_NOT_IN_PLAN'),
      'GET /visitors/blacklist': ok([blacklistRaw()]),
    });
    wrap(<VisitorsScreen />);
    await userEvent.click(screen.getByRole('tab', { name: 'Passes' }));
    expect(await screen.findByText('0 of 1')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'New pass' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cancel' })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('tab', { name: 'Deliveries' }));
    expect(await screen.findByText(/Parcels at the gate is not available in your plan/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('tab', { name: 'Blacklist' }));
    expect(await screen.findByText('XXXXXX0021')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Edit' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Add' })).not.toBeInTheDocument();
  });

  it('edits and removes a blacklist entry with the version', async () => {
    signInAs(ALL, GATE_FEATURES);
    const api = mockApi({
      'GET /visitors/summary': ok(summaryRaw()),
      'GET /visitors/entries': ok([]),
      'GET /visitors/blacklist': ok([blacklistRaw()]),
      'PATCH /visitors/blacklist/5': ok(blacklistRaw({ action: 'WATCH' })),
      'POST /visitors/blacklist/5/remove': ok(blacklistRaw({ status: 'REMOVED' })),
    });
    wrap(<VisitorsScreen />);
    await userEvent.click(screen.getByRole('tab', { name: 'Blacklist' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Edit' }));
    let dialog = await screen.findByRole('dialog');
    await userEvent.selectOptions(within(dialog).getByLabelText('Action'), 'WATCH');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(api.last('PATCH', '/visitors/blacklist/5')?.body).toMatchObject({
        action: 'WATCH',
        expiresAt: null,
        version: 1,
      }),
    );
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await userEvent.click(screen.getByRole('button', { name: 'Remove' }));
    dialog = await screen.findByRole('dialog');
    await userEvent.type(within(dialog).getByLabelText(/Reason/), 'Settled with the committee');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Remove' }));
    await waitFor(() =>
      expect(api.last('POST', '/visitors/blacklist/5/remove')?.body).toEqual({
        reason: 'Settled with the committee',
        version: 1,
      }),
    );
  });

  it('GateCard asks again after a network failure', async () => {
    signInAs(VIEW);
    mockApi({ 'GET /visitors/summary': err(500, 'INTERNAL_ERROR') });
    const first = wrap(<GateCard />);
    await waitFor(() => expect(first.container.querySelector('[data-testid="gate-inside"]')).toBeNull());
    first.unmount();
    mockApi({ 'GET /visitors/summary': ok(summaryRaw()) });
    wrap(<GateCard />);
    expect(await screen.findByTestId('gate-inside')).toHaveTextContent('4 visitors inside now');
  });
});
