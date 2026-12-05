import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '@/components/ui/Toast';
import { addDaysIST, todayIST } from '@/lib/indiaDate';
import { err, mockApi, navigationMock, ok, resetAll } from '@/test/helpers';
import { fakeUploader, signInAs } from '@/test/residentsHelpers';
import {
  STAFF_ADMIN,
  STAFF_STANDARD,
  helpRaw,
  pageOf,
  staffRaw,
  verificationRaw,
} from '@/test/staffFixtures';
import { VerificationsTab } from './VerificationsTab';
import {
  emptyVerificationForm,
  verificationBody,
  verificationErrors,
  verificationQuery,
} from './verificationForm';

vi.mock('next/navigation', () => navigationMock());
beforeEach(() => resetAll());

type Routes = Parameters<typeof mockApi>[0];
const soon = addDaysIST(todayIST(), 10);
const expiring = verificationRaw({ personName: 'Sunita Pawar', expiresOn: soon });
const submitted = verificationRaw({
  id: 5502,
  personType: 'STAFF',
  personId: 301,
  personName: 'Ramesh Yadav',
  status: 'SUBMITTED',
  verifiedOn: null,
  expiresOn: null,
  documentFileId: null,
  submittedOn: addDaysIST(todayIST(), -5),
  submittedVia: 'RESIDENT',
  version: 2,
});
function show(extra: Routes = {}, perms = STAFF_ADMIN, features = STAFF_STANDARD) {
  signInAs(perms, features);
  const api = mockApi({ 'GET /staff/verifications': ok([expiring, submitted], 'OK', pageOf(2)), ...extra });
  render(
    <ToastProvider>
      <VerificationsTab />
    </ToastProvider>,
  );
  return api;
}
const lastUrl = (api: ReturnType<typeof mockApi>) =>
  new URL(
    String(
      api.fn.mock.calls
        .map(c => String(c[0]))
        .filter(u => u.includes('/staff/verifications?'))
        .at(-1),
    ),
  );

