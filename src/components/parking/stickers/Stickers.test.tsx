import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '@/components/ui/Toast';
import { err, mockApi, navigationMock, ok, resetAll } from '@/test/helpers';
import {
  VEHICLES_ALL,
  VEHICLES_VIEW,
  VEHICLE_FEATURES,
  pageOf,
  stickerRaw,
  vehicleRaw,
} from '@/test/parkingVehiclesFixtures';
import { signInAs } from '@/test/residentsHelpers';
import { mapSticker } from '@/services/parking.vehicles';
import { tagBody, tagErrors } from './IssueStickerDialog';
import { stickerActions } from './StickerActions';
import { StickersTab, initialStickerFilters, stickerListQuery } from './StickersTab';

vi.mock('next/navigation', () => navigationMock());
beforeEach(() => resetAll());

type Routes = Parameters<typeof mockApi>[0];
const rfid = stickerRaw({
  id: 802,
  tagType: 'RFID_TAG',
  stickerNo: 'PKS/2026-27/000046',
  rfidUid: '04A1B2C3',
  validTo: null,
  version: 3,
});
function show(extra: Routes = {}, perms = VEHICLES_ALL, features = VEHICLE_FEATURES) {
  signInAs(perms, features);
  const api = mockApi({ 'GET /parking/stickers': ok([stickerRaw(), rfid], 'OK', pageOf(2)), ...extra });
  render(
    <ToastProvider>
      <StickersTab />
    </ToastProvider>,
  );
  return api;
}

