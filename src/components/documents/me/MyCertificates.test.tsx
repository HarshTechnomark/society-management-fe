import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '@/components/ui/Toast';
import { err, mockApi, navigationMock, ok, resetAll, router } from '@/test/helpers';
import { signInAs } from '@/test/residentsHelpers';
import {
  DOCUMENTS_FAMILY,
  DOCUMENTS_PREMIUM,
  DOCUMENTS_RESIDENT,
  certificateDetailRaw,
  certificateRequestRaw,
  issuedCertificateRaw,
  pageOf,
  residentCertificateTypeRaw,
} from '@/test/documentsFixtures';
import { CertificateWizardScreen } from './CertificateWizardScreen';
import { MyCertificateScreen } from './MyCertificateScreen';
import { MyCertificatesScreen } from './MyCertificatesScreen';

vi.mock('next/navigation', () => navigationMock());
vi.setConfig({ testTimeout: 30000 });
beforeEach(() => {
  resetAll();
  signInAs(DOCUMENTS_RESIDENT, DOCUMENTS_PREMIUM);
});

const wrap = (ui: ReactNode) => render(<ToastProvider>{ui}</ToastProvider>);
// `/me` shapes carry no dues balance, verify code or requester resident id (BE README 3.2).
const me = <T extends Record<string, unknown>>(r: T) => ({
  ...r,
  duesBalancePaise: undefined,
  verifyCode: undefined,
  requesterResidentId: undefined,
});

describe('resident Certificates list', () => {
  it('lists my requests with status and links, and offers a new one', async () => {
    mockApi({
      'GET /me/certificate-requests': ok(
        [me(certificateRequestRaw()), me(issuedCertificateRaw({ id: 531 }))],
        'OK',
        pageOf(2),
      ),
    });
    wrap(<MyCertificatesScreen />);
    const listEl = await screen.findByRole('list', { name: 'My certificate requests' });
    const links = within(listEl).getAllByRole('link');
    expect(links[0]).toHaveAttribute('href', '/resident/certificates/530');
    expect(within(links[0]).getByText('Pay the fee')).toBeInTheDocument();
    expect(within(links[1]).getByText(/CRT\/2026-27\/000021/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'New certificate' })).toHaveAttribute(
      'href',
      '/resident/certificates/new',
    );
  });

  it('hides "New certificate" for a family member and shows the empty state', async () => {
    signInAs(DOCUMENTS_FAMILY, DOCUMENTS_PREMIUM);
    mockApi({ 'GET /me/certificate-requests': ok([], 'OK', pageOf(0)) });
    wrap(<MyCertificatesScreen />);
    expect(await screen.findByText('No certificates yet')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'New certificate' })).toBeNull();
  });
});

