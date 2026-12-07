import { describe, expect, it } from 'vitest';
import { addMonths, buildDetails, rupeesToPaise } from './certificateDetails';
import { configFromDraft, duesLocked, requestersLocked } from './CertificateSettingsScreen';
import { CERTIFICATE_TYPES } from '@/types/documents';

const TODAY = '2026-12-07';

describe('certificate details (spec 8.5, BR-23-18)', () => {
  it('builds only the keys of the type and trims them', () => {
    expect(buildDetails('NOC_SALE', { buyerName: '  Asha Rao ', remarks: '', other: 'x' }, TODAY)).toEqual({
      details: { buyerName: 'Asha Rao' },
      errors: {},
    });
    expect(buildDetails('ADDRESS_PROOF', { addressUse: 'Bank KYC' }, TODAY).details).toEqual({
      addressUse: 'Bank KYC',
    });
    expect(buildDetails('MEMBERSHIP', {}, TODAY)).toEqual({ details: {}, errors: {} });
  });

  it('checks required fields, lengths and dates', () => {
    expect(buildDetails('NOC_SALE', { buyerName: 'A' }, TODAY).errors.buyerName).toMatch(/2 to 150/);
    expect(
      buildDetails('NOC_SALE', { buyerName: 'Asha', expectedSaleDate: '2026-12-06' }, TODAY).errors,
    ).toEqual({ expectedSaleDate: 'Pick today or a later date.' });
    expect(buildDetails('ADDRESS_PROOF', {}, TODAY).errors.addressUse).toBe('This is needed.');
    expect(buildDetails('NO_DUES', { asOnDate: '2026-12-08' }, TODAY).errors.asOnDate).toMatch(/future/);
    expect(buildDetails('NO_DUES', { asOnDate: '2026-11-05' }, TODAY).errors.asOnDate).toMatch(/31 days/);
    expect(buildDetails('NO_DUES', { asOnDate: '2026-11-06' }, TODAY)).toEqual({
      details: { asOnDate: '2026-11-06' },
      errors: {},
    });
  });

  it('checks the leave and licence period and the tenant mobile', () => {
    const base = { tenantName: 'Vikram', startDate: '2027-01-01' };
    expect(buildDetails('NOC_RENT', { ...base, endDate: '2027-01-01' }, TODAY).errors.endDate).toMatch(
      /after the start/,
    );
    expect(buildDetails('NOC_RENT', { ...base, endDate: '2030-01-02' }, TODAY).errors.endDate).toMatch(
      /36 months/,
    );
    expect(
      buildDetails('NOC_RENT', { ...base, endDate: '2030-01-01', tenantMobile: '5123456789' }, TODAY).errors,
    ).toEqual({ tenantMobile: 'Enter a 10-digit Indian mobile number.' });
    expect(
      buildDetails('NOC_RENT', { ...base, endDate: '2027-12-31', tenantMobile: '9876543210' }, TODAY).details,
    ).toEqual({ ...base, endDate: '2027-12-31', tenantMobile: '9876543210' });
  });

  it('turns the loan amount into paise within 1 rupee and 100 crore', () => {
    expect(
      buildDetails('NOC_LOAN', { lenderName: 'HDFC Bank', loanAmountPaise: '25,00,000.50' }, TODAY).details,
    ).toEqual({ lenderName: 'HDFC Bank', loanAmountPaise: 250000050 });
    expect(
      buildDetails('NOC_LOAN', { lenderName: 'HDFC Bank', loanAmountPaise: '0.5' }, TODAY).errors
        .loanAmountPaise,
    ).toMatch(/₹1 to ₹100 crore/);
    expect(rupeesToPaise('12.345')).toBeNull();
  });

  it('needs the indemnity bond for a lost share certificate (INDEMNITY_REQUIRED)', () => {
    expect(buildDetails('SHARE_DUPLICATE', { reason: 'LOST' }, TODAY).errors.indemnityFileId).toMatch(
      /indemnity/,
    );
    expect(buildDetails('SHARE_DUPLICATE', {}, TODAY).errors.reason).toBe('Pick a reason.');
    expect(
      buildDetails(
        'SHARE_DUPLICATE',
        { reason: 'LOST', indemnityFileId: '55', shareCertificateId: '71' },
        TODAY,
      ),
    ).toEqual({ details: { reason: 'LOST', indemnityFileId: 55, shareCertificateId: 71 }, errors: {} });
    expect(buildDetails('SHARE_DUPLICATE', { reason: 'DAMAGED' }, TODAY).details).toEqual({
      reason: 'DAMAGED',
    });
  });

  it('adds calendar months and keeps month ends', () => {
    expect(addMonths('2027-01-31', 1)).toBe('2027-02-28');
    expect(addMonths('2027-01-01', 36)).toBe('2030-01-01');
  });
});

describe('certificates.config draft (7.14, BR-23-17)', () => {
  const draft = () =>
    Object.fromEntries(
      CERTIFICATE_TYPES.map(t => [
        t,
        { enabled: true, fee: '0', duesPolicy: 'IGNORE', requesters: 'OWNER_OR_TENANT', validity: '' },
      ]),
    ) as Parameters<typeof configFromDraft>[0];

  it('locks NO_DUES dues and owner-only requesters, and maps fee and validity', () => {
    const d = draft();
    d.ADDRESS_PROOF = { ...d.ADDRESS_PROOF, fee: '150.50', validity: '180' };
    const { config, errors } = configFromDraft(d);
    expect(errors).toEqual({});
    expect(config.NO_DUES.duesPolicy).toBe('REQUIRE_CLEAR');
    expect(config.NOC_SALE.requesters).toBe('OWNER');
    expect(config.ADDRESS_PROOF).toEqual({
      enabled: true,
      feePaise: 15050,
      duesPolicy: 'IGNORE',
      requesters: 'OWNER_OR_TENANT',
      validityDays: 180,
    });
    expect(config.MEMBERSHIP.validityDays).toBeNull();
    expect(
      duesLocked('NO_DUES') && requestersLocked('SHARE_DUPLICATE') && !requestersLocked('ADDRESS_PROOF'),
    ).toBe(true);
  });

  it('refuses a fee above ₹10,000 and validity outside 1-3650', () => {
    const d = draft();
    d.NOC_SALE = { ...d.NOC_SALE, fee: '10000.01' };
    d.NO_DUES = { ...d.NO_DUES, validity: '0' };
    d.MEMBERSHIP = { ...d.MEMBERSHIP, validity: '3651' };
    expect(Object.keys(configFromDraft(d).errors)).toEqual([
      'NOC_SALE.feePaise',
      'NO_DUES.validityDays',
      'MEMBERSHIP.validityDays',
    ]);
  });
});
