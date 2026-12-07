import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '@/components/ui/Toast';
import { configureFileUploader } from '@/lib/fileUpload';
import { todayIST } from '@/lib/indiaDate';
import { err, mockApi, navigationMock, ok, resetAll, search } from '@/test/helpers';
import { signInAs } from '@/test/residentsHelpers';
import {
  VENDORS_ADMIN,
  VENDORS_METERED_STANDARD,
  VENDORS_PREMIUM,
  meterRaw,
  pageOf,
  readingRaw,
  routeRowRaw,
  vendorsMetaRaw,
} from '@/test/vendorsFixtures';
import {
  emptyEntry,
  livePreview,
  meterCreateBody,
  meterFormProblems,
  emptyMeterForm,
  monthsEnding,
  multiplierProblem,
  normaliseMultiplier,
  readingIndexOf,
  readingInputOf,
  replaceProblems,
} from './meterRules';
import { METERS_EMPTY } from './MetersPanel';
import { MetersTab } from './MetersTab';
import { approveSummary } from './ReadingsPanel';

vi.mock('next/navigation', () => navigationMock());
// Long user-event flows; the default 5 s is too short when the whole suite runs in parallel.
vi.setConfig({ testTimeout: 30000 });
beforeEach(() => {
  resetAll();
  configureFileUploader(null);
});

type Routes = Parameters<typeof mockApi>[0];
const meterDetailRaw = (over: object = {}) => ({
  ...meterRaw(),
  locationNodeId: null,
  multiplier: '1.0000',
  serialNo: 'SN-1',
  installedOn: '2024-04-01',
  initialReadingMilli: 1000000,
  statusChangedAt: null,
  replacedBy: null,
  notes: null,
  recentReadings: [readingRaw({ status: 'APPROVED' })],
  version: 3,
  ...over,
});
function show(routes: Routes, perms = VENDORS_ADMIN, features = VENDORS_PREMIUM) {
  signInAs(perms, features);
  const api = mockApi(routes);
  render(
    <ToastProvider>
      <MetersTab />
    </ToastProvider>,
  );
  return api;
}
const lastQuery = (api: ReturnType<typeof mockApi>, path: string) =>
  new URL(
    String([...api.fn.mock.calls].reverse().find(c => new URL(String(c[0])).pathname.endsWith(path))![0]),
  ).searchParams;
const today = todayIST();

