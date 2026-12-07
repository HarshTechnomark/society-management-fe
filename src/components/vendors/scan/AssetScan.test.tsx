import { render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { err, mockApi, navigationMock, ok, resetAll } from '@/test/helpers';
import { signInAs } from '@/test/residentsHelpers';
import {
  QR_TOKEN_SAMPLE,
  VENDORS_ADMIN,
  VENDORS_PREMIUM,
  assetRaw,
  workOrderRaw,
} from '@/test/vendorsFixtures';
import { AssetScanScreen } from './AssetScanScreen';

vi.mock('next/navigation', () => navigationMock());
// Long user-event flows; the default 5 s is too short when the whole suite runs in parallel.
vi.setConfig({ testTimeout: 30000 });
beforeEach(() => resetAll());

const scanRaw = (over: object = {}) => ({
  ...assetRaw(),
  openWorkOrders: [workOrderRaw()],
  lastService: { workOrderNo: 'WO/2026-27/000101', completedAt: '2026-10-05T10:00:00.000Z' },
  ...over,
});
const path = `/assets/scan/${QR_TOKEN_SAMPLE}`;

describe('Scanned asset tag (8.5.4)', () => {
  it('shows the asset summary, AMC, last service and open work orders with links', async () => {
    signInAs(VENDORS_ADMIN, VENDORS_PREMIUM);
    mockApi({ [`GET ${path}`]: ok(scanRaw()) });
    render(<AssetScanScreen qrToken={QR_TOKEN_SAMPLE} />);
    expect(await screen.findByRole('heading', { name: 'Lift 2, Tower A' })).toBeInTheDocument();
    expect(screen.getByText('LIFT-002 · Lift')).toBeInTheDocument();
    expect(screen.getByText('Tower A › Ground floor › Lift lobby')).toBeInTheDocument();
    expect(screen.getByText('Breakdown')).toBeInTheDocument();
    expect(screen.getByText('Critical')).toBeInTheDocument();
    expect(screen.getByText(/Shree Ganesh Lift Services Pvt Ltd till 31 Mar 2027/)).toBeInTheDocument();
    expect(screen.getByText('5 Oct 2026 (WO/2026-27/000101)')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open asset page' })).toHaveAttribute(
      'href',
      '/admin/assets/502',
    );
    const wo = screen.getByTestId('scan-wo-9121');
    expect(within(wo).getByRole('link', { name: 'Lift 2 stopped' })).toHaveAttribute(
      'href',
      '/admin/assets?tab=work-orders&open=9121',
    );
    expect(within(wo).getByText('P1')).toBeInTheDocument();
    expect(within(wo).getByText('In progress')).toBeInTheDocument();
  });

  it('says when there is no open work and no service yet', async () => {
    signInAs(VENDORS_ADMIN, VENDORS_PREMIUM);
    mockApi({ [`GET ${path}`]: ok(scanRaw({ openWorkOrders: [], lastService: null, amc: null })) });
    render(<AssetScanScreen qrToken={QR_TOKEN_SAMPLE} />);
    expect(await screen.findByText('No open work on this asset.')).toBeInTheDocument();
    expect(screen.getByText('No service recorded yet')).toBeInTheDocument();
    expect(screen.getByText('None')).toBeInTheDocument();
  });

  it('reads "Tag not found" for an unknown or rotated tag', async () => {
    signInAs(VENDORS_ADMIN, VENDORS_PREMIUM);
    mockApi({ [`GET ${path}`]: err(404, 'ASSET_NOT_FOUND') });
    render(<AssetScanScreen qrToken={QR_TOKEN_SAMPLE} />);
    expect(await screen.findByText('Tag not found')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Go to assets' })).toHaveAttribute('href', '/admin/assets');
  });

  it('hides the asset and work order links without the register (QR page only)', async () => {
    signInAs(['vendors.assets.view'], ['assets.asset_qr_information_page']);
    mockApi({ [`GET ${path}`]: ok(scanRaw()) });
    render(<AssetScanScreen qrToken={QR_TOKEN_SAMPLE} />);
    expect(await screen.findByText('Lift 2 stopped')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Open asset page' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Lift 2 stopped' })).not.toBeInTheDocument();
  });
});
