import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '@/components/ui/Toast';
import { err, mockApi, navigationMock, ok, resetAll } from '@/test/helpers';
import { signInAs } from '@/test/residentsHelpers';
import { DOCUMENTS_FAMILY, DOCUMENTS_STARTER, pageOf, residentDocumentRaw } from '@/test/documentsFixtures';
import { SocietyDocumentsScreen, societyDocumentsQuery } from './SocietyDocumentsScreen';

vi.mock('next/navigation', () => navigationMock());
vi.setConfig({ testTimeout: 30000 });
beforeEach(() => {
  resetAll();
  signInAs(DOCUMENTS_FAMILY, DOCUMENTS_STARTER);
});

const wrap = () =>
  render(
    <ToastProvider>
      <SocietyDocumentsScreen />
    </ToastProvider>,
  );
const docs = [
  residentDocumentRaw(),
  residentDocumentRaw({
    id: 405,
    title: 'Water cut notice',
    category: 'NOTICE',
    folderId: 18,
    folderName: 'Notices',
    versionDate: '2026-11-30',
  }),
  residentDocumentRaw({
    id: 406,
    title: 'Audit report 2025-26',
    category: 'AUDIT_REPORT',
    financialYear: '2025-26',
    folderId: 18,
    folderName: 'Notices',
  }),
];

describe('Society documents (resident)', () => {
  it('builds the query', () => {
    expect(societyDocumentsQuery(' a ', 1)).toEqual({ q: undefined, page: 1, limit: 50 });
    expect(societyDocumentsQuery('bye', 2)).toEqual({ q: 'bye', page: 2, limit: 50 });
  });

  it('groups by folder, searches and downloads the current version', async () => {
    const open = vi.spyOn(window, 'open').mockImplementation(() => null);
    const api = mockApi({
      'GET /me/society-documents': ok(docs, 'OK', pageOf(3)),
      'GET /me/society-documents/405/download-url': ok({
        url: 'https://files.test/notice.pdf',
        expiresAt: null,
      }),
    });
    wrap();
    const notices = await screen.findByRole('list', { name: 'Notices' });
    expect(within(notices).getByText('Water cut notice')).toBeInTheDocument();
    expect(within(notices).getByText(/Audit report · 2025-26/)).toBeInTheDocument();
    expect(screen.getByRole('list', { name: 'Bye-laws' })).toBeInTheDocument();
    // Folders in name order.
    expect(screen.getAllByRole('list').map(l => l.getAttribute('aria-label'))).toEqual([
      'Bye-laws',
      'Notices',
    ]);
    await userEvent.click(screen.getByRole('button', { name: 'Download Water cut notice' }));
    await waitFor(() =>
      expect(open).toHaveBeenCalledWith('https://files.test/notice.pdf', '_blank', 'noopener'),
    );
    await userEvent.type(screen.getByLabelText('Search'), 'wa');
    await waitFor(() => {
      const u = new URL(String(api.fn.mock.calls.at(-1)![0]));
      expect(u.pathname).toMatch(/\/me\/society-documents$/);
      expect(u.searchParams.get('q')).toBe('wa');
    });
    open.mockRestore();
  });

  it('shows the empty state, the error with its reference and a failed download', async () => {
    mockApi({
      'GET /me/society-documents': [ok([], 'OK', pageOf(0))],
    });
    const { unmount } = wrap();
    expect(await screen.findByText('No documents yet')).toBeInTheDocument();
    unmount();
    mockApi({
      'GET /me/society-documents': ok([residentDocumentRaw()], 'OK', pageOf(1)),
      'GET /me/society-documents/401/download-url': err(404, 'DOCUMENT_NOT_FOUND'),
    });
    wrap();
    await userEvent.click(await screen.findByRole('button', { name: /Download Bye-laws/ }));
    expect(await screen.findByText('This document does not exist or you cannot see it.')).toBeInTheDocument();
  });

  it('shows the error state with the request id', async () => {
    mockApi({ 'GET /me/society-documents': err(500, 'INTERNAL') });
    wrap();
    expect(await screen.findByText(/req_test/)).toBeInTheDocument();
  });
});