describe('Meter rules (BR-21-62 … 65)', () => {
  const row = { lastReadingMilli: 1234560, lastReadingDate: '2026-09-30', isFlat: true };
  it('works out live consumption: 1,234.560 → 1,252.960 kL is 18,400 litres (US-21-12)', () => {
    expect(livePreview({ ...emptyEntry(), value: '1252.96' }, row, '2026-10-31')).toEqual({
      consumptionMilli: 18400,
      problem: null,
      hint: null,
    });
    expect(livePreview(emptyEntry(), row, '2026-10-31').consumptionMilli).toBeNull();
  });
  it('refuses a decrease, a date not after the last reading and bad numbers; hints zero use on flats', () => {
    expect(livePreview({ ...emptyEntry(), value: '1000' }, row, '2026-10-31').problem).toMatch(
      /Below the last/,
    );
    expect(livePreview({ ...emptyEntry(), value: '1300' }, row, '2026-09-30').problem).toMatch(
      /after the last/,
    );
    expect(livePreview({ ...emptyEntry(), value: '1.2345' }, row, '2026-10-31').problem).toMatch(
      /3 decimals/,
    );
    expect(livePreview({ ...emptyEntry(), value: '1234.56' }, row, '2026-10-31').hint).toBe('ZERO');
    expect(
      livePreview({ ...emptyEntry(), value: '1234.56' }, { ...row, isFlat: false }, '2026-10-31').hint,
    ).toBeNull();
  });
  it('hints high use above the society factor times the usual use (BR-21-64)', () => {
    const usual = { ...row, averageConsumptionMilli: 12900, highFactor: 3 };
    expect(livePreview({ ...emptyEntry(), value: '1296.26' }, usual, '2026-10-31').hint).toBe('HIGH');
    expect(livePreview({ ...emptyEntry(), value: '1270' }, usual, '2026-10-31').hint).toBeNull();
    expect(livePreview({ ...emptyEntry(), value: '1296.26' }, row, '2026-10-31').hint).toBeNull();
  });
  it('takes the consumption and a 10-300 character reason for a meter reset', () => {
    const reset = { ...emptyEntry(), value: '12', readingType: 'RESET' as const, resetConsumption: '20' };
    expect(livePreview(reset, row, '2026-10-31').problem).toMatch(/reset reason/);
    const good = { ...reset, resetReason: 'Meter rolled over at 9999' };
    expect(livePreview(good, row, '2026-10-31')).toMatchObject({ consumptionMilli: 20000, problem: null });
    expect(readingInputOf(3302, good, '2026-10-31')).toEqual({
      meterId: 3302,
      readingDate: '2026-10-31',
      readingMilli: 12000,
      readingType: 'RESET',
      consumptionMilli: 20000,
      resetReason: 'Meter rolled over at 9999',
    });
  });
  it('checks the meter form and builds the create body', () => {
    const f = { ...emptyMeterForm(), meterCode: 'wm-a-302', unit: { id: 302, label: 'A-302' } };
    expect(meterFormProblems(f, today)).toEqual({});
    expect(meterFormProblems({ ...f, meterCode: '-X' }, today).meterCode).toBeTruthy();
    expect(meterFormProblems({ ...f, unit: null }, today).unit).toBe('Choose the flat.');
    expect(meterFormProblems({ ...f, multiplier: '0' }, today).multiplier).toMatch(/0.0001/);
    expect(meterFormProblems({ ...f, installedOn: '2999-01-01' }, today).installedOn).toBeTruthy();
    expect(meterCreateBody({ ...f, initialReading: '1234.56' })).toEqual({
      meterCode: 'WM-A-302',
      meterType: 'WATER',
      scope: 'UNIT',
      unitId: 302,
      multiplier: '1.0000',
      isBillable: true,
      initialReadingMilli: 1234560,
    });
    // Billable only for flat meters of water, electricity or gas.
    expect(meterCreateBody({ ...f, meterType: 'DG_RUN_HOURS' }).isBillable).toBe(false);
    expect(meterCreateBody({ ...f, scope: 'COMMON' }).isBillable).toBe(false);
    expect(normaliseMultiplier('2.5')).toBe('2.5000');
    expect(multiplierProblem('10001')).toMatch(/10000/);
  });
  it('checks a replacement against the last reading', () => {
    const m = { lastReadingDate: '2026-10-31', lastReadingMilli: 1252960 };
    const f = {
      replacedOn: '2026-10-31',
      finalReading: '1200',
      newMeterCode: 'WM-A-302B',
      newSerialNo: '',
      newInitialReading: '0',
    };
    const p = replaceProblems(f, m, '2026-11-05');
    expect(p.replacedOn).toMatch(/after the latest/);
    expect(p.finalReading).toMatch(/below/);
    expect(replaceProblems({ ...f, replacedOn: '2026-11-02', finalReading: '' }, m, '2026-11-05')).toEqual(
      {},
    );
  });
  it('reads the item index of a field error and the months of the chart', () => {
    expect(readingIndexOf('readings[3].readingMilli')).toBe(3);
    expect(readingIndexOf('readings.0.photoFileId')).toBe(0);
    expect(readingIndexOf('readingDate')).toBeNull();
    expect(monthsEnding('2026-02', 3)).toEqual(['2025-12', '2026-01', '2026-02']);
  });
  it('summarises a bulk approval', () => {
    expect(approveSummary({ approved: 118, skippedFlagged: 3, skippedPreviousPending: 1, failed: [] })).toBe(
      '118 approved. 3 flagged skipped (tick "Include flagged" to approve them). 1 waiting for an earlier reading of the same meter.',
    );
  });
});

