import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '@/components/ui/Toast';
import { err, mockApi, navigationMock, ok, resetAll, router, search } from '@/test/helpers';
import { signInAs } from '@/test/residentsHelpers';
import {
  DOCUMENTS_ADMIN,
  DOCUMENTS_AUDITOR,
  DOCUMENTS_PREMIUM,
  DOCUMENTS_STARTER,
  DOCUMENTS_TREASURER,
  certificateDetailRaw,
  certificateRequestRaw,
  certificateTypeRaw,
  issuedCertificateRaw,
  pageOf,
} from '@/test/documentsFixtures';
import { CertificateRequestsScreen, certificateQuery } from './CertificateRequestsScreen';

vi.mock('next/navigation', () => navigationMock());
vi.setConfig({ testTimeout: 30000 });
beforeEach(() => {
  resetAll();
  signInAs(DOCUMENTS_ADMIN, DOCUMENTS_PREMIUM);
});

const wrap = (ui: ReactNode) => render(<ToastProvider>{ui}</ToastProvider>);
const issued = issuedCertificateRaw({ id: 531, certificateType: 'NOC_SALE', typeLabel: 'NOC (Sale)' });
const list = (rows = [certificateRequestRaw(), issued]) => ok(rows, 'OK', pageOf(rows.length));
const lastQuery = (api: { fn: { mock: { calls: unknown[][] } } }) =>
  new URL(String(api.fn.mock.calls.at(-1)![0])).searchParams;

