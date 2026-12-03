import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '@/components/ui/Toast';
import { configureApiClient } from '@/lib/apiClient';
import { err, mockApi, navigationMock, ok, resetAll } from '@/test/helpers';
import {
  VEHICLES_ALL,
  VEHICLES_VIEW,
  VEHICLE_FEATURES,
  lookupRaw,
  pageOf,
  vehicleRaw,
} from '@/test/parkingVehiclesFixtures';
import { signInAs } from '@/test/residentsHelpers';
import { parkingError } from './format';
import { registerBody, registerErrors } from './RegisterVehicleDialog';
import { VehiclesTab, initialVehicleFilters, vehicleListQuery } from './VehiclesTab';
import { ApiError } from '@/lib/apiClient';

vi.mock('next/navigation', () => navigationMock());
beforeEach(() => resetAll());

type Routes = Parameters<typeof mockApi>[0];
const wrap = () => render(<ToastProvider>{<VehiclesTab />}</ToastProvider>);
const pending = vehicleRaw({
  id: 3302,
  regNo: 'KA01AB0001',
  regNoDisplay: 'KA 01 AB 0001',
  status: 'PENDING_VERIFICATION',
  insuranceValidTo: '2020-01-01',
  stickers: [],
  version: 1,
});
const listRoutes = (extra: Routes = {}): Routes => ({
  'GET /vehicles': ok([vehicleRaw(), pending], 'OK', pageOf(2)),
  ...extra,
});
function show(extra: Routes = {}, perms = VEHICLES_ALL, features = VEHICLE_FEATURES) {
  signInAs(perms, features);
  const api = mockApi(listRoutes(extra));
  wrap();
  return api;
}

describe('Vehicles tab (11.1)', () => {
  it('lists vehicles with the pending banner, expired insurance in red and the sticker', async () => {
    show();
    const table = await screen.findByRole('table', { name: 'Vehicles' });
    expect(within(table).getByText('MH 12 AB 1234')).toBeInTheDocument();
    expect(within(table).getByText('PKS/2026-27/000045')).toBeInTheDocument();
    const expired = within(table)
      .getByText(/expired/)
      .closest('td')!;
    expect(expired).toHaveAttribute('data-expired', 'true');
    expect(within(table).getByRole('button', { name: 'Open KA 01 AB 0001' })).toHaveTextContent('Verify');
    // the banner counts PENDING_VERIFICATION (pagination total of the count call)
    expect(await screen.findByText(/2 vehicles are waiting for verification/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Export CSV' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Register vehicle' })).toBeInTheDocument();
  });

  it('sends the filters and hides writes for a viewer', async () => {
    const api = show({}, VEHICLES_VIEW);
    await screen.findByRole('table', { name: 'Vehicles' });
    expect(screen.queryByRole('button', { name: 'Register vehicle' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Export CSV' })).not.toBeInTheDocument();
    await userEvent.selectOptions(screen.getByLabelText(/^Status/), 'BLOCKED');
    await userEvent.click(screen.getByLabelText(/Insurance expiring/));
    await userEvent.type(screen.getByLabelText(/^Search/), 'Creta');
    await waitFor(() => {
      const u = new URL(
        String(
          api.fn.mock.calls
            .filter(c => String(c[0]).includes('/vehicles?') && !String(c[0]).includes('limit=1&'))
            .at(-1)?.[0],
        ),
      );
      expect(u.searchParams.get('status')).toBe('BLOCKED');
      expect(u.searchParams.get('insuranceExpiring')).toBe('30');
      expect(u.searchParams.get('q')).toBe('Creta');
    });
  });

  it('shows the upgrade card on a 402 and the empty state', async () => {
    signInAs(VEHICLES_ALL, VEHICLE_FEATURES);
    mockApi({ 'GET /vehicles': err(402, 'FEATURE_NOT_IN_PLAN') });
    wrap();
    expect(await screen.findByText('Not available in your plan')).toBeInTheDocument();
  });

  it('shows "No vehicles registered" when the list is empty', async () => {
    show({ 'GET /vehicles': ok([], 'OK', pageOf(0)) });
    expect(await screen.findByText('No vehicles registered')).toBeInTheDocument();
  });

  it('exports the filtered list after the step-up prompt', async () => {
    const api = show();
    const stepUp = vi.fn(async () => true);
    configureApiClient({ stepUp });
    URL.createObjectURL = vi.fn(() => 'blob:x');
    URL.revokeObjectURL = vi.fn();
    const base = api.fn.getMockImplementation()!;
    let exports = 0;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => {
        if (!String(url).includes('/vehicles/export')) return base(url, init);
        exports += 1;
        if (exports === 1)
          return {
            ok: false,
            status: 401,
            headers: new Headers(),
            json: async () => ({ success: false, code: 'REAUTH_REQUIRED', message: 'Confirm' }),
          } as unknown as Response;
        return {
          ok: true,
          status: 200,
          headers: new Headers(),
          blob: async () => new Blob(['a,b']),
        } as unknown as Response;
      }),
    );
    await screen.findByRole('table', { name: 'Vehicles' });
    await userEvent.click(screen.getByRole('button', { name: 'Export CSV' }));
    await waitFor(() => expect(URL.createObjectURL).toHaveBeenCalled());
    expect(stepUp).toHaveBeenCalledTimes(1);
    expect(exports).toBe(2);
  });

  it('looks up a number in the box and opens the vehicle', async () => {
    show({
      'GET /vehicles/lookup': ok(lookupRaw()),
      'GET /vehicles/3301': ok(vehicleRaw()),
    });
    await userEvent.type(screen.getByLabelText('Look up a vehicle number'), 'mh 12 ab 1234');
    await userEvent.click(screen.getByRole('button', { name: 'Look up' }));
    const form = screen.getByRole('form', { name: 'Vehicle lookup' });
    const card = await within(form).findByRole('status');
    expect(card).toHaveTextContent('B1-045');
    expect(card).toHaveTextContent('Riya');
    await userEvent.click(within(card).getByRole('button', { name: 'Open vehicle' }));
    expect(await screen.findByRole('dialog', { name: 'Vehicle' })).toBeInTheDocument();
  });
});