describe('Meters table and drawer (S13, 8.8)', () => {
  it('lists meters with type, place, last reading and status, and filters', async () => {
    const api = show({
      'GET /utility-meters': ok(
        [
          meterRaw(),
          meterRaw({ id: 3001, meterCode: 'WM-MAIN', scope: 'SOCIETY_MAIN', unit: null, isBillable: 0 }),
        ],
        'OK',
        pageOf(2),
      ),
    });
    const row = await screen.findByTestId('meter-3302');
    expect(within(row).getByText('WM-A-302')).toBeInTheDocument();
    expect(within(row).getByText('Billable')).toBeInTheDocument();
    expect(within(row).getByText('Flat A-302')).toBeInTheDocument();
    expect(within(row).getByText('1,252.96 kL')).toBeInTheDocument();
    expect(within(row).getByText('Active')).toBeInTheDocument();
    expect(within(screen.getByTestId('meter-3001')).getByText('Society main')).toBeInTheDocument();
    expect(lastQuery(api, '/utility-meters').get('status')).toBe('ACTIVE,FAULTY');

    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'All' }));
    await user.selectOptions(screen.getByLabelText('Type'), 'ELECTRICITY');
    await waitFor(() => expect(lastQuery(api, '/utility-meters').get('meterType')).toBe('ELECTRICITY'));
    expect(lastQuery(api, '/utility-meters').get('status')).toBeNull();
  });

  it('shows the spec empty text with Add meter', async () => {
    show({ 'GET /utility-meters': ok([], 'OK', pageOf(0)) });
    expect(await screen.findByText(METERS_EMPTY)).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Add meter' }).length).toBeGreaterThan(0);
  });

  it('adds a society main meter with the code upper-cased', async () => {
    const api = show({
      'GET /utility-meters': ok([], 'OK', pageOf(0)),
      'POST /utility-meters': ok(
        meterDetailRaw({ id: 3001, meterCode: 'WM-MAIN', scope: 'SOCIETY_MAIN', unit: null }),
      ),
      'GET /utility-meters/3001': ok(
        meterDetailRaw({ id: 3001, meterCode: 'WM-MAIN', scope: 'SOCIETY_MAIN', unit: null }),
      ),
    });
    const user = userEvent.setup();
    await user.click((await screen.findAllByRole('button', { name: 'Add meter' }))[0]);
    const drawer = await screen.findByRole('dialog', { name: 'Add meter' });
    await user.type(within(drawer).getByLabelText(/Meter code/), 'wm-main');
    await user.selectOptions(within(drawer).getByLabelText(/Where/), 'SOCIETY_MAIN');
    expect(within(drawer).queryByText(/Used for flat billing/)).not.toBeInTheDocument();
    await user.click(within(drawer).getByRole('button', { name: 'Add meter' }));
    await waitFor(() => expect(api.last('POST', '/utility-meters')).toBeTruthy());
    expect(api.last('POST', '/utility-meters')!.body).toEqual({
      meterCode: 'WM-MAIN',
      meterType: 'WATER',
      scope: 'SOCIETY_MAIN',
      multiplier: '1.0000',
      isBillable: false,
      initialReadingMilli: 0,
    });
    expect(await screen.findByText('Meter WM-MAIN added.')).toBeInTheDocument();
    expect(await screen.findByRole('dialog', { name: 'Meter WM-MAIN' })).toBeInTheDocument();
  });

  it('shows a duplicate code in words', async () => {
    show({
      'GET /utility-meters': ok([], 'OK', pageOf(0)),
      'POST /utility-meters': err(409, 'METER_CODE_EXISTS'),
    });
    const user = userEvent.setup();
    await user.click((await screen.findAllByRole('button', { name: 'Add meter' }))[0]);
    const drawer = await screen.findByRole('dialog', { name: 'Add meter' });
    await user.type(within(drawer).getByLabelText(/Meter code/), 'WM-MAIN');
    await user.selectOptions(within(drawer).getByLabelText(/Where/), 'COMMON');
    await user.click(within(drawer).getByRole('button', { name: 'Add meter' }));
    expect(await within(drawer).findByText('Another meter already uses this code.')).toBeInTheDocument();
  });

  it('opens ?open=<id>, shows recent readings, marks faulty and replaces', async () => {
    search.current = new URLSearchParams('tab=meters&open=3302');
    const api = show({
      'GET /utility-meters': ok([meterRaw()], 'OK', pageOf(1)),
      'GET /utility-meters/3302': ok(meterDetailRaw()),
      'PATCH /utility-meters/3302': ok(meterDetailRaw({ status: 'FAULTY', version: 4 })),
      'POST /utility-meters/3302/replace': ok({ oldMeterId: 3302, newMeterId: 3399 }),
      'GET /utility-meters/3399': ok(
        meterDetailRaw({ id: 3399, meterCode: 'WM-A-302B', recentReadings: [] }),
      ),
    });
    const drawer = await screen.findByRole('dialog', { name: 'Meter WM-A-302' });
    const recent = within(drawer).getByRole('list', { name: 'Recent readings' });
    expect(within(recent).getByText('Approved')).toBeInTheDocument();
    expect(within(drawer).getByLabelText(/Initial reading/)).toBeDisabled();

    const user = userEvent.setup();
    await user.click(within(drawer).getByRole('button', { name: 'Mark faulty' }));
    await waitFor(() => expect(api.last('PATCH', '/utility-meters/3302')).toBeTruthy());
    expect(api.last('PATCH', '/utility-meters/3302')!.body).toEqual({ status: 'FAULTY', version: 3 });

    await user.click(within(drawer).getByRole('button', { name: 'Replace meter' }));
    const dialog = await screen.findByRole('dialog', { name: 'Replace meter WM-A-302?' });
    await user.type(within(dialog).getByLabelText(/New meter code/), 'wm-a-302b');
    await user.click(within(dialog).getByRole('button', { name: 'Replace meter' }));
    await waitFor(() => expect(api.last('POST', '/utility-meters/3302/replace')).toBeTruthy());
    expect(api.last('POST', '/utility-meters/3302/replace')!.body).toEqual({
      replacedOn: today,
      newMeterCode: 'WM-A-302B',
      newInitialReadingMilli: 0,
      version: 3,
    });
    expect(await screen.findByRole('dialog', { name: 'Meter WM-A-302B' })).toBeInTheDocument();
  });

  it('hides writes from a viewer and shows meters on a Standard plan with metered billing (BR-21-60)', async () => {
    show(
      { 'GET /utility-meters': ok([meterRaw()], 'OK', pageOf(1)) },
      ['vendors.assets.view'],
      VENDORS_METERED_STANDARD,
    );
    expect(await screen.findByTestId('meter-3302')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Add meter' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Import CSV' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Enter readings' })).not.toBeInTheDocument();
  });
});

