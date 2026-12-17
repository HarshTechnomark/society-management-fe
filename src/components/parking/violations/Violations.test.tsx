import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '@/components/ui/Toast';
import { configureApiClient } from '@/lib/apiClient';
import { setMe } from '@/lib/auth';
import { configureFileUploader } from '@/lib/fileUpload';
import { err, mockApi, navigationMock, ok, resetAll, sampleMe, search } from '@/test/helpers';
import {
  againstRaw,
  createdRaw,
  offenderRaw,
  pageOf,
  violationDetailRaw,
  violationRaw,
} from '@/test/parkingViolationsFixtures';
import { AgainstMyFlatScreen } from './AgainstMyFlatScreen';
import { GateReportViolationScreen } from './GateReportViolationScreen';
import { ReportProblemScreen } from './ReportProblemScreen';
import { ViolationsTab } from './ViolationsTab';

vi.mock('next/navigation', () => navigationMock());

type Routes = Parameters<typeof mockApi>[0];
const ADMIN = [
  'parking.violations.view',
  'parking.violations.create',
  'parking.violations.edit',
  'parking.violations.approve',
  'parking.slots.view',
];
const FINES = 'parking.parking_fines';
const RESIDENT = [
  'resident.helpdesk.view',
  'resident.helpdesk.create',
  'resident.helpdesk.edit',
  'resident.household.edit',
];
const RES_FEATURES = ['parking.parking_violations', 'parking.block_my_car_alert'];

function show(
  ui: React.ReactElement,
  routes: Routes,
  perms: string[],
  features: string[],
  status = 'ACTIVE',
) {
  setMe(
    sampleMe({
      permissions: perms,
      features,
      memberships: [
        {
          societyId: 1,
          societyName: 'Sky Heights',
          city: null,
          societyStatus: status,
          memberId: 1,
          roleKey: 'owner',
          roleName: 'Owner',
          roleScope: 'society',
          status: 'ACTIVE',
        },
      ],
    }),
  );
  const api = mockApi(routes);
  render(<ToastProvider>{ui}</ToastProvider>);
  return api;
}
const photo = () => new File(['x'], 'car.jpg', { type: 'image/jpeg' });
beforeEach(() => {
  resetAll();
  configureFileUploader({ upload: async () => ({ fileId: 55 }) });
});

