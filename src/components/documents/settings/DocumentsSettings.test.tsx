import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '@/components/ui/Toast';
import { err, mockApi, navigationMock, ok, resetAll } from '@/test/helpers';
import { signInAs } from '@/test/residentsHelpers';
import { DOCUMENTS_ADMIN, DOCUMENTS_AUDITOR, DOCUMENTS_PREMIUM } from '@/test/documentsFixtures';
import {
  DocumentsSettingsScreen,
  daysList,
  escalationProblem,
  reminderDaysProblem,
} from './DocumentsSettingsScreen';

vi.mock('next/navigation', () => navigationMock());
vi.setConfig({ testTimeout: 30000 });
beforeEach(() => {
  resetAll();
  signInAs(DOCUMENTS_ADMIN, DOCUMENTS_PREMIUM);
});

const row = (key: string, type: string, value: unknown, over: Record<string, unknown> = {}) => ({
  key,
  namespace: key.split('.')[0],
  type,
  value,
  default: value,
  isDefault: true,
  version: 1,
  canEdit: true,
  requiresStepUp: false,
  requiresReason: false,
  editVia: 'SETTINGS',
  rules: {},
  ...over,
});
const NS: Record<string, ReturnType<typeof row>[]> = {
  documents: [
    row('documents.expiryReminderDays', 'JSON', [60, 30, 7]),
    row('documents.quotaWarnPercent', 'INT', 80, {
      rules: { min: 50, max: 95 },
      description: 'Warn when storage use reaches this',
    }),
  ],
  registers: [
    row('registers.sharesPerUnit', 'INT', 5),
    row('registers.shareFaceValuePaise', 'INT', 5000),
    row('registers.formLabelMembers', 'STRING', 'Form I'),
  ],
  rules: [
    row('rules.requireNoticeBeforeFine', 'BOOL', true, { requiresReason: true }),
    row('rules.appealDays', 'INT', 15, { rules: { min: 1, max: 60 } }),
  ],
  compliance: [
    row('compliance.escalateSecretaryDays', 'INT', 3, { rules: { min: 0, max: 30 } }),
    row('compliance.escalateChairmanDays', 'INT', 7, { rules: { min: 1, max: 60 } }),
  ],
};
/** `GET /society/settings?namespace=…` answers that namespace's rows; other calls go to `extra`. */
function mockSettings(extra: Parameters<typeof mockApi>[0] = {}) {
  const api = mockApi(extra);
  const base = api.fn.getMockImplementation()!;
  api.fn.mockImplementation(async (url: string, init?: RequestInit) => {
    const u = new URL(url);
    if ((init?.method ?? 'GET') === 'GET' && u.pathname.endsWith('/society/settings')) {
      const ns = u.searchParams.get('namespace') ?? '';
      api.calls.push({ method: 'GET', path: `/society/settings?namespace=${ns}`, body: undefined });
      return {
        ok: true,
        status: 200,
        headers: new Headers(),
        json: async () => ({ success: true, data: NS[ns] ?? [], message: 'OK' }),
      } as unknown as Response;
    }
    return base(url, init);
  });
  return api;
}
const wrap = () =>
  render(
    <ToastProvider>
      <DocumentsSettingsScreen />
    </ToastProvider>,
  );

describe('settings helpers', () => {
  it('reads and checks the reminder days', () => {
    expect(daysList('60, 30,7')).toEqual([60, 30, 7]);
    expect(daysList('60, soon')).toBe('60, soon');
    expect(reminderDaysProblem([60, 30, 7])).toBeNull();
    expect(reminderDaysProblem([7, 30])).toBe('Put the largest first.');
    expect(reminderDaysProblem([400])).toBe('Each value must be 1 to 365 days.');
    expect(reminderDaysProblem([1, 2, 3, 4, 5, 6])).toBe('Enter 1 to 5 whole numbers of days.');
    expect(reminderDaysProblem('soon')).toBe('Enter 1 to 5 whole numbers of days.');
  });

  it('keeps the Chairman after the Secretary (D14)', () => {
    expect(escalationProblem(3, 7)).toBeNull();
    expect(escalationProblem(7, 7)).toMatch(/more days than the Secretary/);
  });
});