describe('Enter readings route grid (S13, 8.9.1 route, 8.9.2)', () => {
  const routes = (extra: Routes = {}): Routes => ({
    'GET /utility-meters': ok([], 'OK', pageOf(0)),
    'GET /buildings': ok([{ id: 7, name: 'Tower A' }], 'OK', pageOf(1)),
    'GET /utility-readings': ok(
      [
        routeRowRaw(),
        routeRowRaw({
          meter: { id: 3303, meterCode: 'WM-A-303', unitLabel: 'A-303', uom: 'KL', meterType: 'WATER' },
        }),
      ],
      'OK',
      pageOf(2),
    ),
    ...extra,
  });
  const open = async () => {
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Enter readings' }));
    await screen.findByTestId('route-3302');
    return user;
  };

  it('asks for the route rows by tower and type and shows live consumption', async () => {
    const api = show(routes());
    const user = await open();
    const q = lastQuery(api, '/utility-readings');
    expect(q.get('route')).toBe('true');
    expect(q.get('meterType')).toBe('WATER');
    const row = screen.getByTestId('route-3302');
    expect(within(row).getByText('1,234.56 kL')).toBeInTheDocument();
    await user.type(screen.getByLabelText('New reading for WM-A-302'), '1252.96');
    expect(screen.getByTestId('consumption-3302')).toHaveTextContent('18.4 kL');
    await user.selectOptions(screen.getByLabelText('Tower'), '7');
    await waitFor(() => expect(lastQuery(api, '/utility-readings').get('buildingId')).toBe('7'));
  });

  it('marks a decrease and saves only the filled rows in one call', async () => {
    const api = show(
      routes({
        'POST /utility-readings': ok({
          readings: [
            {
              id: 77012,
              meterId: 3302,
              readingDate: today,
              readingMilli: 1252960,
              previousReadingMilli: 1234560,
              consumptionMilli: 18400,
              flag: 'HIGH',
              status: 'RECORDED',
              version: 1,
            },
          ],
        }),
      }),
    );
    const user = await open();
    await user.type(screen.getByLabelText('New reading for WM-A-302'), '1000');
    expect(within(screen.getByTestId('route-3302')).getByRole('alert')).toHaveTextContent(
      /Below the last reading/,
    );
    await user.clear(screen.getByLabelText('New reading for WM-A-302'));
    await user.type(screen.getByLabelText('New reading for WM-A-302'), '1252.96');
    await user.click(screen.getByRole('button', { name: 'Save readings' }));
    await waitFor(() => expect(api.last('POST', '/utility-readings')).toBeTruthy());
    expect(api.last('POST', '/utility-readings')!.body).toEqual({
      readings: [{ meterId: 3302, readingDate: today, readingMilli: 1252960 }],
    });
    expect(await screen.findByText('1 reading saved, 1 flagged for a check.')).toBeInTheDocument();
    const row = screen.getByTestId('route-3302');
    expect(within(row).getByText('Saved')).toBeInTheDocument();
    expect(within(row).getByText('High')).toBeInTheDocument();
  });

  it('puts an item error on its row (readings[i].field)', async () => {
    show(
      routes({
        'POST /utility-readings': err(422, 'READING_PHOTO_REQUIRED', [
          { field: 'readings[0].photoFileId', message: 'Add a photo of the meter.' },
        ]),
      }),
    );
    const user = await open();
    await user.type(screen.getByLabelText('New reading for WM-A-303'), '1240');
    await user.click(screen.getByRole('button', { name: 'Save readings' }));
    expect(await within(screen.getByTestId('route-3303')).findByRole('alert')).toHaveTextContent(
      'Add a photo of the meter.',
    );
  });

  it('needs a photo on billable meters when the society setting says so (GET /vendors/meta)', async () => {
    const api = show(
      routes({
        'GET /utility-readings': ok([
          routeRowRaw({
            meter: {
              id: 3302,
              meterCode: 'WM-A-302',
              unitLabel: 'A-302',
              uom: 'KL',
              meterType: 'WATER',
              isBillable: true,
            },
          }),
        ]),
        'GET /vendors/meta': ok(vendorsMetaRaw({}, { readingPhotoRequired: true })),
      }),
    );
    const user = await open();
    expect(await within(screen.getByTestId('route-3302')).findByText('Photo (required)')).toBeInTheDocument();
    await user.type(screen.getByLabelText('New reading for WM-A-302'), '1252.96');
    expect(within(screen.getByTestId('route-3302')).getByRole('alert')).toHaveTextContent(
      'Add a photo of the meter.',
    );
    await user.click(screen.getByRole('button', { name: 'Save readings' }));
    expect(screen.getByText('Fix the rows marked in red first.')).toBeInTheDocument();
    expect(api.last('POST', '/utility-readings')).toBeUndefined();
  });

  it('attaches a meter photo (WORK_PHOTO) to the reading', async () => {
    const upload = vi.fn(async () => ({ fileId: 88 }));
    configureFileUploader({ upload });
    const api = show(routes({ 'POST /utility-readings': ok({ readings: [] }) }));
    const user = await open();
    await user.upload(
      screen.getByLabelText('Photo for WM-A-302'),
      new File(['x'], 'meter.jpg', { type: 'image/jpeg' }),
    );
    expect(await screen.findByText('meter.jpg')).toBeInTheDocument();
    expect(upload).toHaveBeenCalledWith(expect.any(File), 'WORK_PHOTO');
    await user.type(screen.getByLabelText('New reading for WM-A-302'), '1252.96');
    await user.click(screen.getByRole('button', { name: 'Save readings' }));
    await waitFor(() => expect(api.last('POST', '/utility-readings')).toBeTruthy());
    expect(api.last('POST', '/utility-readings')!.body).toEqual({
      readings: [{ meterId: 3302, readingDate: today, readingMilli: 1252960, photoFileId: 88 }],
    });
  });
});