describe('admin Violations tab (11.1)', () => {
  const list: Routes = {
    'GET /parking/violations': ok([violationRaw()], 'OK', { pagination: pageOf([1]) }),
    'GET /parking/violations/301': ok(violationDetailRaw()),
  };

  it('lists cards with plate, place, offender, reporter and age; opens the detail with photos', async () => {
    show(<ViolationsTab />, list, ADMIN, [FINES]);
    const cards = await screen.findByRole('list', { name: 'Violations' });
    expect(cards).toHaveTextContent('Wrong slot · MH 14 XY 9999');
    expect(cards).toHaveTextContent('Slot B1-045');
    expect(cards).toHaveTextContent('Flat A-0402');
    expect(cards).toHaveTextContent('by Asha Rao (A-0101)');
    expect(cards).toHaveTextContent('25 min');
    await userEvent.click(within(cards).getByRole('button', { name: 'Open PVL/2026-27/000012' }));
    const photos = await screen.findByRole('list', { name: 'Photos' });
    expect(within(photos).getByRole('img', { name: 'Photo 1' })).toHaveAttribute(
      'src',
      'https://files.test/901',
    );
    expect(photos).toHaveTextContent('File not available');
    expect(screen.getByRole('list', { name: 'Timeline' })).toHaveTextContent('Reported · Asha Rao');
    // owner already known: no Identify; open: Resolve and Dismiss; not fineable yet
    expect(screen.queryByRole('button', { name: 'Identify plate' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Resolve' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Fine' })).toBeNull();
  });

  it('shows the empty state', async () => {
    show(<ViolationsTab />, { 'GET /parking/violations': ok([], 'OK', { pagination: pageOf([]) }) }, ADMIN, [
      FINES,
    ]);
    expect(await screen.findByText('No parking complaints. Good news.')).toBeInTheDocument();
  });

  it('filters by status and type through the query', async () => {
    const api = show(<ViolationsTab />, list, ADMIN, [FINES]);
    await screen.findByRole('list', { name: 'Violations' });
    await userEvent.selectOptions(screen.getByLabelText('Status'), 'RESOLVED');
    await userEvent.selectOptions(screen.getByLabelText('Type'), 'BLOCKING');
    await waitFor(() => {
      const u = new URL(String(api.fn.mock.calls.at(-1)?.[0]));
      expect(u.searchParams.get('status')).toBe('RESOLVED');
      expect(u.searchParams.get('violationType')).toBe('BLOCKING');
    });
  });

  it('resolves with isConfirmed false and the note', async () => {
    const api = show(
      <ViolationsTab />,
      { ...list, 'POST /parking/violations/301/resolve': ok(violationRaw({ status: 'RESOLVED' })) },
      ADMIN,
      [FINES],
    );
    await userEvent.click(await screen.findByRole('button', { name: 'Open PVL/2026-27/000012' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Resolve' }));
    const dialog = await screen.findByRole('dialog', { name: 'Resolve' });
    await userEvent.click(within(dialog).getByRole('checkbox'));
    await userEvent.type(within(dialog).getByLabelText(/Resolution note/), 'Moved by owner');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Resolve' }));
    await waitFor(() =>
      expect(api.last('POST', '/parking/violations/301/resolve')?.body).toEqual({
        version: 2,
        isConfirmed: false,
        resolutionNote: 'Moved by owner',
      }),
    );
  });

  it('identifies an unknown plate', async () => {
    const api = show(
      <ViolationsTab />,
      {
        'GET /parking/violations': ok([violationRaw({ status: 'OPEN', offenderUnit: null, regNo: null })]),
        'GET /parking/violations/301': ok(
          violationDetailRaw({ status: 'OPEN', offenderUnit: null, regNo: null, regNoDisplay: null }),
        ),
        'POST /parking/violations/301/identify': ok(violationRaw()),
      },
      ADMIN,
      [FINES],
    );
    await userEvent.click(await screen.findByRole('button', { name: 'Open PVL/2026-27/000012' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Identify plate' }));
    const dialog = await screen.findByRole('dialog', { name: 'Identify plate' });
    await userEvent.type(within(dialog).getByLabelText(/Vehicle number/), 'mh14xy9999');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Identify' }));
    await waitFor(() =>
      expect(api.last('POST', '/parking/violations/301/identify')?.body).toEqual({
        version: 2,
        regNo: 'MH14XY9999',
      }),
    );
  });

  it('fines a resolved confirmed violation with the setting prefilled; step-up retries the same key', async () => {
    const fineable = { status: 'RESOLVED', isConfirmed: true, version: 4 };
    const stepUp = vi.fn(async () => true);
    const api = show(
      <ViolationsTab />,
      {
        'GET /parking/violations': ok([violationRaw(fineable)]),
        'GET /parking/violations/301': ok(violationDetailRaw(fineable)),
        'GET /society/settings': ok([{ key: 'parking.defaultFinePaise', value: 75000 }]),
        'POST /parking/violations/301/fine': [
          err(401, 'REAUTH_REQUIRED'),
          ok({
            id: 301,
            violationNo: 'PVL/2026-27/000012',
            finePaise: 75000,
            ruleViolationId: 7710,
            fineLeviedAt: new Date().toISOString(),
            version: 5,
          }),
        ],
      },
      ADMIN,
      [FINES],
    );
    configureApiClient({ stepUp });
    await userEvent.click(await screen.findByRole('button', { name: 'Open PVL/2026-27/000012' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Fine' }));
    const dialog = await screen.findByRole('dialog', { name: 'Fine flat A-0402' });
    await waitFor(() => expect(within(dialog).getByLabelText(/Amount/)).toHaveValue('750'));
    await userEvent.click(within(dialog).getByRole('button', { name: 'Levy fine' }));
    expect(await screen.findByText('Fine of ₹750 levied')).toBeInTheDocument();
    expect(stepUp).toHaveBeenCalledTimes(1);
    const fines = api.fn.mock.calls.filter(c => String(c[0]).endsWith('/fine'));
    expect(fines).toHaveLength(2);
    const key = (i: number) =>
      ((fines[i]![1] as RequestInit).headers as Record<string, string>)['Idempotency-Key'];
    expect(key(0)).toBeTruthy();
    expect(key(1)).toBe(key(0));
    expect(api.last('POST', '/parking/violations/301/fine')?.body).toEqual({
      version: 4,
      finePaise: 75000,
      description: 'Parking violation PVL/2026-27/000012',
    });
  });

  it('says the maker-checker rule when the reporter tries to fine', async () => {
    const fineable = { status: 'RESOLVED', isConfirmed: true };
    show(
      <ViolationsTab />,
      {
        'GET /parking/violations': ok([violationRaw(fineable)]),
        'GET /parking/violations/301': ok(violationDetailRaw(fineable)),
        'GET /society/settings': err(403, 'PERMISSION_DENIED'),
        'POST /parking/violations/301/fine': err(409, 'MAKER_CHECKER_VIOLATION'),
      },
      ADMIN,
      [FINES],
    );
    await userEvent.click(await screen.findByRole('button', { name: 'Open PVL/2026-27/000012' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Fine' }));
    const dialog = await screen.findByRole('dialog', { name: 'Fine flat A-0402' });
    await waitFor(() => expect(within(dialog).getByLabelText(/Amount/)).toHaveValue('500'));
    await userEvent.click(within(dialog).getByRole('button', { name: 'Levy fine' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('another person must levy the fine');
  });

  it('records a violation with a photo and a slot found by code', async () => {
    const api = show(
      <ViolationsTab />,
      {
        ...list,
        'GET /parking/slots': ok([{ id: 45, slotCode: 'B1-045' }]),
        'POST /parking/violations': ok(createdRaw()),
      },
      ADMIN,
      [FINES],
    );
    await userEvent.click(await screen.findByRole('button', { name: 'Record violation' }));
    const dialog = await screen.findByRole('dialog', { name: 'Record violation' });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Record' }));
    expect(within(dialog).getByText('Add at least one photo.')).toBeInTheDocument();
    expect(api.last('POST', '/parking/violations')).toBeUndefined();
    await userEvent.upload(within(dialog).getByLabelText(/Photos/), photo());
    await within(dialog).findByText('car.jpg');
    await userEvent.type(within(dialog).getByLabelText('Slot (optional)'), 'b1');
    await userEvent.click(await within(dialog).findByRole('button', { name: 'B1-045' }));
    await userEvent.type(within(dialog).getByLabelText(/Vehicle number/), 'mh14xy9999');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Record' }));
    await waitFor(() =>
      expect(api.last('POST', '/parking/violations')?.body).toEqual({
        violationType: 'WRONG_SLOT',
        regNo: 'MH14XY9999',
        slotId: 45,
        locationText: null,
        photoFileIds: [55],
        note: null,
      }),
    );
    expect(await screen.findByText('PVL/2026-27/000013 recorded, flat A-0402 told')).toBeInTheDocument();
  });

  it('locks Repeat offenders below Premium and lists them on Premium', async () => {
    show(<ViolationsTab />, list, ADMIN, [FINES]);
    await userEvent.click(await screen.findByRole('tab', { name: /Repeat offenders/ }));
    expect(screen.getByText(/Not available in your plan|Not in your plan/)).toBeInTheDocument();
  });

  it('shows repeat offenders and jumps to the flat’s violations', async () => {
    const api = show(
      <ViolationsTab />,
      {
        ...list,
        'GET /parking/violations/offenders': ok([offenderRaw()], 'OK', { pagination: pageOf([1]) }),
      },
      ADMIN,
      [FINES, 'parking.repeat_offender_handling'],
    );
    await userEvent.click(await screen.findByRole('tab', { name: 'Repeat offenders' }));
    const rows = await screen.findByRole('list', { name: 'Repeat offenders' });
    expect(rows).toHaveTextContent('4 confirmed · 1 fined');
    await userEvent.click(within(rows).getByRole('button', { name: 'Show violations' }));
    await waitFor(() => {
      const u = new URL(String(api.fn.mock.calls.at(-1)?.[0]));
      expect(u.pathname).toMatch(/\/parking\/violations$/);
      expect(u.searchParams.get('offenderUnitId')).toBe('12');
    });
  });

  it('asks for access without the view permission', async () => {
    show(<ViolationsTab />, {}, ['parking.slots.view'], [FINES]);
    expect(await screen.findByText('You do not have access')).toBeInTheDocument();
  });
});

describe('guard Report violation (11.3)', () => {
  const GUARD = ['gate.vehicles.view', 'gate.vehicles.create'];

  const gateRow = (over: Record<string, unknown> = {}) => ({
    id: 310,
    violationNo: 'PVL/2026-27/000013',
    violationType: 'NO_PARKING_ZONE',
    status: 'OPEN',
    regNo: null,
    regNoDisplay: null,
    slotCode: null,
    location: null,
    locationText: 'In front of gate 2',
    offenderUnitLabel: null,
    createdAt: new Date(Date.now() - 10 * 60_000).toISOString(),
    escalatedAt: null,
    version: 1,
    ...over,
  });
  const gateList = (items: unknown[], total = items.length) =>
    ok(items, 'OK', {
      pagination: { page: 1, limit: 20, total, totalPages: Math.max(1, Math.ceil(total / 20)) },
    });
  const gateUrls = (api: ReturnType<typeof show>) =>
    api.fn.mock.calls
      .map(c => new URL(String(c[0])))
      .filter(u => u.pathname.endsWith('/gate/parking/violations'));

  it('reports, lists open violations from the gate route and resolves through it', async () => {
    const api = show(
      <GateReportViolationScreen />,
      {
        'GET /gate/parking/violations': [
          gateList([]),
          gateList([
            gateRow(),
            gateRow({
              id: 311,
              violationNo: 'PVL/2026-27/000009',
              violationType: 'WRONG_SLOT',
              status: 'ESCALATED',
              regNo: 'MH12AB1234',
              regNoDisplay: 'MH 12 AB 1234',
              slotCode: 'B1-045',
              location: 'Tower A / Basement 1',
              locationText: null,
              offenderUnitLabel: 'C-0704',
            }),
          ]),
          gateList([]),
        ],
        'POST /gate/parking/violations': ok(createdRaw({ status: 'OPEN', offenderUnitLabel: null })),
        'POST /gate/parking/violations/310/resolve': ok(
          violationRaw({ id: 310, violationNo: 'PVL/2026-27/000013', status: 'RESOLVED', version: 2 }),
        ),
      },
      GUARD,
      [FINES],
    );
    expect(await screen.findByText('No open violations')).toBeInTheDocument();
    await userEvent.upload(screen.getByLabelText(/Photos/), photo());
    await screen.findByText('car.jpg');
    await userEvent.selectOptions(screen.getByLabelText(/What is wrong/), 'NO_PARKING_ZONE');
    await userEvent.type(screen.getByLabelText(/^Place/), 'In front of gate 2');
    await userEvent.click(screen.getByRole('button', { name: 'Report' }));
    expect(await screen.findByRole('status')).toHaveTextContent('PVL/2026-27/000013 reported');
    expect(screen.getByRole('status')).toHaveTextContent('The owner is not known yet.');
    expect(api.last('POST', '/gate/parking/violations')?.body).toMatchObject({
      violationType: 'NO_PARKING_ZONE',
      regNo: null,
      locationText: 'In front of gate 2',
      photoFileIds: [55],
    });
    // the list is reloaded from the server, not kept on the device
    const open = await screen.findByRole('list', { name: 'Open violations' });
    expect(open).toHaveTextContent('No parking zone · Plate not read');
    expect(open).toHaveTextContent('PVL/2026-27/000013 · In front of gate 2');
    expect(open).toHaveTextContent('Wrong slot · MH 12 AB 1234');
    expect(open).toHaveTextContent('PVL/2026-27/000009 · Slot B1-045 · Flat C-0704');
    expect(Object.keys(localStorage).filter(k => k.startsWith('parking.gate'))).toEqual([]);
    await userEvent.click(within(open).getByRole('button', { name: 'Resolve PVL/2026-27/000013' }));
    await waitFor(() =>
      expect(api.last('POST', '/gate/parking/violations/310/resolve')?.body).toEqual({ version: 1 }),
    );
    expect(await screen.findByText('No open violations')).toBeInTheDocument();
  });

  it('filters by type and pages on the server', async () => {
    const page1 = Array.from({ length: 20 }, (_, i) =>
      gateRow({ id: 400 + i, violationNo: `PVL/2026-27/${String(100 - i).padStart(6, '0')}` }),
    );
    const api = show(
      <GateReportViolationScreen />,
      {
        'GET /gate/parking/violations': [
          gateList(page1, 21),
          gateList([gateRow({ id: 499, violationNo: 'PVL/2026-27/000001' })], 21),
          gateList([gateRow({ violationType: 'BLOCKING' })]),
        ],
      },
      GUARD,
      [FINES],
    );
    const open = await screen.findByRole('list', { name: 'Open violations' });
    expect(within(open).getAllByRole('listitem')).toHaveLength(20);
    await userEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(await screen.findByText('Page 2 of 2')).toBeInTheDocument();
    expect(gateUrls(api).at(-1)!.searchParams.get('page')).toBe('2');
    await userEvent.selectOptions(screen.getByLabelText('Type'), 'BLOCKING');
    await waitFor(() => expect(gateUrls(api).at(-1)!.searchParams.get('violationType')).toBe('BLOCKING'));
    expect(gateUrls(api).at(-1)!.searchParams.get('page')).toBe('1');
  });

  it('starts with the plate from the vehicle lookup (?regNo=) and has a Home link', async () => {
    search.current = new URLSearchParams('regNo=KA01ZZ9999');
    try {
      show(<GateReportViolationScreen />, {}, ['gate.vehicles.create'], [FINES]);
      expect(await screen.findByLabelText(/Vehicle number/)).toHaveValue('KA01ZZ9999');
      expect(screen.getByTestId('gate-home-link')).toHaveAttribute('href', '/gate');
    } finally {
      search.current = new URLSearchParams();
    }
  });

  it('reports without listing when the guard lacks gate.vehicles.view', async () => {
    const api = show(<GateReportViolationScreen />, {}, ['gate.vehicles.create'], [FINES]);
    expect(await screen.findByRole('button', { name: 'Report' })).toBeInTheDocument();
    expect(screen.queryByText('Open violations')).toBeNull();
    expect(api.calls.some(c => c.path === '/gate/parking/violations')).toBe(false);
  });

  it('shows the plan lock without parking fines', async () => {
    show(<GateReportViolationScreen />, {}, GUARD, []);
    expect(await screen.findByText(/Not available in your plan|Not in your plan/)).toBeInTheDocument();
    expect(screen.getByText(/^Parking violations is not (available|part)/)).toBeInTheDocument();
  });
});

describe('resident Report parking problem (11.2)', () => {
  const routes: Routes = {
    'GET /me/parking': ok({ units: [{ unitId: 7, unitLabel: 'A-0101', slots: [{ slotCode: 'B1-045' }] }] }),
    'GET /me/parking/violations': ok({
      reportedByMe: [{ ...violationRaw(), reporter: undefined }],
      againstMyUnits: [],
    }),
    'POST /me/parking/violations': ok(createdRaw({ violationNo: 'PVL/2026-27/000014' })),
    'POST /me/parking/violations/301/resolve': ok(violationRaw({ status: 'RESOLVED' })),
  };

  it('sends a blocking alert from my slot with my flat', async () => {
    const api = show(<ReportProblemScreen />, routes, RESIDENT, RES_FEATURES);
    await screen.findByRole('button', { name: 'My slot B1-045' });
    expect(screen.getByLabelText(/What is wrong/)).toHaveTextContent('Car in my slotBlocking my carOther');
    await userEvent.selectOptions(screen.getByLabelText(/What is wrong/), 'BLOCKING');
    await userEvent.upload(screen.getByLabelText(/Photos/), photo());
    await screen.findByText('car.jpg');
    await userEvent.click(screen.getByRole('button', { name: 'My slot B1-045' }));
    await userEvent.click(screen.getByRole('button', { name: 'Send report' }));
    await waitFor(() =>
      expect(api.last('POST', '/me/parking/violations')?.body).toEqual({
        unitId: 7,
        violationType: 'BLOCKING',
        regNo: null,
        slotId: null,
        locationText: 'My slot B1-045',
        photoFileIds: [55],
        note: null,
      }),
    );
    expect(await screen.findByText(/Alert sent \(PVL\/2026-27\/000014\)/)).toBeInTheDocument();
  });

  it('sends the slotId of my slot (BR-19-42 merging) and keeps the words as fallback', async () => {
    const api = show(
      <ReportProblemScreen />,
      {
        ...routes,
        'GET /me/parking': ok({
          units: [
            {
              unitId: 7,
              unitLabel: 'A-0101',
              slots: [{ allotmentId: 1, slotId: 45, slotCode: 'B1-045' }],
            },
          ],
        }),
      },
      RESIDENT,
      RES_FEATURES,
    );
    await userEvent.click(await screen.findByRole('button', { name: 'My slot B1-045' }));
    await userEvent.upload(screen.getByLabelText(/Photos/), photo());
    await screen.findByText('car.jpg');
    await userEvent.type(screen.getByLabelText('Vehicle number'), 'MH12AB1234');
    await userEvent.click(screen.getByRole('button', { name: 'Send report' }));
    await waitFor(() =>
      expect(api.last('POST', '/me/parking/violations')?.body).toMatchObject({
        unitId: 7,
        violationType: 'WRONG_SLOT',
        regNo: 'MH12AB1234',
        slotId: 45,
        locationText: 'My slot B1-045',
      }),
    );
  });

  it('drops the slotId when the place is typed over', async () => {
    const api = show(
      <ReportProblemScreen />,
      {
        ...routes,
        'GET /me/parking': ok({
          units: [
            { unitId: 7, unitLabel: 'A-0101', slots: [{ allotmentId: 1, slotId: 45, slotCode: 'B1-045' }] },
          ],
        }),
      },
      RESIDENT,
      RES_FEATURES,
    );
    await userEvent.click(await screen.findByRole('button', { name: 'My slot B1-045' }));
    await userEvent.upload(screen.getByLabelText(/Photos/), photo());
    await screen.findByText('car.jpg');
    await userEvent.type(screen.getByLabelText(/^Place/), ' entrance');
    await userEvent.click(screen.getByRole('button', { name: 'Send report' }));
    await waitFor(() =>
      expect(api.last('POST', '/me/parking/violations')?.body).toMatchObject({
        slotId: null,
        locationText: 'My slot B1-045 entrance',
      }),
    );
  });

  it('hides Blocking without the Premium alert and says the self-report rule', async () => {
    show(
      <ReportProblemScreen />,
      { ...routes, 'POST /me/parking/violations': err(422, 'VIOLATION_SELF_REPORT') },
      RESIDENT,
      ['parking.parking_violations'],
    );
    const type = await screen.findByLabelText(/What is wrong/);
    expect(type).not.toHaveTextContent('Blocking my car');
    await userEvent.upload(screen.getByLabelText(/Photos/), photo());
    await screen.findByText('car.jpg');
    await userEvent.type(screen.getByLabelText(/^Place/), 'Basement 1');
    await userEvent.click(screen.getByRole('button', { name: 'Send report' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('registered to your own flat');
  });

  it('offers only Blocking my car while the society is suspended', async () => {
    show(<ReportProblemScreen />, routes, RESIDENT, RES_FEATURES, 'SUSPENDED');
    expect(await screen.findByText(/You can still send a “Blocking my car” alert/)).toBeInTheDocument();
    expect(screen.getByLabelText(/What is wrong/)).toHaveTextContent(/^Blocking my car$/);
  });

  it('lists my reports without reporter fields and marks one sorted', async () => {
    const api = show(<ReportProblemScreen />, routes, RESIDENT, RES_FEATURES);
    const mine = await screen.findByRole('list', { name: 'Reported by me' });
    expect(mine).toHaveTextContent('Car in my slot · MH 14 XY 9999');
    await userEvent.click(within(mine).getByRole('button', { name: /It’s sorted/ }));
    await waitFor(() =>
      expect(api.last('POST', '/me/parking/violations/301/resolve')?.body).toEqual({ version: 2 }),
    );
  });
});

describe('resident Against my flat (11.2)', () => {
  it('shows "Your vehicle … is parked in …" and sends Moving now with the version', async () => {
    const api = show(
      <AgainstMyFlatScreen />,
      {
        'GET /me/parking/violations': [
          ok({
            reportedByMe: [],
            againstMyUnits: [againstRaw(), againstRaw({ id: 402, status: 'ACKNOWLEDGED' })],
          }),
          ok({ reportedByMe: [], againstMyUnits: [againstRaw({ status: 'ACKNOWLEDGED' })] }),
        ],
        'POST /me/parking/violations/401/acknowledge': ok(againstRaw({ status: 'ACKNOWLEDGED' })),
      },
      RESIDENT,
      RES_FEATURES,
    );
    const list = await screen.findByRole('list', { name: 'Against my flat' });
    expect(list).toHaveTextContent('Your vehicle MH14XY9999 is parked in B1-045');
    expect(list).not.toHaveTextContent('Asha');
    expect(within(list).getAllByRole('button', { name: /Moving now/ })).toHaveLength(1);
    await userEvent.click(within(list).getByRole('button', { name: 'Moving now PVL/2026-27/000020' }));
    await waitFor(() =>
      expect(api.last('POST', '/me/parking/violations/401/acknowledge')?.body).toEqual({ version: 3 }),
    );
    expect(await screen.findByText('Thanks. We told them you are moving it.')).toBeInTheDocument();
  });

  it('shows the all-clear empty state', async () => {
    show(
      <AgainstMyFlatScreen />,
      { 'GET /me/parking/violations': ok({ reportedByMe: [], againstMyUnits: [] }) },
      RESIDENT,
      RES_FEATURES,
    );
    expect(await screen.findByText('Nothing against your flat')).toBeInTheDocument();
  });
});