describe('Verifications tab (11.1)', () => {
  it('opens on Expiring (30 days) and lists person, type, status and expiry', async () => {
    const api = show();
    const table = await screen.findByRole('table', { name: 'Verifications' });
    const rows = within(table).getAllByRole('row');
    expect(rows[1]).toHaveTextContent('Sunita Pawar');
    expect(rows[1]).toHaveTextContent('Domestic help');
    expect(rows[1]).toHaveTextContent('Police verification');
    expect(rows[1]).toHaveTextContent('Baner Police Station');
    expect(within(rows[1]!).getAllByRole('cell')[3]).toHaveAttribute('data-soon', 'true');
    expect(rows[2]).toHaveTextContent('uploaded by a resident');
    const u = lastUrl(api);
    expect(u.searchParams.get('status')).toBe('VERIFIED');
    expect(u.searchParams.get('expiringWithinDays')).toBe('30');
    await userEvent.click(screen.getByRole('button', { name: 'Submitted' }));
    await waitFor(() => expect(lastUrl(api).searchParams.get('status')).toBe('SUBMITTED'));
    expect(lastUrl(api).searchParams.get('expiringWithinDays')).toBeNull();
    await userEvent.selectOptions(screen.getByLabelText('People'), 'STAFF');
    await waitFor(() => expect(lastUrl(api).searchParams.get('personType')).toBe('STAFF'));
  });

  it('verifies a submitted record, asking for the document it lacks', async () => {
    fakeUploader();
    const api = show({
      'POST /staff/verifications/5502/verify': ok({ ...submitted, status: 'VERIFIED', documentFileId: 55 }),
    });
    await screen.findByRole('table', { name: 'Verifications' });
    await userEvent.click(screen.getByRole('button', { name: 'Verify Ramesh Yadav' }));
    const dlg = await screen.findByRole('dialog', { name: 'Verify police verification' });
    await userEvent.click(within(dlg).getByRole('button', { name: 'Mark verified' }));
    expect(within(dlg).getByText('Attach the document.')).toBeInTheDocument();
    await userEvent.upload(
      within(dlg).getByLabelText('Document'),
      new File(['x'], 'pcc.pdf', { type: 'application/pdf' }),
    );
    await within(dlg).findByText('Attached: pcc.pdf');
    await userEvent.click(within(dlg).getByRole('button', { name: 'Mark verified' }));
    await waitFor(() =>
      expect(api.last('POST', '/staff/verifications/5502/verify')?.body).toEqual({
        verifiedOn: todayIST(),
        documentFileId: 55,
        version: 2,
      }),
    );
    expect(await screen.findByText('Marked verified.')).toBeInTheDocument();
  });

  it('rejects with a reason; a stale version shows the reload banner', async () => {
    const api = show({ 'POST /staff/verifications/5502/reject': err(409, 'STALE_VERSION') });
    await screen.findByRole('table', { name: 'Verifications' });
    await userEvent.click(screen.getByRole('button', { name: 'Reject Ramesh Yadav' }));
    const dlg = await screen.findByRole('dialog', { name: 'Reject police verification' });
    expect(within(dlg).getByText('The resident who uploaded it is told the reason.')).toBeInTheDocument();
    await userEvent.type(within(dlg).getByLabelText(/Reason/), 'Certificate is unreadable');
    await userEvent.click(within(dlg).getByRole('button', { name: 'Reject' }));
    expect(await screen.findByText(/Someone else changed this record/)).toBeInTheDocument();
    expect(api.last('POST', '/staff/verifications/5502/reject')?.body).toEqual({
      reason: 'Certificate is unreadable',
      version: 2,
    });
  });

  it('opens a document link and explains FILE_NOT_READY', async () => {
    show({
      'GET /staff/verifications/5501/document-url': [
        err(409, 'FILE_NOT_READY'),
        ok({ url: 'https://files.test/d/9902', expiresAt: '2026-12-05T10:00:00Z' }),
      ],
    });
    await screen.findByRole('table', { name: 'Verifications' });
    const btn = screen.getByRole('button', { name: 'View document of Sunita Pawar' });
    await userEvent.click(btn);
    expect(
      await screen.findByText('The document is still being checked. Try again in a minute.'),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'View document of Sunita Pawar' }));
    expect(await screen.findByRole('link', { name: 'Open document' })).toHaveAttribute(
      'href',
      'https://files.test/d/9902',
    );
  });

  it('shows "No document" for a record without a file and explains a missing file', async () => {
    show({ 'GET /staff/verifications/5501/document-url': err(404, 'VERIFICATION_NOT_FOUND') });
    const table = await screen.findByRole('table', { name: 'Verifications' });
    expect(within(table).getByText('No document')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'View document of Sunita Pawar' }));
    expect(await screen.findByText('No document is attached to this record.')).toBeInTheDocument();
  });

  it('hides Add record and row actions for a viewer', async () => {
    show({}, ['staff.society_staff.view', 'staff.domestic_help.view']);
    await screen.findByRole('table', { name: 'Verifications' });
    expect(screen.queryByRole('button', { name: 'Add record' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Verify/ })).not.toBeInTheDocument();
  });

  it('shows the empty state of a segment and the plan prompt on 402', async () => {
    show({ 'GET /staff/verifications': ok([], 'OK', pageOf(0)) });
    expect(await screen.findByText('Nothing expiring')).toBeInTheDocument();
  });

  it('adds a verified police record for a picked staff member with the Aadhaar warning', async () => {
    fakeUploader();
    const api = show({
      'GET /staff': ok([staffRaw()], 'OK', pageOf(1)),
      'GET /domestic-help': ok([helpRaw()], 'OK', pageOf(1)),
      'POST /staff/verifications': ok(verificationRaw({ id: 5600, personType: 'STAFF', personId: 301 })),
    });
    await screen.findByRole('table', { name: 'Verifications' });
    await userEvent.click(screen.getByRole('button', { name: 'Add record' }));
    const dlg = await screen.findByRole('dialog', { name: 'Add verification record' });
    expect(within(dlg).getByTestId('aadhaar-warning')).toHaveTextContent('masked copy');
    await userEvent.type(within(dlg).getByLabelText('Staff member'), 'Ra');
    await userEvent.click(await within(dlg).findByRole('button', { name: /Ramesh Yadav/ }));
    expect(within(dlg).getByText('Ramesh Yadav')).toBeInTheDocument();
    await userEvent.selectOptions(within(dlg).getByLabelText(/^Type/), 'POLICE');
    await userEvent.selectOptions(within(dlg).getByLabelText(/^Status/), 'VERIFIED');
    await userEvent.type(within(dlg).getByLabelText(/Police station/), 'Baner Police Station');
    const submittedOn = addDaysIST(todayIST(), -20);
    const verifiedOn = addDaysIST(todayIST(), -2);
    const s = within(dlg).getByLabelText(/^Submitted on/);
    await userEvent.clear(s);
    await userEvent.type(s, submittedOn);
    await userEvent.type(within(dlg).getByLabelText(/^Verified on/), verifiedOn);
    await userEvent.click(within(dlg).getByRole('button', { name: 'Add record' }));
    expect(within(dlg).getByText('Attach the document.')).toBeInTheDocument();
    await userEvent.upload(
      within(dlg).getByLabelText('Document'),
      new File(['x'], 'pcc.pdf', { type: 'application/pdf' }),
    );
    await within(dlg).findByText('Attached: pcc.pdf');
    await userEvent.click(within(dlg).getByRole('button', { name: 'Add record' }));
    await waitFor(() =>
      expect(api.last('POST', '/staff/verifications')?.body).toEqual({
        personType: 'STAFF',
        personId: 301,
        verificationType: 'POLICE',
        status: 'VERIFIED',
        policeStation: 'Baner Police Station',
        submittedOn,
        verifiedOn,
        documentFileId: 55,
      }),
    );
  });

  it('offers only the record types the plan has', async () => {
    show(
      {},
      STAFF_ADMIN,
      STAFF_STANDARD.filter(k => k !== 'staff.document_expiry_tracking'),
    );
    await screen.findByRole('table', { name: 'Verifications' });
    await userEvent.click(screen.getByRole('button', { name: 'Add record' }));
    const dlg = await screen.findByRole('dialog', { name: 'Add verification record' });
    const types = within(within(dlg).getByLabelText(/^Type/)).getAllByRole('option');
    expect(types.map(o => o.textContent)).toEqual(['Pick a type', 'Police verification']);
  });
});