describe('Readings list, approval and corrections (S13, 8.9.3, 8.9.4)', () => {
  const routes = (extra: Routes = {}): Routes => ({
    'GET /utility-meters': ok([], 'OK', pageOf(0)),
    'GET /utility-readings': ok(
      [
        readingRaw(),
        readingRaw({
          id: 77013,
          meter: { id: 3303, meterCode: 'WM-A-303', unitLabel: 'A-303', uom: 'KL' },
          flag: 'HIGH',
          consumptionMilli: 90000,
        }),
      ],
      'OK',
      pageOf(2),
    ),
    ...extra,
  });
  const open = async () => {
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Readings' }));
    await screen.findByTestId('reading-77012');
    return user;
  };

  it('lists recorded readings with consumption and flag', async () => {
    const api = show(routes());
    await open();
    expect(lastQuery(api, '/utility-readings').get('status')).toBe('RECORDED');
    const row = screen.getByTestId('reading-77012');
    expect(within(row).getByText('18.4 kL')).toBeInTheDocument();
    expect(within(row).getByText('Recorded')).toBeInTheDocument();
    expect(within(row).getByText('Imran Shaikh')).toBeInTheDocument();
    expect(within(screen.getByTestId('reading-77013')).getByText('High')).toBeInTheDocument();
  });

  it('lists flagged readings with flag=HIGH,ZERO in the Flagged segment', async () => {
    const api = show(routes());
    const user = await open();
    await user.click(screen.getByRole('button', { name: 'Flagged' }));
    await waitFor(() => expect(lastQuery(api, '/utility-readings').get('flag')).toBe('HIGH,ZERO'));
    expect(lastQuery(api, '/utility-readings').get('status')).toBeNull();
    expect(screen.queryByRole('option', { name: 'Not flagged' })).toBeNull();
    await user.selectOptions(screen.getByLabelText('Flag'), 'ZERO');
    await waitFor(() => expect(lastQuery(api, '/utility-readings').get('flag')).toBe('ZERO'));
  });

  it('approves the selected readings with include flagged and shows the summary', async () => {
    const api = show(
      routes({
        'POST /utility-readings/approve': ok({
          approved: 1,
          skippedFlagged: 1,
          skippedPreviousPending: 0,
          failed: [],
        }),
      }),
    );
    const user = await open();
    await user.click(screen.getByLabelText('Select all on this page'));
    await user.click(screen.getByRole('button', { name: 'Approve selected (2)' }));
    await waitFor(() => expect(api.last('POST', '/utility-readings/approve')).toBeTruthy());
    expect(api.last('POST', '/utility-readings/approve')!.body).toEqual({
      readingIds: [77012, 77013],
      includeFlagged: false,
    });
    expect(await screen.findByText(/1 approved\. 1 flagged skipped/)).toBeInTheDocument();
  });

  it('rejects with a 10-300 character reason and the version', async () => {
    const api = show(
      routes({ 'POST /utility-readings/77012/reject': ok({ id: 77012, status: 'REJECTED', version: 2 }) }),
    );
    const user = await open();
    await user.click(screen.getByRole('button', { name: `Reject reading WM-A-302 2026-10-31` }));
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByLabelText(/Reason/), 'Photo shows 1,225.960');
    await user.click(within(dialog).getByRole('button', { name: 'Reject' }));
    await waitFor(() => expect(api.last('POST', '/utility-readings/77012/reject')).toBeTruthy());
    expect(api.last('POST', '/utility-readings/77012/reject')!.body).toEqual({
      reason: 'Photo shows 1,225.960',
      version: 1,
    });
  });

  it('voids an approved unbilled reading and explains a billed one', async () => {
    const api = show({
      'GET /utility-meters': ok([], 'OK', pageOf(0)),
      'GET /utility-readings': ok(
        [
          readingRaw({ status: 'APPROVED', version: 2 }),
          readingRaw({ id: 77001, status: 'APPROVED', billedAt: '2026-11-01T00:00:00Z' }),
        ],
        'OK',
        pageOf(2),
      ),
      'POST /utility-readings/77012/void': err(409, 'READING_BILLED'),
    });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Readings' }));
    await user.click(screen.getByRole('button', { name: 'Approved' }));
    await screen.findByTestId('reading-77012');
    expect(
      within(screen.getByTestId('reading-77001')).queryByRole('button', { name: /Void/ }),
    ).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Void reading WM-A-302 2026-10-31' }));
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByLabelText(/Reason/), 'Wrong meter photographed');
    await user.click(within(dialog).getByRole('button', { name: 'Void' }));
    await waitFor(() => expect(api.last('POST', '/utility-readings/77012/void')).toBeTruthy());
    expect(api.last('POST', '/utility-readings/77012/void')!.body).toEqual({
      reason: 'Wrong meter photographed',
      version: 2,
    });
    expect(await screen.findByText('This reading is already billed.')).toBeInTheDocument();
  });

  it('edits the latest recorded reading with only the changed value', async () => {
    const api = show(
      routes({ 'PATCH /utility-readings/77012': ok(readingRaw({ readingMilli: 1250000, version: 2 })) }),
    );
    const user = await open();
    await user.click(screen.getByRole('button', { name: 'Edit reading WM-A-302 2026-10-31' }));
    const dialog = await screen.findByRole('dialog');
    await user.clear(within(dialog).getByLabelText(/Reading \(kL\)/));
    await user.type(within(dialog).getByLabelText(/Reading \(kL\)/), '1250');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(api.last('PATCH', '/utility-readings/77012')).toBeTruthy());
    expect(api.last('PATCH', '/utility-readings/77012')!.body).toEqual({ readingMilli: 1250000, version: 1 });
  });
});