describe('New certificate wizard', () => {
  const types = [
    residentCertificateTypeRaw(),
    residentCertificateTypeRaw({
      certificateType: 'NOC_RENT',
      label: 'NOC (Leave and licence)',
      feePaise: 0,
      validityDays: 90,
      blocksOnDues: false,
      units: [{ unitId: 412, unitLabel: 'A-1203', allowed: true, reasonCode: null }],
    }),
  ];

  it('walks type, flat (with reasons), details and review with the fee and dues notices', async () => {
    const api = mockApi({
      'GET /me/certificate-types': ok(types),
      'POST /me/certificate-requests': ok(me(certificateDetailRaw({ id: 560 }))),
    });
    wrap(<CertificateWizardScreen />);
    await userEvent.click(await screen.findByRole('button', { name: 'Next' }));
    expect(await screen.findByText('Pick a certificate.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /No Dues Certificate/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByRole('heading', { name: 'For which flat?' })).toBeInTheDocument();
    const blocked = screen.getByRole('button', { name: /A-1204/ });
    expect(blocked).toBeDisabled();
    expect(within(blocked).getByText('A request for this certificate is already open.')).toBeInTheDocument();
    // The only allowed flat is chosen already.
    expect(screen.getByRole('button', { name: 'A-1203' })).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(screen.getByRole('button', { name: 'Next' }));
    const asOn = screen.getByLabelText('Dues as on (optional)');
    await userEvent.type(asOn, '2099-01-01');
    await userEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(await screen.findByText('The date cannot be in the future.')).toBeInTheDocument();
    await userEvent.clear(asOn);
    await userEvent.type(screen.getByLabelText('Purpose (optional)'), 'Bank loan');
    await userEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByRole('heading', { name: 'Check and send' })).toBeInTheDocument();
    expect(screen.getByText(/A fee of ₹200 is billed to A-1203/)).toBeInTheDocument();
    expect(screen.getByText(/The dues of A-1203 must be clear/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Send request' }));
    await waitFor(() =>
      expect(api.last('POST', '/me/certificate-requests')?.body).toEqual({
        unitId: 412,
        certificateType: 'NO_DUES',
        purposeText: 'Bank loan',
        details: {},
      }),
    );
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/resident/certificates/560'));
  });

  it('shows why a flat cannot ask: an open request or unpaid dues', async () => {
    mockApi({
      'GET /me/certificate-types': ok([
        residentCertificateTypeRaw({
          units: [
            { unitId: 412, unitLabel: 'A-1203', allowed: false, reasonCode: 'CERTIFICATE_BLOCKED_DUES' },
            { unitId: 413, unitLabel: 'A-1204', allowed: false, reasonCode: 'CERTIFICATE_REQUEST_OPEN' },
            { unitId: 414, unitLabel: 'A-1205', allowed: true, reasonCode: null },
          ],
        }),
      ]),
    });
    wrap(<CertificateWizardScreen />);
    await userEvent.click(await screen.findByRole('button', { name: /No Dues Certificate/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Next' }));
    const dues = screen.getByRole('button', { name: /A-1203/ });
    expect(dues).toBeDisabled();
    expect(within(dues).getByText('Clear the dues of this flat first.')).toBeInTheDocument();
    const open = screen.getByRole('button', { name: /A-1204/ });
    expect(open).toBeDisabled();
    expect(within(open).getByText('A request for this certificate is already open.')).toBeInTheDocument();
  });

  it('sends the leave and licence details and shows server errors on the details step', async () => {
    const api = mockApi({
      'GET /me/certificate-types': ok(types),
      'POST /me/certificate-requests': [
        err(400, 'VALIDATION_FAILED', [{ field: 'details.tenantName', message: 'Too short' }]),
        err(409, 'CERTIFICATE_REQUEST_OPEN'),
      ],
    });
    wrap(<CertificateWizardScreen />);
    await userEvent.click(await screen.findByRole('button', { name: /NOC \(Leave and licence\)/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Next' }));
    await userEvent.click(screen.getByRole('button', { name: 'Next' }));
    await userEvent.type(screen.getByLabelText('Tenant name'), 'Vikram Shah');
    await userEvent.type(screen.getByLabelText('Licence from'), '2027-01-01');
    await userEvent.type(screen.getByLabelText('Licence until'), '2027-12-31');
    await userEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByText(/There is no fee/)).toBeInTheDocument();
    expect(screen.queryByText(/must be clear/)).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Send request' }));
    expect(await screen.findByText('Too short')).toBeInTheDocument();
    expect(api.last('POST', '/me/certificate-requests')?.body).toEqual({
      unitId: 412,
      certificateType: 'NOC_RENT',
      details: { tenantName: 'Vikram Shah', startDate: '2027-01-01', endDate: '2027-12-31' },
    });
    await userEvent.click(screen.getByRole('button', { name: 'Next' }));
    await userEvent.click(screen.getByRole('button', { name: 'Send request' }));
    expect(
      await screen.findByText('A request for this certificate and flat is already open.'),
    ).toBeInTheDocument();
  });

  it('says so when nothing can be requested', async () => {
    mockApi({ 'GET /me/certificate-types': ok([]) });
    wrap(<CertificateWizardScreen />);
    expect(await screen.findByText('No certificate to ask for')).toBeInTheDocument();
  });
});

describe('resident Certificate detail', () => {
  it('links the fee invoice and cancels with an optional reason', async () => {
    const api = mockApi({
      'GET /me/certificate-requests/530': [
        ok(me(certificateDetailRaw())),
        ok(me(certificateDetailRaw({ status: 'CANCELLED', canCancel: false }))),
      ],
      'POST /me/certificate-requests/530/cancel': ok(me(certificateDetailRaw({ status: 'CANCELLED' }))),
    });
    wrap(<MyCertificateScreen requestId={530} />);
    expect(await screen.findByRole('link', { name: 'Pay now' })).toHaveAttribute(
      'href',
      '/resident/bills/7001',
    );
    expect(screen.getByText(/invoice INV\/2026-27\/000118/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Download PDF' })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Cancel request' }));
    const modal = await screen.findByRole('dialog', { name: 'Cancel this request?' });
    await userEvent.click(within(modal).getByRole('button', { name: 'Cancel request' }));
    await waitFor(() =>
      expect(api.last('POST', '/me/certificate-requests/530/cancel')?.body).toEqual({ version: 1 }),
    );
    expect(await screen.findByText('This request was cancelled.')).toBeInTheDocument();
  });

  it('downloads an issued certificate and shows its number and validity', async () => {
    const open = vi.spyOn(window, 'open').mockImplementation(() => null);
    mockApi({
      'GET /me/certificate-requests/531': ok(me(issuedCertificateRaw({ id: 531 }))),
      'GET /me/certificate-requests/531/download-url': ok({ url: 'https://files.example/a.pdf' }),
    });
    signInAs(DOCUMENTS_FAMILY, DOCUMENTS_PREMIUM);
    wrap(<MyCertificateScreen requestId={531} />);
    expect(await screen.findByText('Your certificate is ready to download.')).toBeInTheDocument();
    expect(screen.getAllByText('CRT/2026-27/000021').length).toBeGreaterThan(0);
    expect(screen.getByText('6 Dec 2026')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Download PDF' }));
    await waitFor(() =>
      expect(open).toHaveBeenCalledWith('https://files.example/a.pdf', '_blank', 'noopener'),
    );
    open.mockRestore();
  });

  it('polls while the PDF is being made', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const api = mockApi({
        'GET /me/certificate-requests/530': [
          ok(me(certificateDetailRaw({ status: 'APPROVED', pdfStatus: 'PENDING', canCancel: false }))),
          ok(me(issuedCertificateRaw())),
        ],
      });
      wrap(<MyCertificateScreen requestId={530} />);
      expect(await screen.findByText(/being prepared/)).toBeInTheDocument();
      await vi.advanceTimersByTimeAsync(5100);
      expect(await screen.findByText('Your certificate is ready to download.')).toBeInTheDocument();
      expect(api.calls.filter(c => c.path === '/me/certificate-requests/530').length).toBe(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it('ends the rejection note with a full stop', async () => {
    mockApi({
      'GET /me/certificate-requests/532': ok(
        me(
          certificateDetailRaw({
            id: 532,
            status: 'REJECTED',
            decisionNote: 'Register entry needs correction first',
          }),
        ),
      ),
    });
    wrap(<MyCertificateScreen requestId={532} />);
    expect(
      await screen.findByText('Not approved: Register entry needs correction first. You may ask again.'),
    ).toBeInTheDocument();
  });

  it('downloads a file the server lost with its own message', async () => {
    mockApi({
      'GET /me/certificate-requests/531': ok(me(issuedCertificateRaw({ id: 531 }))),
      'GET /me/certificate-requests/531/download-url': err(
        404,
        'FILE_NOT_FOUND',
        undefined,
        'This file was kept in memory and is gone after a restart.',
      ),
    });
    wrap(<MyCertificateScreen requestId={531} />);
    await userEvent.click(await screen.findByRole('button', { name: 'Download PDF' }));
    expect(
      await screen.findByText('This file was kept in memory and is gone after a restart.'),
    ).toBeInTheDocument();
  });

  it('shows not found with a way back', async () => {
    mockApi({ 'GET /me/certificate-requests/999': err(404, 'NOT_FOUND') });
    wrap(<MyCertificateScreen requestId={999} />);
    expect(await screen.findByRole('link', { name: 'Back to certificates' })).toHaveAttribute(
      'href',
      '/resident/certificates',
    );
  });
});
