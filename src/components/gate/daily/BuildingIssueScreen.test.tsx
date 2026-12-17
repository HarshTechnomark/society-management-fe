import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/lib/apiClient';
import { mockApi, navigationMock, ok, search } from '@/test/helpers';
import { renderGate, testEngine } from '../home/testing';
import { BuildingIssueScreen } from './BuildingIssueScreen';
import { loadList } from './listCache';

vi.mock('next/navigation', () => navigationMock());

const units = [
  { id: 12, label: 'A-101', buildingId: 1, floor: 1, approverCount: 1 },
  { id: 21, label: 'B-201', buildingId: 2, floor: 2, approverCount: 1 },
];
// building ids (1, 2) and their BUILDING location node ids (901, 902) differ; building 3 has no node
const tree = {
  items: [
    {
      id: 901,
      nodeType: 'BUILDING',
      name: 'A',
      buildingId: 1,
      children: [{ id: 950, nodeType: 'FLOOR', name: 'Floor 1', buildingId: 1, children: [] }],
    },
    { id: 902, nodeType: 'BUILDING', name: 'B', buildingId: 2, children: [] },
    { id: 77, nodeType: 'AREA', name: 'Main Gate', areaType: 'GATE', children: [] },
  ],
};
const categories = [
  { id: 3, name: 'Lift', icon: null, children: [{ id: 31, name: 'Stuck', children: [] }] },
  { id: 4, name: 'Water', icon: null, children: [] },
];

