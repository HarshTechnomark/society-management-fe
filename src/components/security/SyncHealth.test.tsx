import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GATE_FEATURES } from '@/test/gateFixtures';
import { err, mockApi, navigationMock, ok, resetAll, search } from '@/test/helpers';
import { signInAs } from '@/test/residentsHelpers';
import { ToastProvider } from '@/components/ui/Toast';
import { SecurityScreen } from './SecurityScreen';

vi.mock('next/navigation', () => navigationMock());
beforeEach(resetAll);

const VIEW = ['security.guards.view'];
const EDIT = ['security.guards.view', 'security.guards.edit'];
const wrap = (query: string) => {
  search.current = new URLSearchParams(query);
  return render(
    <ToastProvider>
      <SecurityScreen />
    </ToastProvider>,
  );
};
const queryOf = (api: ReturnType<typeof mockApi>, path: string) => {
  const urls = api.fn.mock.calls
    .map(c => new URL(String(c[0])))
    .filter(u => u.pathname.replace(/^\/api\/v1/, '') === path);
  return urls[urls.length - 1]?.searchParams;
};

const row = (id: number, over: object = {}) => ({
  id,
  deviceId: 14,
  deviceName: 'Main Gate tablet',
  clientBatchId: `b-${id}`,
  status: 'PARTIAL',
  attemptCount: 1,
  appVersion: '1.4.0',
  eventCount: 3,
  appliedCount: 1,
  duplicateCount: 0,
  conflictCount: 1,
  rejectedCount: 1,
  oldestEventAt: '2026-12-16T03:00:00.000Z',
  newestEventAt: '2026-12-16T04:00:00.000Z',
  receivedAt: '2026-12-16T05:42:10.120Z',
  completedAt: '2026-12-16T05:42:10.480Z',
  recoveredFromQuarantine: false,
  senderName: 'Pradeep Singh',
  ...over,
});
const list = (items: object[], devices: object[] = []) =>
  ok(
    {
      items,
      summary: { batches: items.length, events: 3, rejected: 1, conflicts: 1, oldestPendingAgeHours: 4.5 },
      devices,
    },
    'OK',
    { pagination: { page: 1, limit: 20, total: items.length, totalPages: 1 } },
  );
const device = (over: object = {}) => ({
  deviceId: 14,
  deviceName: 'Main Gate tablet',
  appVersion: '1.4.0',
  lastSeenAt: '2026-12-16T05:30:00.000Z',
  pendingQueueSize: 0,
  lastBatchAt: '2026-12-16T05:42:10.120Z',
  lastSyncedAt: '2026-12-16T05:42:10.120Z',
  notSynced: false,
  ...over,
});

describe('Security › Sync health (27.7)', () => {
  it('deep link opens the drawer; table, tiles, devices and the not-synced banner; filters go to the query', async () => {
    signInAs(VIEW, GATE_FEATURES);
    const api = mockApi({
      'GET /security/sync-batches': list(
        [row(318)],
        [
          device(),
          device({ deviceId: 15, deviceName: 'Back Gate phone', lastSyncedAt: null, notSynced: true }),
        ],
      ),
      'GET /security/sync-batches/318': ok({
        ...row(318),
        schemaVersion: 1,
        firstSeq: 41,
        lastSeq: 43,
        deviceSentAt: '2026-12-16T05:42:09.000Z',
        clockOffsetMs: -120000,
        processingStartedAt: '2026-12-16T05:42:10.200Z',
        resultSummary: [
          {
            i: 0,
            clientEventId: 'c1',
            type: 'VISITOR_ENTRY_CREATE',
            status: 'APPLIED',
            entityType: 'visitor_entry',
            entityId: 9001,
            code: null,
          },
          {
            i: 1,
            clientEventId: 'c2',
            type: 'PASS_ADMIT',
            status: 'REJECTED',
            entityType: null,
            entityId: null,
            code: 'PASS_EXPIRED',
          },
        ],
      }),
    });
    wrap('tab=sync&batchId=318');
    const drawer = await screen.findByTestId('sync-batch-drawer');
    expect(drawer).toHaveTextContent('Pradeep Singh');
    expect(drawer).toHaveTextContent('120 s behind');
    const results = within(drawer).getAllByTestId('sync-result-row');
    expect(results[1]).toHaveTextContent('Pass entry');
    expect(results[1]).toHaveTextContent('PASS_EXPIRED');
    expect(screen.getByTestId('sync-not-synced')).toHaveTextContent(
      'Back Gate phone has not synced for more than 24 hours (last synced: never).',
    );
    expect(screen.getByTestId('sync-not-synced')).not.toHaveTextContent('Main Gate tablet');
    expect(screen.getByTestId('sync-summary')).toHaveTextContent('4.5');
    expect(screen.getAllByTestId('sync-device-row')).toHaveLength(2);
    expect(screen.getAllByTestId('sync-batch-row')[0]).toHaveTextContent('Main Gate tablet');

    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByTestId('sync-batch-drawer')).not.toBeInTheDocument());
    await userEvent.selectOptions(screen.getByLabelText('Status'), 'FAILED');
    await userEvent.click(screen.getByLabelText('Only batches with rejected events'));
    await userEvent.selectOptions(screen.getByLabelText('Sort by'), 'rejectedCount');
    await waitFor(() => {
      const q = queryOf(api, '/security/sync-batches')!;
      expect(q.get('status')).toBe('FAILED');
      expect(q.get('hasRejected')).toBe('true');
      expect(q.get('sortBy')).toBe('rejectedCount');
    });
  });

  it('a range over 90 days is refused before the call; empty list shows the empty state', async () => {
    signInAs(VIEW, GATE_FEATURES);
    const api = mockApi({ 'GET /security/sync-batches': list([]) });
    wrap('tab=sync');
    expect(await screen.findByText('No sync batches')).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText('From'), '2026-01-01');
    await userEvent.type(screen.getByLabelText('To'), '2026-12-01');
    expect(await screen.findByText('Choose at most 90 days.')).toBeInTheDocument();
    expect(queryOf(api, '/security/sync-batches')!.get('from')).toBeNull();
  });
});