describe('Certificates › Requests', () => {
  it('builds the list query', () => {
    expect(certificateQuery('open', 'NO_DUES', ' A-12 ', 2)).toEqual({
      status: ['AWAITING_FEE', 'PENDING_APPROVAL'],
      certificateType: 'NO_DUES',
      q: 'A-12',
      page: 2,
      limit: 20,
      sortBy: 'createdAt',
      sortOrder: 'desc',
    });
    expect(certificateQuery('all', '', '', 1).status).toBeUndefined();
  });

  it('lists with chips, filters and opens ?open= with dues and fee; waives the fee', async () => {
    search.current = new URLSearchParams('open=530');
    const api = mockApi({
      'GET /certificate-requests': list(),
      'GET /certificate-requests/530': [
        ok(certificateDetailRaw({ duesBalancePaise: 125000 })),
        ok(certificateDetailRaw({ status: 'PENDING_APPROVAL', feeWaiveReason: 'Senior citizen' })),
      ],
      'POST /certificate-requests/530/waive-fee': ok(certificateDetailRaw({ status: 'PENDING_APPROVAL' })),
    });
    wrap(<CertificateRequestsScreen />);
    const table = await screen.findByRole('table', { name: 'Certificate requests' });
    expect(within(table).getByText('Awaiting fee')).toBeInTheDocument();
    expect(within(table).getByText('CRT/2026-27/000021')).toBeInTheDocument();
    const drawer = await screen.findByRole('dialog', { name: 'No Dues Certificate' });
    expect(within(drawer).getByText('₹1,250 due at the check')).toBeInTheDocument();
    expect(within(drawer).getByText('INV/2026-27/000118')).toBeInTheDocument();
    expect(within(drawer).getByText('Rohan Mehta (Owner)')).toBeInTheDocument();
    expect(within(drawer).queryByRole('button', { name: 'Revoke' })).toBeNull();
    await userEvent.click(within(drawer).getByRole('button', { name: 'Waive fee' }));
    const modal = await screen.findByRole('dialog', { name: 'Waive the fee' });
    await userEvent.type(within(modal).getByRole('textbox'), 'Senior citizen');
    await userEvent.click(within(modal).getByRole('button', { name: 'Waive fee' }));
    await waitFor(() =>
      expect(api.last('POST', '/certificate-requests/530/waive-fee')?.body).toEqual({
        reason: 'Senior citizen',
      }),
    );
    expect(await screen.findByText('Senior citizen', { selector: 'dd' })).toBeInTheDocument();
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(router.replace).toHaveBeenLastCalledWith('/admin/certificates'));
    await userEvent.click(screen.getByRole('button', { name: 'Issued' }));
    await waitFor(() => expect(lastQuery(api).get('status')).toBe('ISSUED'));
    await userEvent.selectOptions(screen.getByLabelText('Certificate'), 'NOC_LOAN');
    await waitFor(() => expect(lastQuery(api).get('certificateType')).toBe('NOC_LOAN'));
  });

  it('hides Waive fee once the fee invoice is paid and labels the approval', async () => {
    search.current = new URLSearchParams('open=530');
    mockApi({
      'GET /certificate-requests': list(),
      'GET /certificate-requests/530': ok(
        certificateDetailRaw({ feeInvoiceStatus: 'PAID', approval: { id: 9, status: 'PENDING' } }),
      ),
    });
    wrap(<CertificateRequestsScreen />);
    const drawer = await screen.findByRole('dialog', { name: 'No Dues Certificate' });
    // An unnumbered request: the title is the type, the description only the flat.
    expect(drawer).toHaveAccessibleDescription('A-1203');
    expect(within(drawer).getByText('Pending', { selector: 'dd' })).toBeInTheDocument();
    expect(within(drawer).queryByRole('button', { name: 'Waive fee' })).toBeNull();
  });

  it('downloads, revokes with a reason and regenerates a failed PDF', async () => {
    const open = vi.spyOn(window, 'open').mockImplementation(() => null);
    const api = mockApi({
      'GET /certificate-requests': list(),
      'GET /certificate-requests/531': ok(issued),
      'GET /certificate-requests/531/download-url': ok({
        url: 'https://files.example/crt.pdf',
        expiresAt: null,
        fileName: 'crt.pdf',
      }),
      'POST /certificate-requests/531/revoke': ok(issuedCertificateRaw({ id: 531, status: 'REVOKED' })),
      'GET /certificate-requests/530': ok(
        certificateDetailRaw({
          status: 'APPROVED',
          pdfStatus: 'FAILED',
          certificateNo: 'CRT/2026-27/000022',
        }),
      ),
      'POST /certificate-requests/530/regenerate-pdf': {
        status: 202,
        data: { id: 530, pdfStatus: 'PENDING' },
      },
    });
    wrap(<CertificateRequestsScreen />);
    await userEvent.click(await screen.findByRole('button', { name: 'NOC (Sale)' }));
    const drawer = await screen.findByRole('dialog', { name: 'CRT/2026-27/000021' });
    expect(within(drawer).getByRole('link', { name: 'Public page' })).toHaveAttribute(
      'href',
      '/verify/AB12CD34EF56GH78',
    );
    await userEvent.click(within(drawer).getByRole('button', { name: 'Download PDF' }));
    await waitFor(() =>
      expect(open).toHaveBeenCalledWith('https://files.example/crt.pdf', '_blank', 'noopener'),
    );
    await userEvent.click(within(drawer).getByRole('button', { name: 'Revoke' }));
    const modal = await screen.findByRole('dialog', { name: 'Revoke CRT/2026-27/000021' });
    await userEvent.type(within(modal).getByRole('textbox'), 'Short');
    await userEvent.click(within(modal).getByRole('button', { name: 'Revoke' }));
    expect(await within(modal).findByText('Enter at least 10 characters.')).toBeInTheDocument();
    await userEvent.type(within(modal).getByRole('textbox'), ' text: the sale fell through');
    await userEvent.click(within(modal).getByRole('button', { name: 'Revoke' }));
    await waitFor(() =>
      expect(api.last('POST', '/certificate-requests/531/revoke')?.body).toEqual({
        reason: 'Short text: the sale fell through',
      }),
    );
    await userEvent.keyboard('{Escape}');
    await userEvent.click(screen.getByRole('button', { name: 'No Dues Certificate' }));
    const failed = await screen.findByRole('dialog', { name: 'CRT/2026-27/000022' });
    expect(within(failed).getByText(/PDF could not be made/)).toBeInTheDocument();
    await userEvent.click(within(failed).getByRole('button', { name: 'Regenerate PDF' }));
    await waitFor(() => expect(api.last('POST', '/certificate-requests/530/regenerate-pdf')).toBeDefined());
    open.mockRestore();
  });

  it('shows actions by permission and plan', async () => {
    mockApi({
      'GET /certificate-requests': list(),
      'GET /certificate-requests/530': ok(certificateDetailRaw()),
    });
    signInAs(DOCUMENTS_ADMIN, DOCUMENTS_STARTER);
    const a = wrap(<CertificateRequestsScreen />);
    expect(await screen.findByRole('button', { name: 'Raise on behalf' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Bulk' })).toBeNull();
    a.unmount();
    signInAs(DOCUMENTS_TREASURER, DOCUMENTS_PREMIUM);
    const b = wrap(<CertificateRequestsScreen />);
    await screen.findByRole('table', { name: 'Certificate requests' });
    expect(screen.queryByRole('button', { name: 'Raise on behalf' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Bulk' })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'No Dues Certificate' }));
    const drawer = await screen.findByRole('dialog', { name: 'No Dues Certificate' });
    // Treasurer approves certificates (waive) but cannot raise or cancel on behalf.
    expect(within(drawer).getByRole('button', { name: 'Waive fee' })).toBeInTheDocument();
    expect(within(drawer).queryByRole('button', { name: 'Cancel request' })).toBeNull();
    b.unmount();
    signInAs(DOCUMENTS_AUDITOR, DOCUMENTS_PREMIUM);
    wrap(<CertificateRequestsScreen />);
    await userEvent.click(await screen.findByRole('button', { name: 'No Dues Certificate' }));
    const view = await screen.findByRole('dialog', { name: 'No Dues Certificate' });
    expect(within(view).queryByRole('button', { name: 'Waive fee' })).toBeNull();
  });

  it('raises a request on behalf of an owner', async () => {
    const api = mockApi({
      'GET /certificate-requests': list(),
      'GET /certificate-types': ok([
        certificateTypeRaw(),
        certificateTypeRaw({ certificateType: 'NOC_LOAN', label: 'NOC (Loan)', feePaise: 0 }),
        certificateTypeRaw({ certificateType: 'MEMBERSHIP', label: 'Membership', enabled: false }),
      ]),
      'GET /residents/units': ok([{ unitId: 412, unitLabel: 'A-1203' }], 'OK', pageOf(1)),
      'GET /residents': ok(
        [
          {
            id: 88,
            name: 'Rohan Mehta',
            status: 'ACTIVE',
            links: [{ linkId: 1, unitId: 412, unitLabel: 'A-1203', relation: 'OWNER', toDate: null }],
          },
          {
            id: 90,
            name: 'Kid Mehta',
            status: 'ACTIVE',
            links: [{ linkId: 2, unitId: 412, unitLabel: 'A-1203', relation: 'FAMILY', toDate: null }],
          },
        ],
        'OK',
        pageOf(2),
      ),
      'POST /certificate-requests': ok(
        certificateDetailRaw({ id: 540, certificateType: 'NOC_LOAN', status: 'PENDING_APPROVAL' }),
      ),
      'GET /certificate-requests/540': ok(certificateDetailRaw({ id: 540, typeLabel: 'NOC (Loan)' })),
    });
    wrap(<CertificateRequestsScreen />);
    await userEvent.click(await screen.findByRole('button', { name: 'Raise on behalf' }));
    const dlg = await screen.findByRole('dialog', { name: 'Raise a certificate on behalf' });
    await userEvent.click(within(dlg).getByRole('button', { name: 'Raise request' }));
    expect(await within(dlg).findByText('Pick the flat.')).toBeInTheDocument();
    await userEvent.type(within(dlg).getByLabelText('Search flat'), 'A-12');
    await within(dlg).findByRole('option', { name: 'A-1203' });
    await userEvent.selectOptions(within(dlg).getByLabelText('Flat'), '412');
    const who = await within(dlg).findByLabelText('Requested by');
    await within(dlg).findByRole('option', { name: 'Rohan Mehta (owner)' });
    expect(within(dlg).queryByRole('option', { name: /Kid Mehta/ })).toBeNull();
    await userEvent.selectOptions(who, '88');
    expect(within(dlg).queryByRole('option', { name: 'Membership' })).toBeNull();
    await userEvent.selectOptions(within(dlg).getByLabelText('Certificate'), 'NOC_LOAN');
    await userEvent.type(within(dlg).getByLabelText('Bank or lender'), 'HDFC Bank');
    await userEvent.type(within(dlg).getByLabelText('Loan amount (₹)'), '2500000');
    await userEvent.click(within(dlg).getByRole('button', { name: 'Raise request' }));
    await waitFor(() =>
      expect(api.last('POST', '/certificate-requests')?.body).toEqual({
        unitId: 412,
        certificateType: 'NOC_LOAN',
        requesterResidentId: 88,
        details: { lenderName: 'HDFC Bank', loanAmountPaise: 250000000 },
      }),
    );
    await waitFor(() => expect(router.replace).toHaveBeenLastCalledWith('/admin/certificates?open=540'));
    expect(await screen.findByRole('dialog', { name: 'NOC (Loan)' })).toBeInTheDocument();
  });

  it('shows a dues block from the server with the balance', async () => {
    mockApi({
      'GET /certificate-requests': list(),
      'GET /certificate-types': ok([certificateTypeRaw({ feePaise: 0 })]),
      'GET /residents/units': ok([{ unitId: 412, unitLabel: 'A-1203' }], 'OK', pageOf(1)),
      'GET /residents': ok(
        [{ id: 88, name: 'Rohan Mehta', links: [{ unitId: 412, relation: 'OWNER', toDate: null }] }],
        'OK',
        pageOf(1),
      ),
      'POST /certificate-requests': err(422, 'CERTIFICATE_BLOCKED_DUES', [
        { field: '', message: 'dues', balancePaise: 345000 },
      ]),
    });
    wrap(<CertificateRequestsScreen />);
    await userEvent.click(await screen.findByRole('button', { name: 'Raise on behalf' }));
    const dlg = await screen.findByRole('dialog', { name: 'Raise a certificate on behalf' });
    await userEvent.type(within(dlg).getByLabelText('Search flat'), 'A-12');
    await within(dlg).findByRole('option', { name: 'A-1203' });
    await userEvent.selectOptions(within(dlg).getByLabelText('Flat'), '412');
    await within(dlg).findByRole('option', { name: 'Rohan Mehta (owner)' });
    await userEvent.selectOptions(within(dlg).getByLabelText('Requested by'), '88');
    await userEvent.selectOptions(within(dlg).getByLabelText('Certificate'), 'NO_DUES');
    await userEvent.click(within(dlg).getByRole('button', { name: 'Raise request' }));
    expect(
      await within(dlg).findByText('The flat has dues to clear before this certificate. Due now: ₹3,450.'),
    ).toBeInTheDocument();
  });

  it('raises bulk certificates and lists the flats that failed', async () => {
    const api = mockApi({
      'GET /certificate-requests': list(),
      'GET /residents/units': ok(
        [
          { unitId: 412, unitLabel: 'A-1203' },
          { unitId: 413, unitLabel: 'A-1204' },
        ],
        'OK',
        pageOf(2),
      ),
      'POST /certificate-requests/bulk': ok({
        created: [{ unitId: 412, id: 550 }],
        failed: [{ unitId: 413, code: 'CERTIFICATE_BLOCKED_DUES', message: 'Dues pending' }],
      }),
    });
    wrap(<CertificateRequestsScreen />);
    await userEvent.click(await screen.findByRole('button', { name: 'Bulk' }));
    const dlg = await screen.findByRole('dialog', { name: 'Bulk certificates' });
    expect(
      within(within(dlg).getByLabelText('Certificate'))
        .getAllByRole('option')
        .map(o => o.textContent),
    ).toEqual(['No Dues Certificate', 'Membership Certificate', 'Address Proof Certificate']);
    await userEvent.click(within(dlg).getByRole('button', { name: /Raise/ }));
    expect(await within(dlg).findByText('Add at least one flat.')).toBeInTheDocument();
    await userEvent.type(within(dlg).getByLabelText('Search flat'), 'A-12');
    await within(dlg).findByRole('option', { name: 'A-1204' });
    await userEvent.selectOptions(within(dlg).getByLabelText('Flat'), '412');
    await userEvent.selectOptions(within(dlg).getByLabelText('Flat'), '413');
    await userEvent.selectOptions(within(dlg).getByLabelText('Flat'), '412');
    expect(
      within(within(dlg).getByRole('list', { name: 'Chosen flats' })).getAllByRole('listitem'),
    ).toHaveLength(2);
    await userEvent.click(within(dlg).getByRole('button', { name: 'Raise 2 requests' }));
    await waitFor(() =>
      expect(api.last('POST', '/certificate-requests/bulk')?.body).toEqual({
        certificateType: 'NO_DUES',
        unitIds: [412, 413],
      }),
    );
    expect(await within(dlg).findByText('1 raised, 1 not raised.')).toBeInTheDocument();
    expect(within(dlg).getByText('A-1204')).toBeInTheDocument();
    expect(within(dlg).getByText(/The flat has dues to clear/)).toBeInTheDocument();
  });

  it('shows the empty state and the error with its reference', async () => {
    mockApi({ 'GET /certificate-requests': ok([], 'OK', pageOf(0)) });
    const a = wrap(<CertificateRequestsScreen />);
    expect(await screen.findByText('No certificate requests yet')).toBeInTheDocument();
    a.unmount();
    mockApi({ 'GET /certificate-requests': err(500, 'INTERNAL') });
    wrap(<CertificateRequestsScreen />);
    expect(await screen.findByText('req_test')).toBeInTheDocument();
  });
});
