import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '@/components/ui/Toast';
import { err, mockApi, navigationMock, ok, resetAll } from '@/test/helpers';
import { signInAs } from '@/test/residentsHelpers';
import { DOCUMENTS_PREMIUM, DOCUMENTS_RESIDENT, myMembershipRaw } from '@/test/documentsFixtures';
import { MyMembershipScreen } from './MyMembershipScreen';

vi.mock('next/navigation', () => navigationMock());
vi.setConfig({ testTimeout: 30000 });
beforeEach(() => {
  resetAll();
  signInAs(DOCUMENTS_RESIDENT, DOCUMENTS_PREMIUM);
});

const wrap = (ui: ReactNode) => render(<ToastProvider>{ui}</ToastProvider>);

describe('Resident › My membership', () => {
  it('shows the entry, the share certificate with download and the nominations count', async () => {
    const open = vi.spyOn(window, 'open').mockImplementation(() => null);
    mockApi({
      'GET /me/membership': ok(myMembershipRaw()),
      'GET /me/membership/share-certificates/71/download-url': ok({
        url: 'https://files.example/shr.pdf',
        expiresAt: null,
        fileName: 'shr.pdf',
      }),
    });
    wrap(<MyMembershipScreen />);
    const card = await screen.findByRole('region', { name: 'Membership of A-1203' });
    expect(within(card).getAllByText('Rohan Mehta', { selector: 'dd' })).toHaveLength(2);
    expect(within(card).getAllByText('5 (Shares 66 to 70)', { selector: 'dd' })).toHaveLength(2);
    expect(within(card).getByText('SHR/000014')).toBeInTheDocument();
    expect(within(card).getByTestId('nominations-count')).toHaveTextContent(
      '1 nomination set on record (set 1 is in force).',
    );
    await userEvent.click(within(card).getByRole('button', { name: 'Download certificate' }));
    await waitFor(() =>
      expect(open).toHaveBeenCalledWith('https://files.example/shr.pdf', '_blank', 'noopener'),
    );
  });

  it('a flat without an entry or certificate, and no PDF', async () => {
    const raw = myMembershipRaw();
    const unit = raw.units[0];
    mockApi({
      'GET /me/membership': ok({
        units: [
          { ...unit, entry: null, shareCertificate: null, nominationsCount: 0, activeNominationSetNo: null },
          {
            ...unit,
            unitId: 413,
            unitLabel: 'A-1204',
            shareCertificate: { ...unit.shareCertificate!, pdfReady: false },
          },
        ],
      }),
    });
    wrap(<MyMembershipScreen />);
    const first = await screen.findByRole('region', { name: 'Membership of A-1203' });
    expect(within(first).getByText(/not in the register of members/)).toBeInTheDocument();
    expect(within(first).getByText(/No share certificate/)).toBeInTheDocument();
    expect(within(first).getByTestId('nominations-count')).toHaveTextContent('No nomination recorded');
    const second = screen.getByRole('region', { name: 'Membership of A-1204' });
    expect(within(second).queryByRole('button', { name: 'Download certificate' })).toBeNull();
    expect(within(second).getByText(/printed certificate/)).toBeInTheDocument();
  });

  it('empty for non-owners; error with the request id', async () => {
    mockApi({ 'GET /me/membership': [ok({ units: [] }), err(500, 'INTERNAL')] });
    const a = wrap(<MyMembershipScreen />);
    expect(await screen.findByText('No membership to show')).toBeInTheDocument();
    a.unmount();
    wrap(<MyMembershipScreen />);
    expect(await screen.findByText(/req_test/)).toBeInTheDocument();
  });
});
