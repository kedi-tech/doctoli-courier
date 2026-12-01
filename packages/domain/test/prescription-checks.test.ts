import { describe, expect, it } from 'vitest';
import { checkPrescription, fingerprint, issueLabel } from '../src/prescription-checks';

const ISSUED = new Date('2026-11-01T10:00:00.000Z');
const DAY = 24 * 60 * 60 * 1000;

// pre-kolie: Jean Claude Kolie, a partner prescriber. pre-keita: Sekou Keita.
const rx = {
  beneficiaryId: 'MDC-2026-00417-0',
  prescriberId: 'pre-kolie',
  issuedAt: ISSUED,
  lineIds: ['cat-amox', 'cat-para'],
};
const ctx = (over: Partial<Parameters<typeof checkPrescription>[1]> = {}) => ({
  now: new Date(ISSUED.getTime() + 2 * DAY),
  partnerIds: new Set(['pre-kolie']),
  seenFingerprints: new Set<string>(),
  ...over,
});

describe('fingerprint', () => {
  it('is beneficiary|prescriber|UTC date|sorted line ids', () => {
    expect(fingerprint(rx)).toBe('MDC-2026-00417-0|pre-kolie|2026-11-01|cat-amox,cat-para');
  });

  it('differs between two beneficiaries given the same standard prescription', () => {
    expect(fingerprint({ ...rx, beneficiaryId: 'MDC-2026-00417-1' })).not.toBe(fingerprint(rx));
  });

  it('does not depend on line order', () => {
    expect(fingerprint({ ...rx, lineIds: ['cat-para', 'cat-amox'] })).toBe(fingerprint(rx));
  });

  it('ignores duplicate line ids', () => {
    expect(fingerprint({ ...rx, lineIds: ['cat-para', 'cat-amox', 'cat-para'] })).toBe(fingerprint(rx));
  });

  it('uses the UTC calendar day', () => {
    expect(fingerprint({ ...rx, issuedAt: new Date('2026-11-01T23:30:00.000-02:00') })).toBe(
      'MDC-2026-00417-0|pre-kolie|2026-11-02|cat-amox,cat-para',
    );
  });
});

describe('checkPrescription', () => {
  it('returns no issue for a fresh partner prescription', () => {
    expect(checkPrescription(rx, ctx())).toEqual([]);
  });

  it('is still valid on day 30 at the same instant', () => {
    expect(checkPrescription(rx, ctx({ now: new Date(ISSUED.getTime() + 30 * DAY) }))).toEqual([]);
  });

  it('flags expiree on day 31', () => {
    expect(checkPrescription(rx, ctx({ now: new Date(ISSUED.getTime() + 31 * DAY) }))).toEqual(['expiree']);
  });

  it('flags a non-partner prescriber', () => {
    expect(checkPrescription(rx, ctx({ partnerIds: new Set(['pre-keita']) }))).toEqual([
      'prescripteur_non_partenaire',
    ]);
  });

  it('flags doublon when the same fingerprint was seen', () => {
    const seen = new Set([fingerprint({ ...rx, lineIds: ['cat-para', 'cat-amox'] })]);
    expect(checkPrescription(rx, ctx({ seenFingerprints: seen }))).toEqual(['doublon']);
  });

  it('does not flag doublon when another beneficiary used the same lines', () => {
    const seen = new Set([fingerprint({ ...rx, beneficiaryId: 'MDC-2026-00417-1' })]);
    expect(checkPrescription(rx, ctx({ seenFingerprints: seen }))).toEqual([]);
  });

  it('returns every applicable issue in the fixed order', () => {
    expect(
      checkPrescription(
        rx,
        ctx({
          now: new Date(ISSUED.getTime() + 31 * DAY),
          partnerIds: new Set(),
          seenFingerprints: new Set([fingerprint(rx)]),
        }),
      ),
    ).toEqual(['expiree', 'prescripteur_non_partenaire', 'doublon']);
  });
});

describe('issueLabel', () => {
  it('labels each issue in French', () => {
    expect(issueLabel('expiree')).toBe('Ordonnance expirée');
    expect(issueLabel('prescripteur_non_partenaire')).toBe('Prescripteur hors réseau de votre assureur');
    expect(issueLabel('doublon')).toBe('Ordonnance déjà utilisée');
  });
});
