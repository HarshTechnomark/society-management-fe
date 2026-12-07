import { describe, expect, it } from 'vitest';
import { mapElectionDetail } from '@/services/governanceMappers';
import { electionDetailRaw } from '@/test/governanceFixtures';
import {
  emptyForm,
  firstBadStep,
  formFromDetail,
  fromIstInput,
  minStageHoursOf,
  stepErrors,
  stepOfField,
  toInput,
  toIstInput,
  toPatch,
  type ElectionForm,
} from './electionForm';

/** A valid 9-seat form (US-22-08) with a timeline 1 day apart per stage. */
function validForm(over: Partial<ElectionForm> = {}): ElectionForm {
  return {
    ...emptyForm(),
    title: 'Managing committee election 2027',
    totalSeats: '9',
    categories: [
      { key: 'GENERAL', label: 'General', seats: '7' },
      { key: 'WOMEN', label: 'Women', seats: '2' },
    ],
    officer: { userId: 150, name: 'Adv. S. Kelkar' },
    timeline: {
      nominationsOpenAt: '2027-01-05T10:00',
      nominationsCloseAt: '2027-01-10T18:00',
      scrutinyEndsAt: '2027-01-12T18:00',
      withdrawalDeadlineAt: '2027-01-14T18:00',
      pollingOpensAt: '2027-01-17T09:00',
      pollingClosesAt: '2027-01-17T18:00',
    },
    termStartDate: '2027-02-01',
    termEndDate: '2032-01-31',
    ...over,
  };
}

describe('election form', () => {
  it('converts IST input values to UTC instants and back', () => {
    expect(fromIstInput('2027-01-17T09:00')).toBe('2027-01-17T03:30:00.000Z');
    expect(toIstInput('2027-01-17T03:30:00.000Z')).toBe('2027-01-17T09:00');
    expect(fromIstInput('')).toBeNull();
    expect(toIstInput(null)).toBe('');
  });

  it('checks seats and categories (BR-22-56 / 57)', () => {
    expect(stepErrors(0, validForm())).toEqual({});
    expect(stepErrors(0, validForm({ totalSeats: '2' })).totalSeats).toMatch(/3 to 25/);
    expect(stepErrors(0, validForm({ totalSeats: '10' })).seatCategories).toBe(
      'The categories add up to 9 seats, not 10.',
    );
    const lower = validForm({
      categories: [
        { key: 'GENERAL', label: 'General', seats: '7' },
        { key: 'women', label: 'Women', seats: '2' },
      ],
    });
    // Keys are upper-cased before the check.
    expect(stepErrors(0, lower)).toEqual({});
    expect(stepErrors(0, validForm({ title: 'AB' })).title).toMatch(/3 to 200/);
  });

  it('needs an officer and sane rule values', () => {
    expect(stepErrors(1, validForm({ officer: null })).returningOfficerUserId).toBe(
      'Choose the returning officer.',
    );
    expect(stepErrors(1, validForm({ minOwnershipMonths: '300' })).minOwnershipMonths).toMatch(/0 to 240/);
    expect(stepErrors(1, validForm({ voterMaxDues: 'abc' })).voterMaxDues).toBeDefined();
  });

  it('checks the timeline gaps and the term (BR-22-56)', () => {
    expect(stepErrors(2, validForm())).toEqual({});
    const short = validForm();
    short.timeline = { ...short.timeline, scrutinyEndsAt: '2027-01-11T10:00' };
    expect(stepErrors(2, short).scrutinyEndsAt).toBe(
      'Scrutiny ends must be at least 24 hours after nominations close.',
    );
    // A lower setting accepts it.
    expect(stepErrors(2, short, 12)).toEqual({});
    const polling = validForm();
    polling.timeline = { ...polling.timeline, pollingClosesAt: '2027-01-17T13:00' };
    expect(stepErrors(2, polling).pollingClosesAt).toMatch(/at least 6 hours/);
    expect(stepErrors(2, validForm({ termStartDate: '2027-01-17' })).termStartDate).toMatch(/after polling/);
    expect(stepErrors(2, validForm({ termEndDate: '2027-01-31' })).termEndDate).toMatch(/end after/);
    expect(firstBadStep(validForm({ officer: null }))).toBe(1);
    expect(firstBadStep(validForm())).toBeNull();
  });

  it('builds the 8.7 body with or without the eligibility plan key', () => {
    const body = toInput(validForm({ description: '  For 2027-32 ' }), true);
    expect(body).toMatchObject({
      title: 'Managing committee election 2027',
      description: 'For 2027-32',
      totalSeats: 9,
      seatCategories: [
        { key: 'GENERAL', label: 'General', seats: 7 },
        { key: 'WOMEN', label: 'Women', seats: 2 },
      ],
      returningOfficerUserId: 150,
      voterRules: { audience: 'OWNERS', voteBasis: 'UNIT', duesCleared: true, maxDuesPaise: 0 },
      candidateRules: { ownersOnly: true, minOwnershipMonths: 0, onePerFlat: true, residingOnly: false },
      nominationsOpenAt: '2027-01-05T04:30:00.000Z',
      pollingClosesAt: '2027-01-17T12:30:00.000Z',
      termStartDate: '2027-02-01',
    });
    const plain = toInput(validForm(), false);
    expect(plain.voterRules).toEqual({ audience: 'OWNERS', voteBasis: 'UNIT' });
    expect(plain.candidateRules).toBeUndefined();
  });

  it('fills the form from a detail and patches only the timeline once announced', () => {
    const d = mapElectionDetail(electionDetailRaw({ status: 'ANNOUNCED' }));
    const f = formFromDetail(d);
    expect(f.categories).toEqual([
      { key: 'GENERAL', label: 'General', seats: '7' },
      { key: 'WOMEN', label: 'Women', seats: '2' },
    ]);
    expect(f.officer).toEqual({ userId: 150, name: 'Adv. S. Kelkar' });
    expect(f.timeline.pollingOpensAt).toBe('2027-01-17T09:00');
    expect(f.minOwnershipMonths).toBe('12');
    const p = toPatch({ ...f, officer: { userId: 151, name: 'Other' }, title: 'ignored' }, d, true);
    expect(p).toMatchObject({
      version: 4,
      returningOfficerUserId: 151,
      pollingOpensAt: '2027-01-17T03:30:00.000Z',
    });
    expect(p).not.toHaveProperty('title');
    const draft = mapElectionDetail(electionDetailRaw({ status: 'DRAFT' }));
    expect(toPatch(formFromDetail(draft), draft, true)).toMatchObject({ title: draft.title, version: 4 });
  });

  it('maps server fields to wizard steps and reads the stage hours setting', () => {
    expect(stepOfField('seatCategories.1.seats')).toBe(0);
    expect(stepOfField('returningOfficerUserId')).toBe(1);
    expect(stepOfField('pollingOpensAt')).toBe(2);
    expect(stepOfField('termEndDate')).toBe(2);
    expect(minStageHoursOf([{ key: 'governance.electionMinStageHours', value: 12 }])).toBe(12);
    expect(minStageHoursOf(null)).toBe(24);
  });
});
