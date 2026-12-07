import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '@/components/ui/Toast';
import { err, mockApi, navigationMock, ok, resetAll, router } from '@/test/helpers';
import { fakeUploader, signInAs } from '@/test/residentsHelpers';
import { flat } from '@/test/residentsFixtures';
import {
  DOCUMENTS_ADMIN,
  DOCUMENTS_PREMIUM,
  DOCUMENTS_STARTER,
  memberEntryRaw,
  pageOf,
  shareCertificateRaw,
  shareDetailRaw,
} from '@/test/documentsFixtures';
import { ShareCertificateScreen } from './ShareCertificateScreen';
import { shareErrors } from './ShareDialogs';
import { ShareRegisterScreen, shareQuery } from './ShareRegisterScreen';

vi.mock('next/navigation', () => navigationMock());
vi.setConfig({ testTimeout: 30000 });
beforeEach(() => {
  resetAll();
  signInAs(DOCUMENTS_ADMIN, DOCUMENTS_PREMIUM);
});

const wrap = (ui: ReactNode) => render(<ToastProvider>{ui}</ToastProvider>);
const draft = (over: Record<string, unknown> = {}) =>
  shareDetailRaw({
    id: 72,
    certificateNo: null,
    status: 'DRAFT',
    issueDate: null,
    pdfStatus: 'NOT_APPLICABLE',
    verifyCode: null,
    shareNoFrom: 71,
    shareNoTo: 75,
    ...over,
  });

describe('helpers', () => {
  it('builds the share list query and checks a draft (BR-23-37)', () => {
    expect(shareQuery('live', 'ORIGINAL', ' A-12 ', 2)).toEqual({
      status: ['DRAFT', 'PENDING_APPROVAL', 'ISSUED'],
      certificateType: 'ORIGINAL',
      q: 'A-12',
      page: 2,
      limit: 25,
      sortBy: 'shareNoFrom',
      sortOrder: 'asc',
    });
    expect(
      shareErrors(
        { sharesCount: '1001', faceValue: '0.5', paidUp: 'x', issueDate: '2027-01-01' },
        '2026-12-07',
      ),
    ).toEqual({
      sharesCount: 'Enter 1 to 1,000 shares.',
      faceValuePaise: 'Enter ₹1 to ₹1,00,000 a share.',
      paidUpPaise: 'Enter an amount in rupees.',
      issueDate: 'The issue date cannot be in the future.',
    });
    expect(shareErrors({ sharesCount: '5', faceValue: '50', paidUp: '300', issueDate: '' }).paidUpPaise).toBe(
      'Paid up cannot be above the total ₹250.',
    );
  });
});

describe('Registers › Share certificates', () => {
  it('shows the share register with status filter and creates a draft', async () => {
    const api = mockApi({
      'GET /share-certificates': ok(
        [shareCertificateRaw(), shareCertificateRaw({ ...draft(), pendingAction: null })],
        'OK',
        pageOf(2),
      ),
      'GET /residents/units': ok([flat({ unitId: 413, unitLabel: 'A-1204' })], 'OK', pageOf(1)),
      'POST /share-certificates': { status: 201, data: draft({ id: 73, unitId: 413 }) },
    });
    wrap(<ShareRegisterScreen />);
    const table = await screen.findByRole('table', { name: 'Share register' });
    expect(screen.getByTestId('statutory-note')).toBeInTheDocument();
    expect(within(table).getByRole('link', { name: 'SHR/000014' })).toHaveAttribute(
      'href',
      '/admin/registers/share-certificates/71',
    );
    expect(within(table).getByRole('link', { name: 'Draft #72' })).toBeInTheDocument();
    expect(within(table).getByText('Shares 66 to 70')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Issued' }));
    await waitFor(() =>
      expect(new URL(String(api.fn.mock.calls.at(-1)![0])).searchParams.get('status')).toBe('ISSUED'),
    );
    await userEvent.click(screen.getByRole('button', { name: 'New draft' }));
    const modal = await screen.findByRole('dialog', { name: 'New share certificate' });
    await userEvent.click(within(modal).getByRole('button', { name: 'Create draft' }));
    expect(within(modal).getByText('Choose the flat.')).toBeInTheDocument();
    await userEvent.type(within(modal).getByLabelText('Search flat'), 'A-12');
    await within(modal).findByRole('option', { name: 'A-1204' });
    await userEvent.selectOptions(within(modal).getByLabelText(/^Flat/), '413');
    await userEvent.type(within(modal).getByLabelText('Number of shares'), '5');
    await userEvent.click(within(modal).getByRole('button', { name: 'Create draft' }));
    await waitFor(() =>
      expect(api.last('POST', '/share-certificates')?.body).toEqual({ unitId: 413, sharesCount: 5 }),
    );
    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/admin/registers/share-certificates/73'));
  });

  it('says why a draft cannot be created (no ordinary member)', async () => {
    mockApi({
      'GET /share-certificates': ok([], 'OK', pageOf(0)),
      'GET /residents/units': ok([flat({ unitId: 413, unitLabel: 'A-1204' })], 'OK', pageOf(1)),
      'POST /share-certificates': err(422, 'MEMBER_ENTRY_REQUIRED'),
    });
    wrap(<ShareRegisterScreen />);
    expect(await screen.findByText('No share certificates yet')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'New draft' }));
    const modal = await screen.findByRole('dialog', { name: 'New share certificate' });
    await userEvent.type(within(modal).getByLabelText('Search flat'), 'A-12');
    await within(modal).findByRole('option', { name: 'A-1204' });
    await userEvent.selectOptions(within(modal).getByLabelText(/^Flat/), '413');
    await userEvent.click(within(modal).getByRole('button', { name: 'Create draft' }));
    expect(
      await within(modal).findByText('This flat has no active ordinary member in the register.'),
    ).toBeInTheDocument();
  });
});

