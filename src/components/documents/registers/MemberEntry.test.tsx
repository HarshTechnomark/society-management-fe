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
  memberDetailRaw,
  memberEntryRaw,
  nominationSetRaw,
  pageOf,
} from '@/test/documentsFixtures';
import { mapMemberEntryDetail } from '@/services/documentsMappers';
import { MemberEntryScreen, correctBody, correctForm } from './MemberEntryScreen';
import { emptyNominee, nominationBody } from './NominationSets';
import { NominationsScreen } from './NominationsScreen';

vi.mock('next/navigation', () => navigationMock());
vi.setConfig({ testTimeout: 30000 });
beforeEach(() => {
  resetAll();
  signInAs(DOCUMENTS_ADMIN, DOCUMENTS_PREMIUM);
});

const wrap = (ui: ReactNode) => render(<ToastProvider>{ui}</ToastProvider>);
const superseded = nominationSetRaw({
  setNo: 1,
  status: 'SUPERSEDED',
  nominees: [
    { ...nominationSetRaw().nominees[0], id: 4, nomineeName: 'Suresh Mehta', relationship: 'FATHER' },
  ],
});
const active = nominationSetRaw({ setNo: 2 });

describe('helpers', () => {
  it('sends only the changed BR-23-33 fields, null to clear', () => {
    const e = mapMemberEntryDetail(memberDetailRaw());
    const f = correctForm(e);
    expect(correctBody(f, e).body).toBeNull();
    expect(correctBody({ ...f, occupation: '', entranceFee: '150', notes: 'Corrected' }, e).body).toEqual({
      version: 2,
      occupation: null,
      entranceFeePaise: 15000,
      notes: 'Corrected',
    });
    expect(correctBody({ ...f, address: 'A-1' }, e).errors.address).toMatch(/5 to 300/);
  });

  it('checks a nomination set (BR-23-43)', () => {
    const n = {
      ...emptyNominee('60'),
      nomineeName: 'Anita Mehta',
      relationship: 'SPOUSE' as const,
      nomineeAddress: 'A-1203, Sky Heights',
    };
    const kid = {
      ...emptyNominee('40'),
      nomineeName: 'Aarav Mehta',
      relationship: 'SON' as const,
      nomineeAddress: 'A-1203, Sky Heights',
      nomineeDateOfBirth: '2015-04-01',
    };
    const f = { nominationDate: '2026-12-01', witnessName: '', formFileId: null, nominees: [n, kid] };
    expect(nominationBody(f, 'Rohan Mehta', '2026-12-07').errors).toEqual({
      'nominees.1.guardianName': 'A nominee under 18 needs a guardian.',
    });
    expect(
      nominationBody({ ...f, nominees: [n, { ...kid, sharePercent: '30' }] }, 'Rohan Mehta', '2026-12-07')
        .errors?.nominees,
    ).toBe('The shares add up to 90.00 %, not 100 %.');
    expect(
      nominationBody(
        { ...f, nominees: [{ ...n, nomineeName: 'rohan mehta', sharePercent: '100' }] },
        'Rohan Mehta',
        '2026-12-07',
      ).errors,
    ).toEqual({ 'nominees.0.nomineeName': 'A member cannot nominate themselves.' });
    expect(
      nominationBody(
        {
          ...f,
          nominees: [
            { ...n, nomineeMobile: '512345678' },
            { ...kid, guardianName: 'Anita Mehta' },
          ],
        },
        'Rohan Mehta',
        '2026-12-07',
      ).errors,
    ).toEqual({ 'nominees.0.nomineeMobile': 'Enter a 10-digit mobile number.' });
    expect(
      nominationBody(
        { ...f, nominees: [n, { ...kid, guardianName: 'Anita Mehta' }] },
        'Rohan Mehta',
        '2026-12-07',
      ).body,
    ).toEqual({
      nominationDate: '2026-12-01',
      nominees: [
        {
          nomineeName: 'Anita Mehta',
          relationship: 'SPOUSE',
          nomineeAddress: 'A-1203, Sky Heights',
          sharePercent: 60,
        },
        {
          nomineeName: 'Aarav Mehta',
          relationship: 'SON',
          nomineeAddress: 'A-1203, Sky Heights',
          sharePercent: 40,
          nomineeDateOfBirth: '2015-04-01',
          guardianName: 'Anita Mehta',
        },
      ],
    });
  });
});

