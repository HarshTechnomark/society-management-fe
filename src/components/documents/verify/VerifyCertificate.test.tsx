import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { err, mockApi, navigationMock, ok, resetAll } from '@/test/helpers';
import { verifyRaw } from '@/test/documentsFixtures';
import { configureApiClient } from '@/lib/apiClient';
import { VerifyCertificateScreen } from './VerifyCertificateScreen';

vi.mock('next/navigation', () => navigationMock());
vi.setConfig({ testTimeout: 30000 });
beforeEach(() => resetAll());

const CODE = 'AB12CD34EF56GH78';

describe('public /verify/<code> page (spec 11.3, BR-23-25)', () => {
  it('shows a valid certificate in green without a session', async () => {
    const redirect = vi.fn();
    configureApiClient({ redirect, stepUp: null, suspended: null, paymentRequired: null });
    const api = mockApi({ [`GET /public/certificates/${CODE}/verify`]: ok(verifyRaw()) });
    render(<VerifyCertificateScreen code={CODE} />);
    expect(await screen.findByRole('heading', { name: 'No Dues Certificate' })).toBeInTheDocument();
    expect(screen.getByText('Sky Heights CHS')).toBeInTheDocument();
    expect(screen.getByText('CRT/2026-27/000021')).toBeInTheDocument();
    expect(screen.getByText('R**** M****')).toBeInTheDocument();
    expect(screen.getByText('6 Nov 2026')).toBeInTheDocument();
    expect(screen.getByText('6 Dec 2026')).toBeInTheDocument();
    const band = screen.getByTestId('verify-status');
    expect(band).toHaveAttribute('data-tone', 'ok');
    expect(band).toHaveTextContent('Valid');
    expect(api.calls).toHaveLength(1);
    expect(redirect).not.toHaveBeenCalled();
  });

  it('shows revoked in red and expired in amber', async () => {
    mockApi({
      [`GET /public/certificates/${CODE}/verify`]: ok(
        verifyRaw({ status: 'REVOKED', revokedOn: '2026-11-20' }),
      ),
    });
    const a = render(<VerifyCertificateScreen code={CODE} />);
    expect(await screen.findByText('Revoked on')).toBeInTheDocument();
    expect(screen.getByTestId('verify-status')).toHaveAttribute('data-tone', 'bad');
    expect(screen.getByText(/Do not rely on it/)).toBeInTheDocument();
    a.unmount();
    mockApi({ [`GET /public/certificates/${CODE}/verify`]: ok(verifyRaw({ status: 'EXPIRED' })) });
    render(<VerifyCertificateScreen code={CODE} />);
    await waitFor(() => expect(screen.getByTestId('verify-status')).toHaveAttribute('data-tone', 'warn'));
    expect(screen.getByTestId('verify-status')).toHaveTextContent('Expired');
  });

  it('shows a share certificate with its share count', async () => {
    mockApi({
      [`GET /public/certificates/${CODE}/verify`]: ok({
        kind: 'SHARE',
        societyName: 'Sky Heights CHS',
        certificateNo: 'SHR/000014',
        shareCount: 5,
        unitLabel: 'A-1203',
        holderNameMasked: 'R**** M****',
        issuedOn: '2026-04-01',
        status: 'SUPERSEDED',
        pdfSha256: null,
      }),
    });
    render(<VerifyCertificateScreen code={CODE} />);
    expect(await screen.findByRole('heading', { name: 'Share certificate' })).toBeInTheDocument();
    expect(screen.getByText('Shares')).toBeInTheDocument();
    expect(screen.getByText('5')).toBeInTheDocument();
    expect(screen.queryByText('Valid until')).toBeNull();
    expect(screen.getByTestId('verify-status')).toHaveTextContent('Superseded');
  });

  it('answers the same for unknown and malformed codes, and retries after a rate limit', async () => {
    mockApi({ 'GET /public/certificates/bad%20code/verify': err(404, 'CERTIFICATE_NOT_FOUND') });
    const a = render(<VerifyCertificateScreen code="bad code" />);
    expect(
      await screen.findByRole('heading', { name: 'No certificate matches this code' }),
    ).toBeInTheDocument();
    a.unmount();
    mockApi({
      [`GET /public/certificates/${CODE}/verify`]: [err(429, 'RATE_LIMITED'), ok(verifyRaw())],
    });
    render(<VerifyCertificateScreen code={CODE} />);
    expect(await screen.findByText('Too many checks')).toBeInTheDocument();
    expect(screen.getByText('req_test')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByTestId('verify-status')).toHaveTextContent('Valid');
  });
});