describe('Registers › Share certificates › detail', () => {
  it('edits a draft (holders, paid up) and submits it', async () => {
    let submitted = false;
    const joint = memberEntryRaw({ id: 62, registerNo: 15, memberName: 'Priya Mehta', memberClass: 'JOINT' });
    const api = mockApi({
      'GET /share-certificates/72': () =>
        submitted
          ? ok(draft({ status: 'PENDING_APPROVAL', pendingAction: 'ISSUE' }))
          : ok(draft({ decisionNote: 'Wrong paid-up amount' })),
      'GET /registers/members': ok([memberEntryRaw(), joint], 'OK', pageOf(2)),
      'PATCH /share-certificates/72': ok(draft({ version: 2 })),
      'POST /share-certificates/72/submit': () => {
        submitted = true;
        return ok(draft({ status: 'PENDING_APPROVAL', pendingAction: 'ISSUE' }));
      },
    });
    wrap(<ShareCertificateScreen certificateId={72} />);
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Draft share certificate' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Sent back: Wrong paid-up amount')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Download PDF' })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Edit' }));
    const modal = await screen.findByRole('dialog', { name: 'Edit the draft' });
    await userEvent.click(await within(modal).findByLabelText(/Priya Mehta/));
    const paid = within(modal).getByLabelText('Paid up (₹)');
    await userEvent.clear(paid);
    await userEvent.type(paid, '200');
    await userEvent.click(within(modal).getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(api.last('PATCH', '/share-certificates/72')?.body).toEqual({
        version: 1,
        holders: [61, 62],
        paidUpPaise: 20000,
      }),
    );
    await userEvent.click(await screen.findByRole('button', { name: 'Submit for approval' }));
    await waitFor(() =>
      expect(api.last('POST', '/share-certificates/72/submit')?.body).toEqual({ version: 1 }),
    );
    expect(await screen.findByText(/Waiting for approval to issue/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Submit for approval' })).toBeNull();
  });

  it('discards a draft without approval', async () => {
    const api = mockApi({
      'GET /share-certificates/72': ok(draft()),
      'POST /share-certificates/72/discard': ok(draft({ status: 'CANCELLED' })),
    });
    wrap(<ShareCertificateScreen certificateId={72} />);
    await userEvent.click(await screen.findByRole('button', { name: 'Discard' }));
    const confirm = await screen.findByRole('dialog', { name: 'Discard this draft' });
    expect(within(confirm).queryByRole('textbox')).toBeNull();
    await userEvent.click(within(confirm).getByRole('button', { name: 'Discard' }));
    await waitFor(() =>
      expect(api.last('POST', '/share-certificates/72/discard')?.body).toEqual({ version: 1 }),
    );
    expect(await screen.findByText('Draft discarded.')).toBeInTheDocument();
  });

  it('issued: downloads the PDF, asks for a duplicate (indemnity for LOST) and a cancellation', async () => {
    fakeUploader();
    let cancelled = false;
    const open = vi.spyOn(window, 'open').mockImplementation(() => null);
    const api = mockApi({
      'GET /share-certificates/71': () =>
        ok(cancelled ? shareDetailRaw({ pendingAction: 'CANCEL', approvalRequestId: 9 }) : shareDetailRaw()),
      'GET /share-certificates/71/download-url': ok({
        url: 'https://files.example/shr.pdf',
        expiresAt: null,
        fileName: 'shr.pdf',
      }),
      'POST /share-certificates/71/duplicate': {
        status: 201,
        data: draft({
          id: 74,
          certificateType: 'DUPLICATE',
          status: 'PENDING_APPROVAL',
          pendingAction: 'DUPLICATE',
        }),
      },
      'POST /share-certificates/71/cancel': () => {
        cancelled = true;
        return ok(shareDetailRaw({ pendingAction: 'CANCEL', approvalRequestId: 9 }));
      },
    });
    wrap(<ShareCertificateScreen certificateId={71} />);
    expect(await screen.findByRole('heading', { level: 1, name: 'SHR/000014' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Public verification page' })).toHaveAttribute(
      'href',
      '/verify/SH12CD34EF56GH78',
    );
    expect(screen.queryByRole('button', { name: 'Edit' })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Download PDF' }));
    await waitFor(() =>
      expect(open).toHaveBeenCalledWith('https://files.example/shr.pdf', '_blank', 'noopener'),
    );

    await userEvent.click(screen.getByRole('button', { name: 'Issue duplicate' }));
    const modal = await screen.findByRole('dialog', { name: 'Issue a duplicate' });
    await userEvent.selectOptions(within(modal).getByLabelText(/Reason/), 'LOST');
    await userEvent.click(within(modal).getByRole('button', { name: 'Ask for approval' }));
    expect(within(modal).getByText('Attach the indemnity bond.')).toBeInTheDocument();
    await userEvent.upload(
      within(modal).getByLabelText('Indemnity bond'),
      new File(['x'], 'bond.pdf', { type: 'application/pdf' }),
    );
    await within(modal).findByText('Attached: bond.pdf');
    await userEvent.click(within(modal).getByRole('button', { name: 'Ask for approval' }));
    await waitFor(() =>
      expect(api.last('POST', '/share-certificates/71/duplicate')?.body).toEqual({
        reason: 'LOST',
        indemnityFileId: 55,
      }),
    );
    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/admin/registers/share-certificates/74'));

    await userEvent.click(screen.getByRole('button', { name: 'Cancel certificate' }));
    const confirm = await screen.findByRole('dialog', { name: 'Cancel SHR/000014' });
    await userEvent.type(within(confirm).getByRole('textbox'), 'Shares surrendered');
    await userEvent.click(within(confirm).getByRole('button', { name: 'Ask to cancel' }));
    await waitFor(() =>
      expect(api.last('POST', '/share-certificates/71/cancel')?.body).toEqual({
        version: 1,
        reason: 'Shares surrendered',
      }),
    );
    expect(await screen.findByText(/Waiting for approval to cancel/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Issue duplicate' })).toBeNull();
  });

  it('shows a second duplicate refusal and hides the PDF on Starter', async () => {
    signInAs(DOCUMENTS_ADMIN, DOCUMENTS_STARTER);
    mockApi({
      'GET /share-certificates/71': ok(shareDetailRaw()),
      'POST /share-certificates/71/duplicate': err(409, 'DUPLICATE_ALREADY_PENDING'),
    });
    wrap(<ShareCertificateScreen certificateId={71} />);
    await screen.findByRole('heading', { level: 1, name: 'SHR/000014' });
    expect(screen.queryByRole('button', { name: 'Download PDF' })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Issue duplicate' }));
    const modal = await screen.findByRole('dialog', { name: 'Issue a duplicate' });
    await userEvent.selectOptions(within(modal).getByLabelText(/Reason/), 'DAMAGED');
    await userEvent.click(within(modal).getByRole('button', { name: 'Ask for approval' }));
    expect(
      await within(modal).findByText('A duplicate is already waiting for approval.'),
    ).toBeInTheDocument();
  });

  it('shows the chain of a superseded certificate', async () => {
    mockApi({
      'GET /share-certificates/71': ok(
        shareDetailRaw({
          status: 'SUPERSEDED',
          supersededBy: { id: 74, certificateNo: 'SHR/000020' },
          supersededOn: '2026-12-01',
        }),
      ),
    });
    wrap(<ShareCertificateScreen certificateId={71} />);
    expect(await screen.findByRole('link', { name: 'SHR/000020' })).toHaveAttribute(
      'href',
      '/admin/registers/share-certificates/74',
    );
    expect(screen.queryByRole('button', { name: 'Issue duplicate' })).toBeNull();
  });
});
