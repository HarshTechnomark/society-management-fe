import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { setMe } from '@/lib/auth';
import { err, mockApi, navigationMock, ok, resetAll, sampleMe } from '@/test/helpers';
import { platformTrendRaw } from '@/test/reportsFixtures';
import { PlatformKpiTrendCard } from './PlatformKpiTrendCard';

vi.mock('next/navigation', () => navigationMock());

beforeEach(() => {
  resetAll();
  setMe(sampleMe({ platformPermissions: ['platform.dashboard.view'] }));
});

describe('PlatformKpiTrendCard (8.10)', () => {
  it('draws MRR in compact rupees with the change, and switches the period', async () => {
    const api = mockApi({ 'GET /platform/kpis/trend': ok(platformTrendRaw()) });
    render(<PlatformKpiTrendCard kpiKey="platform.mrr_paise" />);
    expect(screen.getByTestId('platform-trend-skeleton')).toBeInTheDocument();
    expect(await screen.findByText('₹4.5 Cr')).toBeInTheDocument();
    expect(screen.getByText('+₹2 L in 90 days')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'MRR trend: ₹4.5 Cr on 29 Oct 2026' })).toBeInTheDocument();
    expect(api.fn.mock.calls[0][0]).toContain('kpiKey=platform.mrr_paise');
    expect(api.fn.mock.calls[0][0]).toContain('days=90');
    await userEvent.click(screen.getByRole('button', { name: '365 d' }));
    expect(await screen.findByText('+₹2 L in 365 days')).toBeInTheDocument();
    expect(api.fn.mock.calls.at(-1)![0]).toContain('days=365');
  });

  it('counts societies, shows an empty state and an error with retry', async () => {
    mockApi({
      'GET /platform/kpis/trend': [
        ok(
          platformTrendRaw({
            kpiKey: 'platform.active_societies',
            unit: 'COUNT',
            points: [{ date: '2026-10-29', value: 1240 }],
          }),
        ),
      ],
    });
    const a = render(<PlatformKpiTrendCard kpiKey="platform.active_societies" days={30} />);
    expect(await screen.findByText('1,240')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '30 d' })).toHaveAttribute('aria-pressed', 'true');
    a.unmount();

    mockApi({ 'GET /platform/kpis/trend': ok(platformTrendRaw({ points: [] })) });
    const b = render(<PlatformKpiTrendCard kpiKey="platform.mrr_paise" />);
    expect(await screen.findByText('No data yet')).toBeInTheDocument();
    b.unmount();

    mockApi({
      'GET /platform/kpis/trend': [err(404, 'KPI_NOT_FOUND'), ok(platformTrendRaw())],
    });
    render(<PlatformKpiTrendCard kpiKey="platform.mrr_paise" />);
    expect(await screen.findByText('This figure is not available to you.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('₹4.5 Cr')).toBeInTheDocument();
  });
});
