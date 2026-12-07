import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '@/components/ui/Toast';
import { err, mockApi, navigationMock, ok, resetAll, router, search } from '@/test/helpers';
import { fakeUploader, signInAs } from '@/test/residentsHelpers';
import {
  DOCUMENTS_ADMIN,
  DOCUMENTS_PREMIUM,
  DOCUMENTS_STARTER,
  DOCUMENTS_TREASURER,
  documentDetailRaw,
  documentRaw,
  folderTreeRaw,
  pageOf,
  storageRaw,
  versionRaw,
} from '@/test/documentsFixtures';
import { LibraryScreen, libraryQuery } from './LibraryScreen';
import { documentErrors, emptyDocumentForm, readTags } from './documentForm';
import { folderErrors } from './FolderTree';

vi.mock('next/navigation', () => navigationMock());
vi.setConfig({ testTimeout: 30000 });
beforeEach(() => {
  resetAll();
  signInAs(DOCUMENTS_ADMIN, DOCUMENTS_PREMIUM);
});

const wrap = () =>
  render(
    <ToastProvider>
      <LibraryScreen />
    </ToastProvider>,
  );
const base = (over: Record<string, unknown> = {}) => ({
  'GET /document-folders': ok(folderTreeRaw()),
  'GET /documents': ok([documentRaw()], 'OK', pageOf(1)),
  'GET /documents/storage': ok(storageRaw()),
  'GET /documents/412': ok(documentDetailRaw()),
  ...over,
});
const urlOf = (api: ReturnType<typeof mockApi>, path: string) =>
  new URL(
    String(
      api.fn.mock.calls
        .map(c => c[0])
        .reverse()
        .find(u => new URL(String(u)).pathname.endsWith(path)),
    ),
  );

describe('library rules', () => {
  it('builds the list query and checks the forms (BR-23-4, BR-23-5, BR-23-1)', () => {
    const f = {
      folderId: 12,
      q: 'p',
      category: '' as const,
      status: 'ACTIVE' as const,
      expiringInDays: 30,
      page: 2,
    };
    expect(libraryQuery(f, { search: true, expiry: true })).toEqual({
      folderId: 12,
      q: undefined,
      category: undefined,
      status: undefined,
      expiringInDays: 30,
      page: 2,
      limit: 20,
      sortBy: 'validUntil',
      sortOrder: 'asc',
    });
    const q = libraryQuery({ ...f, q: 'policy', status: 'ARCHIVED' }, { search: true, expiry: false });
    expect(q).toMatchObject({
      q: 'policy',
      status: 'ARCHIVED',
      expiringInDays: undefined,
      sortBy: 'createdAt',
    });
    expect(readTags('Insurance, fire , FIRE, b@d')).toEqual({ tags: ['insurance', 'fire'], bad: ['b@d'] });
    const form = {
      ...emptyDocumentForm(null),
      title: 'x',
      category: 'AUDIT_REPORT' as const,
      financialYear: '2025-27',
    };
    expect(documentErrors(form, { expiry: true, fileId: null })).toEqual({
      folderId: 'Choose a folder.',
      fileId: 'Attach the file.',
      title: 'Enter a title of 2 to 200 characters.',
      financialYear: 'Use a financial year like 2025-26.',
    });
    const ins = { ...emptyDocumentForm(12), title: 'Policy', category: 'INSURANCE' as const };
    expect(documentErrors(ins, { expiry: true, fileId: 5, today: '2026-12-07' })).toEqual({
      validFrom: 'Enter the date it is valid from.',
      validUntil: 'Enter the date it is valid until.',
    });
    expect(documentErrors(ins, { expiry: false, fileId: 5 })).toEqual({});
    expect(
      documentErrors(
        { ...ins, validFrom: '2027-01-01', validUntil: '2026-01-01' },
        { expiry: true, fileId: 5, today: '2026-12-07' },
      ),
    ).toEqual({ validUntil: 'Valid until cannot be before valid from.' });
    expect(
      folderErrors({ name: 'a/b', description: '', accessMode: 'ROLES', roleKeys: [], parentId: null }),
    ).toEqual({ name: 'A folder name cannot contain / or \\.', roleKeys: 'Pick 1 to 10 roles.' });
  });
});