describe('Vehicle drawer', () => {
  const openDrawer = async (raw: object, extra: Routes = {}, perms = VEHICLES_ALL) => {
    const api = show({ 'GET /vehicles/3302': ok(raw), ...extra }, perms);
    const table = await screen.findByRole('table', { name: 'Vehicles' });
    await userEvent.click(within(table).getByRole('button', { name: 'Open KA 01 AB 0001' }));
    const drawer = await screen.findByRole('dialog', { name: 'Vehicle' });
    await within(drawer).findByText('Documents');
    return { api, drawer };
  };

  it('approves a pending vehicle with its version', async () => {
    const { api, drawer } = await openDrawer(pending, {
      'POST /vehicles/3302/verify': ok({
        ...pending,
        status: 'ACTIVE',
        version: 2,
        warnings: ['INSURANCE_EXPIRED'],
      }),
    });
    expect(within(drawer).getByText('(expired)', { exact: false })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Approve' }));
    await waitFor(() =>
      expect(api.last('POST', '/vehicles/3302/verify')?.body).toEqual({ version: 1, decision: 'APPROVE' }),
    );
    expect(await screen.findByText('The insurance has expired.')).toBeInTheDocument();
  });

  it('rejects with a reason of at least 5 characters', async () => {
    const { api } = await openDrawer(pending, {
      'POST /vehicles/3302/verify': ok({ ...pending, status: 'REJECTED', version: 2 }),
    });
    await userEvent.click(screen.getByRole('button', { name: 'Reject' }));
    const dlg = await screen.findByRole('dialog', { name: /Reject KA 01 AB 0001/ });
    await userEvent.type(within(dlg).getByLabelText(/Reason/), 'abc');
    await userEvent.click(within(dlg).getByRole('button', { name: 'Reject' }));
    expect(api.last('POST', '/vehicles/3302/verify')).toBeUndefined();
    await userEvent.type(within(dlg).getByLabelText(/Reason/), ' RC is blurred');
    await userEvent.click(within(dlg).getByRole('button', { name: 'Reject' }));
    await waitFor(() =>
      expect(api.last('POST', '/vehicles/3302/verify')?.body).toEqual({
        version: 1,
        decision: 'REJECT',
        reason: 'abc RC is blurred',
      }),
    );
  });

  it('previews a document and says "File not available" when the link fails', async () => {
    const { drawer } = await openDrawer(pending, {
      'GET /vehicles/3302/documents/RC/download-url': ok({ url: '/f/9', expiresAt: '2026-11-16T10:05:00Z' }),
      'GET /vehicles/3302/documents/INSURANCE/download-url': err(404, 'DOCUMENT_NOT_FOUND'),
    });
    expect(within(drawer).getByText('Not uploaded')).toBeInTheDocument(); // PUC
    await userEvent.click(within(drawer).getByRole('button', { name: 'View RC' }));
    expect(await within(drawer).findByTitle('RC preview')).toHaveAttribute('src', '/f/9');
    await userEvent.click(within(drawer).getByRole('button', { name: 'View Insurance' }));
    expect(await within(drawer).findByText('File not available')).toBeInTheDocument();
  });

  it('blocks an active vehicle, shows the stale banner on 409 STALE_VERSION, and deactivates', async () => {
    const active = { ...pending, status: 'ACTIVE', version: 3 };
    const { api } = await openDrawer(active, {
      'POST /vehicles/3302/block': err(409, 'STALE_VERSION'),
      'POST /vehicles/3302/deactivate': ok({ ...active, status: 'INACTIVE', version: 4 }),
    });
    await userEvent.click(screen.getByRole('button', { name: 'Block' }));
    const dlg = await screen.findByRole('dialog', { name: /Block KA 01 AB 0001/ });
    await userEvent.type(within(dlg).getByLabelText(/Reason/), 'Parked in a fire lane');
    await userEvent.click(within(dlg).getByRole('button', { name: 'Block' }));
    expect(await screen.findByText(/Someone else changed this vehicle/)).toBeInTheDocument();
    expect(api.last('POST', '/vehicles/3302/block')?.body).toEqual({
      version: 3,
      reason: 'Parked in a fire lane',
    });
    await userEvent.click(screen.getByRole('button', { name: 'Deactivate' }));
    const de = await screen.findByRole('dialog', { name: 'Deactivate vehicle' });
    await userEvent.selectOptions(within(de).getByLabelText('Reason'), 'SOLD');
    await userEvent.click(within(de).getByRole('button', { name: 'Deactivate' }));
    await waitFor(() =>
      expect(api.last('POST', '/vehicles/3302/deactivate')?.body).toEqual({ version: 3, reason: 'SOLD' }),
    );
  });

  it('unblocks a blocked vehicle; a viewer sees no actions', async () => {
    const blocked = { ...pending, status: 'BLOCKED', version: 5 };
    const { api } = await openDrawer(blocked, {
      'POST /vehicles/3302/unblock': ok({ ...blocked, status: 'ACTIVE', version: 6 }),
    });
    await userEvent.click(screen.getByRole('button', { name: 'Unblock' }));
    await waitFor(() => expect(api.last('POST', '/vehicles/3302/unblock')?.body).toEqual({ version: 5 }));
  });

  it('shows no actions to a viewer', async () => {
    await openDrawer(pending, {}, VEHICLES_VIEW);
    expect(screen.queryByRole('button', { name: 'Approve' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Deactivate' })).not.toBeInTheDocument();
  });

  it('issues a sticker from the drawer of an active vehicle', async () => {
    const active = { ...pending, status: 'ACTIVE', version: 3 };
    const { api, drawer } = await openDrawer(active, {
      'POST /parking/stickers': ok({
        id: 900,
        vehicleId: 3302,
        regNo: 'KA01AB0001',
        unitLabel: 'A-1203',
        tagType: 'STICKER',
        stickerNo: 'PKS/2026-27/000046',
        status: 'ISSUED',
        issuedOn: '2026-11-16',
        validTo: null,
        feePaise: 0,
        feeInvoiceId: null,
        version: 1,
      }),
    });
    await userEvent.click(within(drawer).getByRole('button', { name: 'Issue sticker' }));
    const dlg = await screen.findByRole('dialog', { name: 'Issue sticker' });
    await userEvent.click(within(dlg).getByRole('button', { name: 'Issue' }));
    await waitFor(() =>
      expect(api.last('POST', '/parking/stickers')?.body).toEqual({ vehicleId: 3302, tagType: 'STICKER' }),
    );
  });
});

describe('Register vehicle', () => {
  it('checks the form and builds the body without empty fields', () => {
    const f = {
      unitId: null,
      regNo: 'MH',
      vehicleClass: 'FOUR_WHEELER' as const,
      fuelType: 'PETROL' as const,
      make: '',
      model: '',
      colour: '',
      insuranceValidTo: '',
      pucValidTo: '',
      rcFileId: null,
      insuranceFileId: null,
      pucFileId: null,
      overLimitReason: '',
    };
    expect(Object.keys(registerErrors(f, true)).sort()).toEqual(['overLimitReason', 'regNo', 'unitId']);
    expect(
      registerBody({ ...f, unitId: 101, regNo: ' MH 12 AB 1234 ', make: 'Honda', rcFileId: 55 }, false),
    ).toEqual({
      unitId: 101,
      regNo: 'MH 12 AB 1234',
      vehicleClass: 'FOUR_WHEELER',
      fuelType: 'PETROL',
      make: 'Honda',
      rcFileId: 55,
    });
  });

  it('registers, and asks for a reason after VEHICLE_LIMIT_EXCEEDED', async () => {
    const created = { ...vehicleRaw({ id: 3400, regNoDisplay: 'MH 12 CD 5678' }), warnings: ['OVER_LIMIT'] };
    const api = show({
      'GET /residents/units': ok([{ unitId: 101, unitLabel: 'A-1203' }], 'OK', pageOf(1)),
      'POST /vehicles': [
        err(422, 'VEHICLE_LIMIT_EXCEEDED', [
          { field: 'vehicleClass', message: 'limit', limit: 2, current: 2 },
        ]),
        ok(created),
      ],
      'GET /vehicles/3400': ok(created),
    });
    await screen.findByRole('table', { name: 'Vehicles' });
    await userEvent.click(screen.getByRole('button', { name: 'Register vehicle' }));
    const dlg = await screen.findByRole('dialog', { name: 'Register vehicle' });
    await userEvent.type(within(dlg).getByLabelText('Search flat'), 'A-12');
    await within(dlg).findByRole('option', { name: 'A-1203' });
    await userEvent.selectOptions(within(dlg).getByLabelText(/^Flat/), '101');
    await userEvent.type(within(dlg).getByLabelText(/Vehicle number/), 'MH 12 CD 5678');
    await userEvent.click(within(dlg).getByRole('button', { name: 'Register' }));
    expect(
      await within(dlg).findByText('This flat already has 2 of 2 vehicles of this class.'),
    ).toBeInTheDocument();
    await userEvent.type(within(dlg).getByLabelText(/Reason to go over the limit/), 'Visiting parents car');
    await userEvent.click(within(dlg).getByRole('button', { name: 'Register over the limit' }));
    await waitFor(() =>
      expect(api.last('POST', '/vehicles')?.body).toEqual({
        unitId: 101,
        regNo: 'MH 12 CD 5678',
        vehicleClass: 'FOUR_WHEELER',
        fuelType: 'PETROL',
        overLimitReason: 'Visiting parents car',
      }),
    );
    expect(await screen.findByRole('dialog', { name: 'Vehicle' })).toBeInTheDocument();
  });
});

describe('format', () => {
  it('words the contract error details', () => {
    expect(
      parkingError(
        new ApiError(409, 'VEHICLE_ALREADY_REGISTERED', 'x', [
          { field: 'regNo', message: 'x', unitLabel: 'B-201' },
        ]),
      ),
    ).toBe('This vehicle is already registered to B-201.');
    expect(parkingError(new ApiError(404, 'DOCUMENT_NOT_FOUND', 'x'))).toBe('File not available.');
    expect(vehicleListQuery({ ...initialVehicleFilters, status: 'ACTIVE', q: ' MH ' })).toEqual({
      status: ['ACTIVE'],
      q: 'MH',
      page: 1,
      limit: 20,
    });
  });
});