describe('Registers › Members › entry', () => {
  it('shows the entry, its share certificate and nomination sets (masked mobiles)', async () => {
    mockApi({
      'GET /registers/members/61': ok(memberDetailRaw()),
      'GET /registers/members/61/nominations': ok([superseded, active]),
    });
    wrap(<MemberEntryScreen entryId={61} />);
    expect(await screen.findByRole('heading', { level: 1, name: 'Rohan Mehta' })).toBeInTheDocument();
    expect(screen.getByTestId('statutory-note')).toBeInTheDocument();
    expect(screen.getByText('Suresh Mehta', { selector: 'dd' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'SHR/000014 (Issued)' })).toHaveAttribute(
      'href',
      '/admin/registers/share-certificates/71',
    );
    const sets = await screen.findAllByTestId('nomination-set');
    expect(sets[0]).toHaveAccessibleName('Nomination set 2');
    expect(within(sets[0]).getByText(/100.00 % · \*{6}3210/)).toBeInTheDocument();
    expect(within(sets[0]).getByText(/hidden without contact access/)).toBeInTheDocument();
    expect(within(sets[1]).getByText('Superseded')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /delete/i })).toBeNull();
  });

  it('corrects the allowed fields with the version, and shows a stale write', async () => {
    const api = mockApi({
      'GET /registers/members/61': ok(memberDetailRaw()),
      'GET /registers/members/61/nominations': ok([active]),
      'PATCH /registers/members/61': [
        err(409, 'STALE_VERSION'),
        ok(memberDetailRaw({ occupation: 'Architect' })),
      ],
    });
    wrap(<MemberEntryScreen entryId={61} />);
    await userEvent.click(await screen.findByRole('button', { name: 'Correct' }));
    const modal = await screen.findByRole('dialog', { name: 'Correct the entry' });
    const occ = within(modal).getByLabelText('Occupation');
    await userEvent.clear(occ);
    await userEvent.type(occ, 'Architect');
    await userEvent.click(within(modal).getByRole('button', { name: 'Save' }));
    expect(await within(modal).findByText(/Someone else changed this entry/)).toBeInTheDocument();
    await userEvent.click(within(modal).getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(api.last('PATCH', '/registers/members/61')?.body).toEqual({
        version: 2,
        occupation: 'Architect',
      }),
    );
    expect(await screen.findByText('Entry corrected.')).toBeInTheDocument();
  });

  it('records a new nomination set and revokes the active one', async () => {
    const api = mockApi({
      'GET /registers/members/61': ok(memberDetailRaw()),
      'GET /registers/members/61/nominations': ok([active]),
      'POST /registers/members/61/nominations': { status: 201, data: nominationSetRaw({ setNo: 3 }) },
      'POST /registers/members/61/nominations/revoke': ok(nominationSetRaw({ setNo: 2, status: 'REVOKED' })),
    });
    wrap(<MemberEntryScreen entryId={61} />);
    await userEvent.click(await screen.findByRole('button', { name: 'Record a new set' }));
    const modal = await screen.findByRole('dialog', { name: 'Record a nomination' });
    await userEvent.type(within(modal).getByLabelText(/^Name/), 'Anita Mehta');
    await userEvent.selectOptions(within(modal).getByLabelText(/Relationship/), 'SPOUSE');
    await userEvent.type(within(modal).getByLabelText(/^Address/), 'A-1203, Sky Heights, Pune');
    const pct = within(modal).getByLabelText(/Share \(%\)/);
    await userEvent.clear(pct);
    await userEvent.type(pct, '90');
    expect(within(modal).getByTestId('nominee-total')).toHaveTextContent('Total 90.00 % (must be 100 %)');
    await userEvent.click(within(modal).getByRole('button', { name: 'Record' }));
    expect(api.last('POST', '/registers/members/61/nominations')).toBeUndefined();
    await userEvent.clear(pct);
    await userEvent.type(pct, '100');
    await userEvent.click(within(modal).getByRole('button', { name: 'Record' }));
    await waitFor(() =>
      expect(api.last('POST', '/registers/members/61/nominations')?.body).toMatchObject({
        nominees: [{ nomineeName: 'Anita Mehta', relationship: 'SPOUSE', sharePercent: 100 }],
      }),
    );
    expect(await screen.findByText('Nomination recorded.')).toBeInTheDocument();
    await userEvent.click(await screen.findByRole('button', { name: 'Revoke the active set' }));
    const confirm = await screen.findByRole('dialog', { name: 'Revoke the nomination' });
    await userEvent.type(within(confirm).getByRole('textbox'), 'Member asked');
    await userEvent.click(within(confirm).getByRole('button', { name: 'Revoke' }));
    await waitFor(() =>
      expect(api.last('POST', '/registers/members/61/nominations/revoke')?.body).toEqual({
        reason: 'Member asked',
      }),
    );
  });

  it('a ceased entry and a view-only member get no actions', async () => {
    signInAs(DOCUMENTS_AUDITOR, DOCUMENTS_PREMIUM);
    mockApi({
      'GET /registers/members/61': ok(memberDetailRaw()),
      'GET /registers/members/61/nominations': ok([active]),
    });
    const a = wrap(<MemberEntryScreen entryId={61} />);
    await screen.findByRole('heading', { level: 1, name: 'Rohan Mehta' });
    expect(screen.queryByRole('button', { name: 'Correct' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Record a new set' })).toBeNull();
    a.unmount();
    signInAs(DOCUMENTS_ADMIN, DOCUMENTS_PREMIUM);
    mockApi({
      'GET /registers/members/61': ok(
        memberDetailRaw({ status: 'CEASED', ceasedOn: '2026-11-30', cessationReason: 'SOLD' }),
      ),
      'GET /registers/members/61/nominations': ok([
        nominationSetRaw({ status: 'REVOKED', revokeReason: 'Member ceased' }),
      ]),
    });
    wrap(<MemberEntryScreen entryId={61} />);
    expect(await screen.findByText('Sold the flat')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cease' })).toBeNull();
    expect(screen.queryByRole('button', { name: /Record/ })).toBeNull();
    expect(await screen.findByText(/Member ceased/)).toBeInTheDocument();
  });

  it('shows a missing entry as an error with the request id', async () => {
    mockApi({ 'GET /registers/members/61': err(404, 'NOT_FOUND') });
    wrap(<MemberEntryScreen entryId={61} />);
    expect(await screen.findByText(/This record does not exist/)).toBeInTheDocument();
    expect(screen.getByText(/req_test/)).toBeInTheDocument();
  });
});

describe('Registers › Nominations', () => {
  it('lists members who may nominate and opens their sets from ?open=', async () => {
    search.current = new URLSearchParams('open=61');
    const nominal = memberEntryRaw({
      id: 65,
      memberName: 'Karan Rao',
      memberClass: 'NOMINAL',
      nomineeNames: [],
    });
    const api = mockApi({
      'GET /registers/members': ok([memberEntryRaw(), nominal], 'OK', pageOf(2)),
      'GET /registers/members/61': ok(memberDetailRaw()),
      'GET /registers/members/61/nominations': ok([active]),
    });
    wrap(<NominationsScreen />);
    const table = await screen.findByRole('table', { name: 'Members and their nominees' });
    expect(within(table).getByText('Anita Mehta')).toBeInTheDocument();
    expect(within(table).queryByText('Karan Rao')).toBeNull();
    expect(
      new URL(
        String(
          api.fn.mock.calls.find(c => new URL(String(c[0])).pathname.endsWith('/registers/members'))![0],
        ),
      ).searchParams.get('status'),
    ).toBe('ACTIVE');
    const drawer = await screen.findByRole('dialog', { name: 'Nominations of Rohan Mehta' });
    expect(await within(drawer).findByTestId('nomination-set')).toBeInTheDocument();
    expect(within(drawer).getByRole('link', { name: 'Open the register entry' })).toHaveAttribute(
      'href',
      '/admin/registers/members/61',
    );
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(router.replace).toHaveBeenLastCalledWith('/admin/registers/nominations'));
  });
});