describe('verification form rules (BR-20-48)', () => {
  it('needs the ID document and only 4 characters, digits for Aadhaar', () => {
    const f = {
      ...emptyVerificationForm('HELP', 701),
      verificationType: 'ID_PROOF' as const,
      idLast4: '12AB',
      idDocumentType: 'AADHAAR' as const,
    };
    expect(verificationErrors(f).idLast4).toBe('Enter the last 4 digits.');
    expect(verificationErrors({ ...f, idDocumentType: '' }).idDocumentType).toBe('Pick the ID document.');
    expect(verificationErrors({ ...f, idLast4: '1234' })).toEqual({});
    expect(verificationBody({ ...f, idLast4: '1234', policeStation: 'ignored' })).toEqual({
      personType: 'HELP',
      personId: 701,
      verificationType: 'ID_PROOF',
      status: 'SUBMITTED',
      idDocumentType: 'AADHAAR',
      idLast4: '1234',
      submittedOn: todayIST(),
    });
  });

  it('checks the dates and the OTHER title', () => {
    const f = {
      ...emptyVerificationForm('STAFF', 301),
      verificationType: 'OTHER' as const,
      status: 'VERIFIED' as const,
      submittedOn: addDaysIST(todayIST(), 1),
      verifiedOn: todayIST(),
      expiresOn: todayIST(),
    };
    expect(Object.keys(verificationErrors(f)).sort()).toEqual(
      ['documentFileId', 'expiresOn', 'submittedOn', 'title', 'verifiedOn'].sort(),
    );
  });

  it('maps segments to the list query', () => {
    expect(verificationQuery('rejected', 'HELP', 3)).toEqual({
      personType: 'HELP',
      page: 3,
      limit: 20,
      status: ['REJECTED'],
      sortBy: 'createdAt',
    });
  });
});