describe('Import readings (8.9.5, BR-21-70)', () => {
  it('uploads, dry-runs with the row errors, then imports a clean file', async () => {
    const upload = vi.fn(async () => ({ fileId: 91 }));
    configureFileUploader({ upload });
    const api = show({
      'GET /utility-meters': ok([], 'OK', pageOf(0)),
      'GET /utility-readings': ok([], 'OK', pageOf(0)),
      'POST /utility-readings/import': [
        ok({
          rows: 240,
          valid: 239,
          errors: [{ row: 17, code: 'READING_DECREASED', message: 'decreased' }],
          saved: 0,
        }),
        ok({ rows: 240, valid: 240, errors: [], saved: 0 }),
        ok({ rows: 240, valid: 240, errors: [], saved: 240 }),
      ],
    });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Import CSV' }));
    const dialog = await screen.findByRole('dialog', { name: 'Import readings' });
    const input = within(dialog).getByLabelText('CSV file');
    await user.upload(
      input,
      new File(['meterCode,readingDate,readingValue,note'], 'oct.csv', { type: 'text/csv' }),
    );
    await user.click(within(dialog).getByRole('button', { name: 'Check file' }));
    expect(await within(dialog).findByText('240 rows, 239 ready, 1 with errors.')).toBeInTheDocument();
    expect(within(dialog).getByText(/below the previous one/)).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Import 239 readings' })).toBeDisabled();
    expect(api.last('POST', '/utility-readings/import')!.body).toEqual({ fileId: 91, dryRun: true });

    await user.upload(input, new File(['fixed'], 'oct2.csv', { type: 'text/csv' }));
    await user.click(within(dialog).getByRole('button', { name: 'Check file' }));
    await user.click(await within(dialog).findByRole('button', { name: 'Import 240 readings' }));
    await waitFor(() =>
      expect(api.last('POST', '/utility-readings/import')!.body).toEqual({ fileId: 91, dryRun: false }),
    );
    expect(await screen.findByText('240 readings imported.')).toBeInTheDocument();
  });

  it('shows the rows of a 422 IMPORT_INVALID save (errors[].row from 1)', async () => {
    configureFileUploader({ upload: vi.fn(async () => ({ fileId: 92 })) });
    show({
      'GET /utility-meters': ok([], 'OK', pageOf(0)),
      'GET /utility-readings': ok([], 'OK', pageOf(0)),
      'POST /utility-readings/import': [
        ok({ rows: 3, valid: 3, errors: [], saved: 0 }),
        err(422, 'IMPORT_INVALID', [
          { field: 'rows[2]', message: 'Meter WA-999 not found', code: 'METER_NOT_FOUND', row: 2 },
        ]),
      ],
    });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Import CSV' }));
    const dialog = await screen.findByRole('dialog', { name: 'Import readings' });
    await user.upload(
      within(dialog).getByLabelText('CSV file'),
      new File(['meterCode,readingDate,readingValue,note'], 'nov.csv', { type: 'text/csv' }),
    );
    await user.click(within(dialog).getByRole('button', { name: 'Check file' }));
    await user.click(await within(dialog).findByRole('button', { name: 'Import 3 readings' }));
    expect(await within(dialog).findByText('Some rows have errors. Nothing was saved.')).toBeInTheDocument();
    const table = within(dialog).getByRole('table', { name: 'Row errors' });
    expect(within(table).getByText('2')).toBeInTheDocument();
    expect(within(table).getByText('Meter WA-999 not found')).toBeInTheDocument();
    expect(within(dialog).getByText('3 rows, 2 ready, 1 with errors.')).toBeInTheDocument();
  });
});
