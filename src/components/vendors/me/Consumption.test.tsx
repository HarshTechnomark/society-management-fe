import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { err, mockApi, navigationMock, ok, resetAll } from '@/test/helpers';
import { signInAs } from '@/test/residentsHelpers';
import { consumptionRaw } from '@/test/vendorsFixtures';
import { ConsumptionScreen, NO_METER_TEXT } from './ConsumptionScreen';

vi.mock('next/navigation', () => navigationMock());
// Long user-event flows; the default 5 s is too short when the whole suite runs in parallel.
vi.setConfig({ testTimeout: 30000 });
beforeEach(() => resetAll());

const RESIDENT = ['resident.dues.view'];
const FEATURES = ['assets.resident_consumption_view'];
type Routes = Parameters<typeof mockApi>[0];
function show(routes: Routes) {
  signInAs(RESIDENT, FEATURES);
  const api = mockApi(routes);
  render(<ConsumptionScreen />);
  return api;
}
const query = (api: ReturnType<typeof mockApi>) =>
  new URL(
    String([...api.fn.mock.calls].reverse().find(c => String(c[0]).includes('/me/utility-readings'))![0]),
  ).searchParams;

describe('Resident water usage (S14, 8.9.6)', () => {
  it('shows six months of bars in kL with estimated months and the society median', async () => {
    const api = show({
      'GET /me/dues': ok({ units: [{ unitId: 302, unitLabel: 'A-302' }] }),
      'GET /me/utility-readings': ok(consumptionRaw()),
    });
    expect(await screen.findByText('18.4 kL', { selector: 'strong' })).toBeInTheDocument();
    expect(query(api).get('unitId')).toBe('302');
    expect(query(api).get('meterType')).toBe('WATER');
    expect(query(api).get('months')).toBe('6');
    expect(screen.getByText(/in October 2026/)).toBeInTheDocument();
    expect(screen.getByText(/Society median 15.2 kL, you used more than most flats/)).toBeInTheDocument();
    const months = screen.getByRole('list', { name: 'Monthly water use' });
    const items = within(months).getAllByRole('listitem');
    expect(items).toHaveLength(6);
    expect(items[0]).toHaveTextContent('MayNo reading');
    expect(items[4]).toHaveTextContent(/Sept?17.25 kLEstimated/);
    expect(items[5]).toHaveTextContent('Oct18.4 kL');
    expect(screen.getByTestId('bar-2026-10')).toHaveStyle({ height: '100%' });
    expect(screen.getByTestId('median-line')).toHaveStyle({ bottom: '83%' });
  });

  it('hides the median when the API sends none (fewer than 10 flats)', async () => {
    show({
      'GET /me/dues': ok({ units: [{ unitId: 302, unitLabel: 'A-302' }] }),
      'GET /me/utility-readings': ok(consumptionRaw({ societyMedianMilli: null })),
    });
    await screen.findByText('18.4 kL', { selector: 'strong' });
    expect(screen.queryByTestId('median-line')).not.toBeInTheDocument();
    expect(screen.queryByText(/Society median/)).not.toBeInTheDocument();
  });

  it('lets a resident with two flats pick one', async () => {
    const api = show({
      'GET /me/dues': ok({
        units: [
          { unitId: 302, unitLabel: 'A-302' },
          { unitId: 1203, unitLabel: 'B-1203' },
        ],
      }),
      'GET /me/utility-readings': ok(consumptionRaw()),
    });
    await screen.findByText('18.4 kL', { selector: 'strong' });
    await userEvent.setup().selectOptions(screen.getByLabelText('Flat'), '1203');
    await waitFor(() => expect(query(api).get('unitId')).toBe('1203'));
  });

  it('says so when the flat has no approved meter readings', async () => {
    show({
      'GET /me/dues': ok({ units: [{ unitId: 302, unitLabel: 'A-302' }] }),
      'GET /me/utility-readings': ok(consumptionRaw({ months: [] })),
    });
    expect(await screen.findByText(NO_METER_TEXT)).toBeInTheDocument();
  });

  it('shows no usage card for a flat without a billable water meter (S14)', async () => {
    show({
      'GET /me/dues': ok({ units: [{ unitId: 501, unitLabel: 'A-501' }] }),
      'GET /me/utility-readings': ok(
        consumptionRaw({ unit: { id: 501, label: 'A-501' }, hasBillableMeter: false, months: [] }),
      ),
    });
    expect(await screen.findByText('Water usage is not tracked')).toBeInTheDocument();
    expect(screen.getByText(/Flat A-501 has no billable water meter/)).toBeInTheDocument();
    expect(screen.queryByText(NO_METER_TEXT)).toBeNull();
    expect(screen.queryByRole('list', { name: 'Monthly water use' })).toBeNull();
  });

  it('shows a refused flat as no meter and other errors with a retry', async () => {
    show({
      'GET /me/dues': ok({ units: [{ unitId: 302, unitLabel: 'A-302' }] }),
      'GET /me/utility-readings': err(404, 'UNIT_NOT_FOUND'),
    });
    expect(await screen.findByText(NO_METER_TEXT)).toBeInTheDocument();
  });

  it('retries after a server error', async () => {
    show({
      'GET /me/dues': ok({ units: [{ unitId: 302, unitLabel: 'A-302' }] }),
      'GET /me/utility-readings': [err(500, 'INTERNAL_ERROR'), ok(consumptionRaw())],
    });
    await userEvent.setup().click(await screen.findByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('18.4 kL', { selector: 'strong' })).toBeInTheDocument();
  });
});
