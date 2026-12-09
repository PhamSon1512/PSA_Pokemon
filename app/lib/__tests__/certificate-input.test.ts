import { describe, expect, it } from 'vitest';
import { EMPTY_CERTIFICATE, normalizeCertNumber, validateCertificate } from '~/components/admin/ops/certificate-input';

describe('normalizeCertNumber', () => {
  it('strips #, spaces and uppercases', () => {
    expect(normalizeCertNumber(' #1356 1818 ')).toBe('13561818');
    expect(normalizeCertNumber('vca-12ab')).toBe('VCA-12AB');
  });
});

describe('validateCertificate', () => {
  it('requires cert number and card name', () => {
    const { errors } = validateCertificate(EMPTY_CERTIFICATE);
    expect(errors.certNumber).toBeTruthy();
    expect(errors.cardName).toBeTruthy();
    expect(errors.status).toBeUndefined();
  });

  it('converts a valid form to DB values', () => {
    const { errors, values } = validateCertificate({
      ...EMPTY_CERTIFICATE,
      certNumber: '#135 618 180',
      cardName: '  Charizard Holo ',
      year: '1999',
      psaPopulation: '1.204',
      psaPopHigher: '',
      itemGrade: ' GEM MT 10 ',
    });
    expect(errors).toEqual({});
    expect(values.certNumber).toBe('135618180');
    expect(values.cardName).toBe('Charizard Holo');
    expect(values.psaPopulation).toBe(1204);
    expect(values.psaPopHigher).toBeNull();
    expect(values.itemGrade).toBe('GEM MT 10');
    expect(values.labelType).toBeNull();
  });

  it('rejects bad year, counts and status', () => {
    const { errors } = validateCertificate({
      ...EMPTY_CERTIFICATE,
      certNumber: '1234',
      cardName: 'A',
      year: '99',
      psaPopulation: '-3',
      status: 'X' as any,
    });
    expect(errors.year).toBeTruthy();
    expect(errors.psaPopulation).toBeTruthy();
    expect(errors.status).toBeTruthy();
  });

  it('rejects odd characters in cert number', () => {
    expect(validateCertificate({ ...EMPTY_CERTIFICATE, certNumber: 'AB/12', cardName: 'A' }).errors.certNumber).toBeTruthy();
  });
});
