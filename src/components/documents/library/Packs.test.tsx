import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '@/components/ui/Toast';
import { err, mockApi, navigationMock, ok, resetAll, router, search } from '@/test/helpers';
import { signInAs } from '@/test/residentsHelpers';
import { DOCUMENTS_ADMIN, DOCUMENTS_PREMIUM, packRaw } from '@/test/documentsFixtures';
import { PacksScreen, packErrors, packInput, packYears } from './PacksScreen';

vi.mock('next/navigation', () => navigationMock());
vi.setConfig({ testTimeout: 30000 });
beforeEach(() => {
  resetAll();
  signInAs(DOCUMENTS_ADMIN, DOCUMENTS_PREMIUM);
});

const wrap = () =>
  render(
    <ToastProvider>
      <PacksScreen />
    </ToastProvider>,
  );

describe('Packs', () => {
  it('checks the years (BR-23-16)', () => {
    expect(packYears(2026)).toEqual([
      '2026-27',
      '2025-26',
      '2024-25',
      '2023-24',
      '2022-23',
      '2021-22',
      '2020-21',
      '2019-20',
    ]);
    expect(packErrors('AUDIT', [])).toBe('Choose at least one financial year.');
    expect(packErrors('HANDOVER', [])).toBeNull();
    expect(packErrors('HANDOVER', ['a', 'b', 'c', 'd', 'e', 'f'])).toBe('Choose at most 5 financial years.');
    expect(packInput('AUDIT', ['2025-26', '2024-25'])).toEqual({
      kind: 'AUDIT',
      financialYears: ['2024-25', '2025-26'],
    });
    expect(packInput('HANDOVER', [])).toEqual({ kind: 'HANDOVER' });
  });

  it('starts an audit pack, polls while it is prepared and offers the download', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const api = mockApi({
      'POST /documents/packs': ok(packRaw({ status: 'QUEUED', url: null, documentCount: null }), 'Queued'),
      'GET /documents/packs/31': [
        ok(packRaw({ status: 'RUNNING', url: null, documentCount: null })),
        ok(packRaw()),
      ],
    });
    wrap();
    await userEvent.click(screen.getByRole('button', { name: 'Audit' }));
    await userEvent.click(screen.getByRole('button', { name: 'Prepare audit pack' }));
    expect(screen.getByText('Choose at least one financial year.')).toBeInTheDocument();
    expect(api.calls).toHaveLength(0);
    const fy = packYears()[1];
    await userEvent.click(screen.getByLabelText(fy));
    await userEvent.click(screen.getByRole('button', { name: 'Prepare audit pack' }));
    await waitFor(() =>
      expect(api.last('POST', '/documents/packs')?.body).toEqual({ kind: 'AUDIT', financialYears: [fy] }),
    );
    expect(router.replace).toHaveBeenCalledWith('/admin/documents/packs?open=31');
    expect(await screen.findByText('Preparing')).toBeInTheDocument();
    await act(async () => {
      vi.advanceTimersByTime(3100);
    });
    expect(await screen.findByRole('button', { name: 'Download ZIP' })).toBeInTheDocument();
    expect(screen.getByText('14')).toBeInTheDocument();
    vi.useRealTimers();
  });

  it('opens a pack from ?open= and says when one is already running', async () => {
    search.current = new URLSearchParams('open=31');
    mockApi({
      'GET /documents/packs/31': ok(packRaw({ status: 'FAILED', url: null, errorCode: 'ZIP_FAILED' })),
      'POST /documents/packs': err(409, 'PACK_ALREADY_RUNNING'),
    });
    wrap();
    expect(await screen.findByText(/could not be prepared \(ZIP_FAILED\)/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Prepare handover pack' }));
    expect(
      await screen.findByText('A pack is already being prepared. Wait for it to finish.'),
    ).toBeInTheDocument();
  });

  it('keeps read-mode societies from starting packs', () => {
    signInAs(
      DOCUMENTS_ADMIN,
      DOCUMENTS_PREMIUM.filter(k => !k.endsWith('_pack')),
    );
    mockApi({});
    wrap();
    expect(screen.getByText(/new packs need the Premium plan/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Prepare/ })).toBeNull();
  });
});