describe('Stickers tab (11.1)', () => {
  it('lists issued stickers by default with the row actions; renew only with a valid-to date', async () => {
    const api = show();
    const table = await screen.findByRole('table', { name: 'Stickers' });
    expect(within(table).getByText('PKS/2026-27/000045')).toBeInTheDocument();
    expect(within(table).getByText('RFID tag')).toBeInTheDocument();
    expect(within(table).getByText('No end')).toBeInTheDocument();
    expect(new URL(String(api.fn.mock.calls[0][0])).searchParams.get('status')).toBe('ISSUED');
    expect(within(table).getByRole('button', { name: 'Renew PKS/2026-27/000045' })).toBeInTheDocument();
    expect(within(table).queryByRole('button', { name: 'Renew PKS/2026-27/000046' })).not.toBeInTheDocument();
  });

  it('hides renew without the renewal plan key, and every write for a viewer', async () => {
    show(
      {},
      VEHICLES_ALL,
      VEHICLE_FEATURES.filter(f => f !== 'parking.sticker_renewal_cycle'),
    );
    const table = await screen.findByRole('table', { name: 'Stickers' });
    expect(within(table).queryByRole('button', { name: /^Renew/ })).not.toBeInTheDocument();
    expect(within(table).getByRole('button', { name: 'Return PKS/2026-27/000045' })).toBeInTheDocument();
  });

  it('shows no actions to a viewer and the empty state', async () => {
    show({ 'GET /parking/stickers': ok([], 'OK', pageOf(0)) }, VEHICLES_VIEW);
    expect(await screen.findByText('No stickers issued')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Issue sticker' })).not.toBeInTheDocument();
  });

  it('issues an RFID tag to a searched active vehicle, upper-casing the UID', async () => {
    const api = show({
      'GET /vehicles': ok([vehicleRaw()], 'OK', pageOf(1)),
      'POST /parking/stickers': ok(rfid),
    });
    await screen.findByRole('table', { name: 'Stickers' });
    await userEvent.click(screen.getAllByRole('button', { name: 'Issue sticker' })[0]);
    const dlg = await screen.findByRole('dialog', { name: 'Issue sticker' });
    await userEvent.type(within(dlg).getByLabelText('Search vehicle'), 'MH12');
    await within(dlg).findByRole('option', { name: 'MH 12 AB 1234 · A-1203' });
    expect(new URL(String(api.fn.mock.calls.at(-1)?.[0])).searchParams.get('status')).toBe('ACTIVE');
    await userEvent.selectOptions(within(dlg).getByLabelText(/^Vehicle/), '3301');
    await userEvent.selectOptions(within(dlg).getByLabelText('Type'), 'RFID_TAG');
    await userEvent.click(within(dlg).getByRole('button', { name: 'Issue' }));
    expect(await within(dlg).findByText(/8 to 64 hexadecimal/)).toBeInTheDocument();
    await userEvent.type(within(dlg).getByLabelText(/RFID tag UID/), '04a1b2c3');
    await userEvent.type(within(dlg).getByLabelText(/Fee/), '50');
    await userEvent.click(within(dlg).getByRole('button', { name: 'Issue' }));
    await waitFor(() =>
      expect(api.last('POST', '/parking/stickers')?.body).toEqual({
        vehicleId: 3301,
        tagType: 'RFID_TAG',
        rfidUid: '04A1B2C3',
        feePaise: 5000,
      }),
    );
  });

  it('shows TAG_UID_IN_USE in the dialog', async () => {
    show({
      'GET /vehicles': ok([vehicleRaw()], 'OK', pageOf(1)),
      'POST /parking/stickers': err(409, 'TAG_UID_IN_USE'),
    });
    await screen.findByRole('table', { name: 'Stickers' });
    await userEvent.click(screen.getAllByRole('button', { name: 'Issue sticker' })[0]);
    const dlg = await screen.findByRole('dialog', { name: 'Issue sticker' });
    await userEvent.type(within(dlg).getByLabelText('Search vehicle'), 'MH12');
    await within(dlg).findByRole('option', { name: 'MH 12 AB 1234 · A-1203' });
    await userEvent.selectOptions(within(dlg).getByLabelText(/^Vehicle/), '3301');
    await userEvent.click(within(dlg).getByRole('button', { name: 'Issue' }));
    expect(await within(dlg).findByText('This tag is already in use.')).toBeInTheDocument();
  });

  it('revokes with a reason, returns, and replaces with the old tag type', async () => {
    const api = show({
      'POST /parking/stickers/801/revoke': ok(stickerRaw({ status: 'REVOKED', version: 2 })),
      'POST /parking/stickers/801/return': ok(stickerRaw({ status: 'RETURNED', version: 2 })),
      'POST /parking/stickers/802/replace': ok(stickerRaw({ id: 803, stickerNo: 'PKS/2026-27/000047' })),
    });
    const table = await screen.findByRole('table', { name: 'Stickers' });
    await userEvent.click(within(table).getByRole('button', { name: 'Revoke PKS/2026-27/000045' }));
    let dlg = await screen.findByRole('dialog', { name: /Revoke Sticker/ });
    await userEvent.type(within(dlg).getByLabelText(/Reason/), 'Vehicle sold');
    await userEvent.click(within(dlg).getByRole('button', { name: 'Revoke' }));
    await waitFor(() =>
      expect(api.last('POST', '/parking/stickers/801/revoke')?.body).toEqual({
        version: 1,
        reason: 'Vehicle sold',
      }),
    );

    await userEvent.click(await screen.findByRole('button', { name: 'Return PKS/2026-27/000045' }));
    dlg = await screen.findByRole('dialog', { name: /Return Sticker/ });
    await userEvent.click(within(dlg).getByRole('button', { name: 'Mark returned' }));
    await waitFor(() =>
      expect(api.last('POST', '/parking/stickers/801/return')?.body).toEqual({ version: 1 }),
    );

    await userEvent.click(await screen.findByRole('button', { name: 'Replace PKS/2026-27/000046' }));
    dlg = await screen.findByRole('dialog', { name: /Replace RFID tag/ });
    await userEvent.selectOptions(within(dlg).getByLabelText('Reason'), 'LOST');
    await userEvent.type(within(dlg).getByLabelText(/RFID tag UID/), 'ffee0011');
    await userEvent.click(within(dlg).getByRole('button', { name: 'Replace' }));
    await waitFor(() =>
      expect(api.last('POST', '/parking/stickers/802/replace')?.body).toEqual({
        version: 3,
        reason: 'LOST',
        rfidUid: 'FFEE0011',
      }),
    );
    expect(await screen.findByText(/replaced by PKS\/2026-27\/000047/)).toBeInTheDocument();
  });

  it('keeps a stale renew in the dialog', async () => {
    const api = show({ 'POST /parking/stickers/801/renew': err(409, 'STALE_VERSION') });
    const table = await screen.findByRole('table', { name: 'Stickers' });
    await userEvent.click(within(table).getByRole('button', { name: 'Renew PKS/2026-27/000045' }));
    const dlg = await screen.findByRole('dialog', { name: /Renew Sticker/ });
    await userEvent.click(within(dlg).getByRole('button', { name: 'Renew' }));
    expect(await within(dlg).findByText(/Someone else changed this/)).toBeInTheDocument();
    expect(api.last('POST', '/parking/stickers/801/renew')?.body).toEqual({ version: 1 });
  });
});

describe('sticker helpers', () => {
  it('checks and builds tag fields', () => {
    const f = {
      tagType: 'FASTAG_LINKED' as const,
      stickerNo: 'ab',
      rfidUid: '',
      fastagId: '12',
      fee: '2000',
    };
    expect(Object.keys(tagErrors(f, true)).sort()).toEqual(['fastagId', 'fee', 'stickerNo']);
    expect(tagBody({ ...f, stickerNo: 'pre-001', fastagId: 'abcdef0123456789', fee: '' }, true)).toEqual({
      stickerNo: 'PRE-001',
      fastagId: 'ABCDEF0123456789',
    });
    expect(stickerActions(mapSticker(stickerRaw({ status: 'LOST' })), true)).toEqual([]);
    expect(stickerListQuery({ ...initialStickerFilters, status: 'ALL' }).status).toHaveLength(6);
  });
});