describe('Building issue (F15)', () => {
  it('online: category, this gate, urgency and photo → lane B BUILDING_ISSUE with the ticket number', async () => {
    mockApi({ 'GET /gate/ticket-categories': ok(categories), 'GET /locations': ok(tree) });
    const respond = vi.fn(async () => ({ id: 1, ticketNo: 'TKT-0042', status: 'OPEN', priority: 'P2' }));
    const { engine } = renderGate(<BuildingIssueScreen />, { respond, cache: { units } });
    fireEvent.click(await screen.findByRole('button', { name: 'Lift' }));
    fireEvent.click(screen.getByRole('button', { name: 'Stuck' }));
    fireEvent.click(screen.getByRole('button', { name: /Report issue/ }));
    expect(await screen.findByText('Choose where it is, or type the 12-character code.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Main Gate/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Urgent' }));
    fireEvent.change(screen.getByLabelText(/Short note/), { target: { value: 'Lift stuck at floor 3' } });
    fireEvent.change(screen.getByTestId('gate-photo-file'), {
      target: { files: [new File(['x'], 'p.jpg', { type: 'image/jpeg' })] },
    });
    await waitFor(() => expect(engine.fake.photos.size).toBe(1));
    fireEvent.click(screen.getByRole('button', { name: /Report issue/ }));
    expect(await screen.findByTestId('gate-daily-notice')).toHaveTextContent('Issue reported as TKT-0042.');
    const item = engine.fake.items[0];
    expect(item).toMatchObject({ type: 'BUILDING_ISSUE', lane: 'B', status: 'APPLIED' });
    expect(item.payload).toEqual({
      locationNodeId: 77,
      categoryId: 3,
      subCategoryId: 31,
      urgency: 'URGENT',
      description: 'Lift stuck at floor 3',
    });
    expect((respond.mock.calls[0] as unknown[])[2]).toMatchObject({ photoLocalId: expect.any(String) });
  });

  it('offline: stored categories, a tower location, queued as lane B', async () => {
    mockApi({ 'GET /gate/ticket-categories': ok(categories), 'GET /locations': ok(tree) });
    const engine = testEngine({ cache: { units } });
    const first = renderGate(<BuildingIssueScreen />, {}, engine);
    await screen.findByRole('button', { name: 'Water' });
    await waitFor(async () => expect(await loadList(engine, 'issueCategories')).not.toBeNull());
    await waitFor(async () => expect(await loadList(engine, 'buildingNodes')).not.toBeNull());
    first.unmount();
    engine.fake.setOnline(false);
    renderGate(<BuildingIssueScreen />, {}, engine);
    fireEvent.click(await screen.findByRole('button', { name: 'Water' }));
    fireEvent.click(screen.getByRole('button', { name: /^🏢 B$/ }));
    fireEvent.click(screen.getByRole('button', { name: /Report issue/ }));
    expect(await screen.findByTestId('gate-daily-notice')).toHaveTextContent('Saved on this tablet');
    expect(engine.fake.items[0]).toMatchObject({
      type: 'BUILDING_ISSUE',
      status: 'PENDING',
      payload: { locationNodeId: 902, affectedLevel: 'BUILDING', categoryId: 4, urgency: 'NORMAL' },
    });
    expect(engine.fake.items[0].payload).not.toHaveProperty('clientEventId');
  });

  it('a tower without a known location node is not offered (building ids are not node ids)', async () => {
    mockApi({
      'GET /gate/ticket-categories': ok(categories),
      'GET /locations': ok({
        items: [{ id: 902, nodeType: 'BUILDING', name: 'B', buildingId: 2, children: [] }],
      }),
    });
    renderGate(<BuildingIssueScreen />, { cache: { units } });
    expect(await screen.findByRole('button', { name: /^🏢 B$/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^🏢 A$/ })).toBeNull();
  });

  it('a similar open issue asks why and sends a new report with duplicateReason; a QR code location', async () => {
    mockApi({ 'GET /gate/ticket-categories': ok(categories), 'GET /locations': ok(tree) });
    const respond = vi
      .fn()
      .mockRejectedValueOnce(new ApiError(409, 'SIMILAR_ISSUE_EXISTS', 'x'))
      .mockResolvedValue({ id: 2, ticketNo: 'TKT-0043' });
    const { engine } = renderGate(<BuildingIssueScreen />, { respond, cache: { units } });
    fireEvent.click(await screen.findByRole('button', { name: 'Water' }));
    fireEvent.click(screen.getByRole('button', { name: /Location code/ }));
    fireEvent.change(screen.getByLabelText('12-character code on the sticker'), {
      target: { value: 'ab12cd34ef56' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Report issue/ }));
    expect(await screen.findByTestId('gate-daily-error')).toHaveTextContent(
      'A similar problem is already reported',
    );
    const reason = screen.getByLabelText(/Why is this one different/);
    fireEvent.change(reason, { target: { value: 'Different tank, water overflowing' } });
    fireEvent.click(screen.getByRole('button', { name: /Report anyway/ }));
    expect(await screen.findByTestId('gate-daily-notice')).toHaveTextContent('TKT-0043');
    expect(engine.fake.items[1].payload).toMatchObject({
      qrToken: 'AB12CD34EF56',
      duplicateReason: 'Different tank, water overflowing',
    });
    expect(within(document.body).queryByLabelText(/Why is this one different/)).not.toBeInTheDocument();
  });

  it('Edit and resubmit (BR-27-31): opens prefilled; the new report keeps the first time, the old one goes', async () => {
    mockApi({ 'GET /gate/ticket-categories': ok(categories), 'GET /locations': ok(tree) });
    const respond = vi.fn(async () => ({ id: 3, ticketNo: 'TKT-0044' }));
    const engine = testEngine({ respond, cache: { units } });
    engine.fake.items.push({
      seq: 4,
      clientEventId: 'old-issue',
      type: 'BUILDING_ISSUE',
      lane: 'B',
      status: 'REJECTED',
      attempts: 1,
      deviceRecordedAt: '2026-12-15T04:30:00.000Z',
      recordedByUserId: null,
      resultCode: 'CATEGORY_ARCHIVED',
      resultEntityId: null,
      timeSuspect: false,
      payload: {
        locationNodeId: 902,
        affectedLevel: 'BUILDING',
        categoryId: 4,
        urgency: 'URGENT',
        description: 'Tank overflowing',
      },
    });
    search.current = new URLSearchParams('resend=old-issue');
    try {
      renderGate(<BuildingIssueScreen />, {}, engine);
      expect(await screen.findByTestId('gate-resend-note')).toBeInTheDocument();
      await waitFor(() =>
        expect(screen.getByRole('button', { name: 'Water' })).toHaveAttribute('aria-pressed', 'true'),
      );
      await waitFor(() =>
        expect(screen.getByRole('button', { name: /^🏢 B$/ })).toHaveAttribute('aria-pressed', 'true'),
      );
      expect(screen.getByRole('button', { name: 'Urgent' })).toHaveAttribute('aria-pressed', 'true');
      expect(screen.getByLabelText(/Short note/)).toHaveValue('Tank overflowing');
      fireEvent.click(screen.getByRole('button', { name: /Report issue/ }));
      expect(await screen.findByTestId('gate-daily-notice')).toHaveTextContent('TKT-0044');
      expect(engine.fake.items.find(i => i.clientEventId === 'old-issue')?.status).toBe('DISCARDED');
      expect(engine.fake.items.find(i => i.clientEventId !== 'old-issue')).toMatchObject({
        status: 'APPLIED',
        deviceRecordedAt: '2026-12-15T04:30:00.000Z',
        payload: { locationNodeId: 902, affectedLevel: 'BUILDING', categoryId: 4, urgency: 'URGENT' },
      });
      expect(screen.queryByTestId('gate-resend-note')).not.toBeInTheDocument();
    } finally {
      search.current = new URLSearchParams();
    }
  });
});