describe('Library screen', () => {
  it('shows the tree, the list, the storage bar and filters by folder and category', async () => {
    const api = mockApi(base());
    wrap();
    expect(await screen.findByText('Building insurance policy 2026-27')).toBeInTheDocument();
    const tree = within(screen.getByTestId('folder-column'));
    expect(await tree.findByRole('button', { name: /FY 2025-26/ })).toBeInTheDocument();
    expect(screen.getByRole('meter', { name: 'Storage used' })).toHaveAttribute('aria-valuenow', '80');
    expect(screen.getByText('Storage is nearly full.')).toBeInTheDocument();
    await userEvent.click(tree.getByRole('button', { name: /Finance/ }));
    await waitFor(() => expect(urlOf(api, '/documents').searchParams.get('folderId')).toBe('11'));
    expect(router.replace).toHaveBeenLastCalledWith('/admin/documents/library?folderId=11');
    expect(screen.getByRole('heading', { name: 'Finance' })).toBeInTheDocument();
    await userEvent.selectOptions(screen.getByLabelText('Category'), 'INSURANCE');
    await waitFor(() => expect(urlOf(api, '/documents').searchParams.get('category')).toBe('INSURANCE'));
    await userEvent.type(screen.getByLabelText('Search'), 'po');
    await waitFor(() => expect(urlOf(api, '/documents').searchParams.get('q')).toBe('po'));
  });

  it('shows the empty and error states with the request id', async () => {
    mockApi(base({ 'GET /documents': err(500, 'INTERNAL') }));
    wrap();
    expect(await screen.findByText(/req_test/)).toBeInTheDocument();
  });

  it('opens a document from ?documentId=, downloads, restores and archives with a reason', async () => {
    search.current = new URLSearchParams('documentId=412');
    const open = vi.spyOn(window, 'open').mockImplementation(() => null);
    const api = mockApi(
      base({
        'GET /documents/412/download-url': ok({ url: 'https://files.test/v2.pdf', expiresAt: null }),
        'POST /documents/412/versions/1/restore': ok(documentDetailRaw({ version: 4 })),
        'POST /documents/412/archive': ok(documentDetailRaw({ status: 'ARCHIVED' })),
      }),
    );
    wrap();
    const drawer = await screen.findByRole('dialog');
    expect(await within(drawer).findByText('Versions (2)')).toBeInTheDocument();
    await userEvent.click(within(drawer).getByRole('button', { name: 'Download' }));
    await waitFor(() => expect(open).toHaveBeenCalledWith('https://files.test/v2.pdf', '_blank', 'noopener'));
    expect(urlOf(api, '/download-url').searchParams.get('disposition')).toBe('attachment');
    await userEvent.click(within(drawer).getByRole('button', { name: 'Restore version 1' }));
    await waitFor(() =>
      expect(api.last('POST', '/documents/412/versions/1/restore')?.body).toEqual({
        version: 3,
        changeNote: 'Restored version 1',
      }),
    );
    await userEvent.click(within(drawer).getByRole('button', { name: 'Archive' }));
    const confirm = screen.getByRole('dialog', { name: 'Archive this document' });
    await userEvent.type(within(confirm).getByRole('textbox'), 'Superseded by the new policy');
    await userEvent.click(within(confirm).getByRole('button', { name: 'Archive' }));
    await waitFor(() =>
      expect(api.last('POST', '/documents/412/archive')?.body).toEqual({
        version: 3,
        reason: 'Superseded by the new policy',
      }),
    );
    open.mockRestore();
  });

  it('shows an open-start validity, one restore line and the server message of a lost file', async () => {
    search.current = new URLSearchParams('documentId=412');
    mockApi(
      base({
        'GET /documents/412': ok(
          documentDetailRaw({
            validFrom: null,
            validUntil: '2027-06-05',
            versionCount: 3,
            versions: [
              versionRaw({ versionNo: 1, fileId: 9001, isCurrent: false, changeNote: null }),
              versionRaw({ isCurrent: false }),
              versionRaw({
                versionNo: 3,
                fileId: 9003,
                restoredFromVersionNo: 1,
                changeNote: 'Restored version 1',
              }),
            ],
          }),
        ),
        'GET /documents/412/download-url': err(
          404,
          'FILE_NOT_FOUND',
          undefined,
          'This file was kept in memory and is gone after a restart.',
        ),
      }),
    );
    wrap();
    const drawer = await screen.findByRole('dialog');
    expect(await within(drawer).findByText('Until 5 Jun 2027')).toBeInTheDocument();
    expect(within(drawer).getByText('Restored from version 1')).toBeInTheDocument();
    expect(within(drawer).queryByText('Restored version 1')).toBeNull();
    await userEvent.click(within(drawer).getByRole('button', { name: 'Download' }));
    expect(
      await within(drawer).findByText('This file was kept in memory and is gone after a restart.'),
    ).toBeInTheDocument();
  });

  it('sets a legal hold, shows the access log and a stale banner', async () => {
    search.current = new URLSearchParams('documentId=412');
    const api = mockApi(
      base({
        'POST /documents/412/legal-hold': err(409, 'STALE_VERSION'),
        'GET /documents/412/access-log': ok(
          [
            {
              at: '2026-12-01T05:30:00.000Z',
              userId: 7,
              userName: 'Meera Shah',
              viewerClass: 'STAFF',
              versionNo: 2,
            },
          ],
          'OK',
          pageOf(1),
        ),
      }),
    );
    wrap();
    const drawer = await screen.findByRole('dialog');
    await userEvent.click(await within(drawer).findByRole('button', { name: 'Show' }));
    expect(await within(drawer).findByText('Meera Shah', { exact: false, selector: 'li span' })).toBeTruthy();
    await userEvent.click(within(drawer).getByRole('button', { name: 'Legal hold' }));
    const confirm = screen.getByRole('dialog', { name: 'Put a legal hold on this document' });
    await userEvent.type(within(confirm).getByRole('textbox'), 'Court case 14 of 2026');
    await userEvent.click(within(confirm).getByRole('button', { name: 'Put on hold' }));
    await waitFor(() =>
      expect(api.last('POST', '/documents/412/legal-hold')?.body).toEqual({
        reason: 'Court case 14 of 2026',
      }),
    );
    expect(await within(drawer).findByText(/Someone else changed this/)).toBeInTheDocument();
  });

  it('uploads a document with its metadata (POST /documents, Idem)', async () => {
    fakeUploader();
    const api = mockApi(
      base({
        'POST /documents': ok(documentDetailRaw({ id: 413, title: 'Lift licence' }), 'Created'),
        'GET /documents/413': ok(documentDetailRaw({ id: 413, title: 'Lift licence' })),
      }),
    );
    wrap();
    await screen.findByText('Building insurance policy 2026-27');
    await userEvent.click(screen.getByRole('button', { name: 'Upload' }));
    const drawer = screen.getByRole('dialog', { name: 'Upload a document' });
    const d = within(drawer);
    await userEvent.click(d.getByRole('button', { name: 'Upload' }));
    expect(d.getByText('Attach the file.')).toBeInTheDocument();
    await userEvent.upload(
      d.getByLabelText('File'),
      new File(['x'], 'lift.pdf', { type: 'application/pdf' }),
    );
    await d.findByText('Attached: lift.pdf');
    await userEvent.selectOptions(d.getByLabelText(/^Folder/), '12');
    await userEvent.type(d.getByLabelText(/^Title/), 'Lift licence');
    await userEvent.selectOptions(d.getByLabelText(/^Category/), 'LICENCE');
    await userEvent.type(d.getByLabelText(/^Tags/), 'Lift, safety');
    await userEvent.type(d.getByLabelText(/^Valid from/), '2026-04-01');
    await userEvent.type(d.getByLabelText(/^Valid until/), '2027-03-31');
    await userEvent.click(d.getByRole('button', { name: 'Upload' }));
    await waitFor(() =>
      expect(api.last('POST', '/documents')?.body).toEqual({
        folderId: 12,
        title: 'Lift licence',
        category: 'LICENCE',
        tags: ['lift', 'safety'],
        validFrom: '2026-04-01',
        validUntil: '2027-03-31',
        fileId: 55,
      }),
    );
    const init = api.fn.mock.calls.find(c => (c[1] as RequestInit)?.method === 'POST')![1] as RequestInit;
    expect(new Headers(init.headers as HeadersInit).get('Idempotency-Key')).toBeTruthy();
    expect(router.replace).toHaveBeenLastCalledWith('/admin/documents/library?documentId=413');
  });

  it('creates a subfolder and asks for a reason before a folder hold', async () => {
    const api = mockApi(
      base({
        'POST /document-folders': ok({ id: 30, name: 'Claims', parentId: 12, children: [] }),
        'POST /document-folders/12/legal-hold': ok({ id: 12, legalHold: true }),
      }),
    );
    search.current = new URLSearchParams('folderId=12');
    wrap();
    expect(await screen.findByRole('heading', { name: 'Insurance' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'New subfolder' }));
    const dlg = screen.getByRole('dialog', { name: 'New folder in Insurance' });
    await userEvent.type(within(dlg).getByLabelText(/^Name/), 'Claims');
    await userEvent.click(within(dlg).getByRole('button', { name: 'Create folder' }));
    await waitFor(() =>
      expect(api.last('POST', '/document-folders')?.body).toEqual({
        parentId: 12,
        name: 'Claims',
        accessMode: 'COMMITTEE_ONLY',
      }),
    );
    await userEvent.click(screen.getByRole('button', { name: 'Legal hold' }));
    const hold = screen.getByRole('dialog', { name: 'Put a legal hold on Insurance' });
    await userEvent.type(within(hold).getByRole('textbox'), 'short');
    await userEvent.click(within(hold).getByRole('button', { name: 'Put on hold' }));
    expect(within(hold).getByText('Enter at least 10 characters.')).toBeInTheDocument();
    expect(api.last('POST', '/document-folders/12/legal-hold')).toBeUndefined();
  });

  it('shows the expiring tab from ?tab=expiring', async () => {
    search.current = new URLSearchParams('tab=expiring');
    const api = mockApi(
      base({ 'GET /documents/expiring': ok([{ ...documentRaw(), daysLeft: -3 }], 'OK', pageOf(1)) }),
    );
    wrap();
    expect(await screen.findByText('Expired 3 days ago')).toBeInTheDocument();
    expect(urlOf(api, '/documents/expiring').searchParams.get('days')).toBe('60');
    await userEvent.selectOptions(screen.getByLabelText('Show documents expiring within'), '30');
    await waitFor(() => expect(urlOf(api, '/documents/expiring').searchParams.get('days')).toBe('30'));
  });

  it('keeps Starter and view-only members to what they may do', async () => {
    signInAs(DOCUMENTS_TREASURER, DOCUMENTS_STARTER);
    const api = mockApi(base());
    wrap();
    await screen.findByText('Building insurance policy 2026-27');
    expect(screen.getByRole('button', { name: 'Upload' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'New folder' })).toBeNull();
    expect(screen.queryByRole('tab', { name: 'Expiring' })).toBeNull();
    expect(screen.queryByRole('meter')).toBeNull();
    expect(screen.queryByLabelText('Expiry')).toBeNull();
    expect(api.calls.some(c => c.path === '/documents/storage')).toBe(false);
  });
});