describe('Security › Console settings (27.7)', () => {
  const setting = (key: string, value: unknown, version = 0) => ({
    key,
    namespace: 'console',
    type: 'INT',
    value,
    default: value,
    isDefault: true,
    version,
    canEdit: true,
    requiresStepUp: false,
    requiresReason: false,
    editVia: 'SETTINGS',
  });
  const rows = (v = 0) => ({
    items: [
      setting('console.idleLockSeconds', 120, v),
      setting('console.offlineMaxHours', 72, v),
      setting('console.requireFullscreen', true, v),
      setting('console.emergencyContacts', [{ label: 'Society office', number: '02012345678' }], v),
    ],
  });

  it('saves only changed keys with versions; 400 marks the field; 409 asks to reload', async () => {
    signInAs(EDIT, GATE_FEATURES);
    const api = mockApi({
      'GET /society/settings': ok(rows()),
      'PATCH /society/settings': [
        err(400, 'SETTING_VALUE_INVALID', [
          { field: 'console.idleLockSeconds', message: 'Must be 900 or less' },
        ]),
        err(409, 'STALE_VERSION'),
        ok(rows(1)),
      ],
    });
    wrap('tab=console');
    const idle = await screen.findByLabelText('Lock the screen after (seconds without a touch)');
    await userEvent.clear(idle);
    await userEvent.type(idle, '300');
    await userEvent.click(screen.getByRole('button', { name: 'Add contact' }));
    await userEvent.type(screen.getByLabelText('Contact 2 name'), 'Police');
    await userEvent.type(screen.getByLabelText('Contact 2 number'), '100');
    await userEvent.click(screen.getByRole('button', { name: 'Save settings' }));
    expect(await screen.findByText('Must be 900 or less')).toBeInTheDocument();
    expect(api.last('PATCH', '/society/settings')?.body).toEqual({
      changes: [
        { key: 'console.idleLockSeconds', value: 300, version: 0 },
        {
          key: 'console.emergencyContacts',
          value: [
            { label: 'Society office', number: '02012345678' },
            { label: 'Police', number: '100' },
          ],
          version: 0,
        },
      ],
    });
    await userEvent.click(screen.getByRole('button', { name: 'Save settings' }));
    expect(await screen.findByText(/Someone else changed these settings/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Save settings' }));
    await waitFor(() => expect(api.calls.filter(c => c.method === 'PATCH')).toHaveLength(3));
  });

  it('checks ranges before sending; view-only without security.guards.edit', async () => {
    signInAs(EDIT, GATE_FEATURES);
    const api = mockApi({ 'GET /society/settings': ok(rows()) });
    const first = wrap('tab=console');
    const off = await screen.findByLabelText('Work offline for up to (hours)');
    await userEvent.clear(off);
    await userEvent.type(off, '96');
    await userEvent.click(screen.getByRole('button', { name: 'Save settings' }));
    expect(await screen.findByText('Enter 12 to 72 hours.')).toBeInTheDocument();
    expect(api.calls.filter(c => c.method === 'PATCH')).toHaveLength(0);
    first.unmount();

    signInAs(VIEW, GATE_FEATURES);
    mockApi({ 'GET /society/settings': ok(rows()) });
    wrap('tab=console');
    expect(await screen.findByText(/Changing them needs the guards edit permission/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Save settings' })).not.toBeInTheDocument();
    expect(screen.getByLabelText('Lock the screen after (seconds without a touch)')).toBeDisabled();
  });
});
