import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { err, mockApi, navigationMock, ok, resetAll } from '@/test/helpers';
import { signInAs } from '@/test/residentsHelpers';
import { GOVERNANCE_ADMIN, GOVERNANCE_PREMIUM, pageOf } from '@/test/governanceFixtures';
import { MemberSearch } from './parts';

vi.mock('next/navigation', () => navigationMock());
vi.setConfig({ testTimeout: 30000 });
beforeEach(() => {
  resetAll();
  signInAs(GOVERNANCE_ADMIN, GOVERNANCE_PREMIUM);
});

const people = [
  { userId: 202, name: 'Rahul Mehta', unitLabel: 'A-202', roleKey: 'MEMBER', roleName: 'Member' },
  { userId: 230, name: 'Rakesh Iyer', unitLabel: null, roleKey: 'SECRETARY', roleName: 'Secretary' },
  { userId: 240, name: 'Ravi Shah', unitLabel: 'B-101', roleKey: 'MEMBER', roleName: 'Member' },
];
const peopleQuery = (api: ReturnType<typeof mockApi>) =>
  Object.fromEntries(
    new URL(String(api.fn.mock.calls.map(c => String(c[0])).findLast(u => u.includes('/governance/people'))))
      .searchParams,
  );

describe('MemberSearch (admin people picker, 22.1 D25)', () => {
  it('searches MEETING_INVITEE with the meeting id, hides excluded people and hands the pick over', async () => {
    const api = mockApi({ 'GET /governance/people': ok(people, 'OK', pageOf(3)) });
    const onPick = vi.fn();
    render(<MemberSearch meetingId={41} exclude={[240]} onPick={onPick} />);
    await userEvent.type(screen.getByLabelText('Find a member'), 'Ra');
    const list = await screen.findByRole('list', { name: 'Members found' });
    expect(peopleQuery(api)).toEqual({ purpose: 'MEETING_INVITEE', q: 'Ra', meetingId: '41', limit: '8' });
    expect(api.calls.some(c => c.path === '/members')).toBe(false);
    expect(within(list).queryByText('Ravi Shah')).not.toBeInTheDocument();
    expect(within(list).getByText('Secretary')).toBeInTheDocument();
    await userEvent.click(within(list).getByRole('button', { name: /Rahul Mehta/ }));
    expect(onPick).toHaveBeenCalledWith({ userId: 202, name: 'Rahul Mehta', detail: 'A-202' });
    expect(screen.queryByRole('list', { name: 'Members found' })).not.toBeInTheDocument();
  });

  it('leaves the meeting out for presenters and owners and shows a refusal', async () => {
    const api = mockApi({ 'GET /governance/people': err(403, 'PERMISSION_DENIED') });
    render(<MemberSearch label="Owner" onPick={vi.fn()} />);
    await userEvent.type(screen.getByLabelText('Owner'), 'Su');
    expect(await screen.findByText('Nobody found.')).toBeInTheDocument();
    expect(peopleQuery(api)).toEqual({ purpose: 'MEETING_INVITEE', q: 'Su', limit: '8' });
  });
});