describe('Documents settings', () => {
  it('loads the four namespaces in groups with plain labels', async () => {
    const api = mockSettings();
    wrap();
    expect(await screen.findByLabelText('Remind before a document expires (days)')).toHaveValue('60, 30, 7');
    for (const t of ['Documents', 'Registers', 'Rule book and fines', 'Compliance calendar'])
      expect(screen.getByRole('heading', { name: t })).toBeInTheDocument();
    expect(screen.getByText(/That is ₹50/)).toBeInTheDocument();
    expect(api.calls.filter(c => c.method === 'GET').map(c => c.path)).toEqual([
      '/society/settings?namespace=documents',
      '/society/settings?namespace=registers',
      '/society/settings?namespace=rules',
      '/society/settings?namespace=compliance',
    ]);
  });

  it('checks the cross-key rule before saving and saves the changed rows', async () => {
    const api = mockSettings({
      'PATCH /society/settings': ok([row('compliance.escalateChairmanDays', 'INT', 10, { version: 2 })]),
    });
    wrap();
    const chairman = await screen.findByLabelText('Escalate an overdue item to the Chairman after (days)');
    await userEvent.clear(chairman);
    await userEvent.type(chairman, '2');
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(await screen.findByText('Must be more days than the Secretary escalation.')).toBeInTheDocument();
    expect(api.calls.some(c => c.method === 'PATCH')).toBe(false);
    await userEvent.clear(chairman);
    await userEvent.type(chairman, '10');
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() =>
      expect(api.last('PATCH', '/society/settings')?.body).toEqual({
        changes: [{ key: 'compliance.escalateChairmanDays', value: 10, version: 1 }],
      }),
    );
    expect(await screen.findByText('Documents settings saved.')).toBeInTheDocument();
  });

  it('asks for a reason when a changed row needs one, and shows server errors', async () => {
    const api = mockSettings({
      'PATCH /society/settings': [
        err(422, 'VALIDATION_FAILED', [{ field: 'rules.appealDays', message: 'Too big: expected <=60' }]),
        ok([]),
      ],
    });
    wrap();
    await userEvent.click(
      await screen.findByRole('switch', { name: 'Send a show-cause notice before any fine' }),
    );
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.type(within(dialog).getByRole('textbox'), 'Committee resolution 12');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save changes' }));
    await waitFor(() =>
      expect(api.last('PATCH', '/society/settings')?.body).toEqual({
        changes: [{ key: 'rules.requireNoticeBeforeFine', value: false, version: 1 }],
        reason: 'Committee resolution 12',
      }),
    );
    // The field's hint and, after the 422, its error.
    expect(await screen.findAllByText('Enter a whole number from 1 to 60.')).toHaveLength(2);
  });

  it('is read-only for the auditor', async () => {
    signInAs(DOCUMENTS_AUDITOR, DOCUMENTS_PREMIUM);
    mockSettings();
    wrap();
    expect(
      await screen.findByText('You can look at these settings but not change them.'),
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Days to appeal a fine')).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Save changes' })).toBeNull();
  });

  it('hides the blocks of areas the member has no rights in and notes read-only blocks', async () => {
    // Documents edit and rules view: registers and compliance stay hidden, rules is read-only.
    signInAs(
      ['documents.documents.view', 'documents.documents.edit', 'documents.rules.view'],
      DOCUMENTS_PREMIUM,
    );
    const api = mockSettings();
    wrap();
    expect(await screen.findByLabelText('Days to appeal a fine')).toBeDisabled();
    expect(api.calls.filter(c => c.method === 'GET').map(c => c.path)).toEqual([
      '/society/settings?namespace=documents',
      '/society/settings?namespace=rules',
    ]);
    expect(screen.queryByRole('heading', { name: 'Registers' })).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Compliance calendar' })).toBeNull();
    expect(screen.getByText('You can look at these settings but not change them.')).toBeInTheDocument();
    // The description and the hint read as two sentences.
    expect(screen.getByText(/reaches this\. Enter/)).toBeInTheDocument();
  });

  it('loads only the namespaces the member may view', async () => {
    signInAs(['documents.rules.view', 'documents.rules.approve'], DOCUMENTS_PREMIUM);
    const api = mockSettings();
    wrap();
    expect(await screen.findByLabelText('Days to appeal a fine')).toBeEnabled();
    expect(api.calls.filter(c => c.method === 'GET').map(c => c.path)).toEqual([
      '/society/settings?namespace=rules',
    ]);
  });
});
