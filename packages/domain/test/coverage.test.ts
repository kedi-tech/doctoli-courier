import { describe, expect, it } from 'vitest';
import { bps, gnf } from '../src/money';
import { findBeneficiary, remainingCeiling, rightsAt, type InsuredMember } from '../src/coverage';

function fixtureMember(over: Partial<InsuredMember> = {}): InsuredMember {
  return {
    id: 'mem-1',
    insurerId: 'ins-mdc',
    insurerName: 'Mutuelle Démo Conakry',
    policyNumber: 'POL-001',
    memberNumber: 'MDC-0001',
    validUntil: new Date('2026-12-31T23:59:59.000Z'),
    status: 'verifie',
    annualCeiling: gnf(5_000_000),
    consumed: gnf(1_000_000),
    beneficiaries: [
      { id: 'ben-1', fullName: 'Diaby Ibrahim', relation: 'titulaire', coverageRateBps: bps(8000) },
      { id: 'ben-2', fullName: 'Aliou Diallo', relation: 'enfant', coverageRateBps: bps(8000) },
    ],
    ...over,
  };
}

describe('coverage', () => {
  it('computes remaining ceiling', () => {
    expect(remainingCeiling(fixtureMember())).toBe(4_000_000);
  });
  it('never returns a negative ceiling', () => {
    expect(remainingCeiling(fixtureMember({ consumed: gnf(6_000_000) }))).toBe(0);
  });
  it('is expired the day after validUntil', () => {
    expect(rightsAt(fixtureMember(), new Date('2027-01-01T00:00:00.000Z'))).toBe('expire');
  });
  it('is not expired at the exact validUntil instant', () => {
    const m = fixtureMember();
    expect(rightsAt(m, m.validUntil)).toBe('verifie');
    expect(rightsAt(m, new Date(m.validUntil.getTime() + 1))).toBe('expire');
  });
  it('keeps the stored status before expiry', () => {
    expect(rightsAt(fixtureMember({ status: 'refuse' }), new Date('2026-06-01'))).toBe('refuse');
  });
  it('finds a beneficiary by id', () => {
    expect(findBeneficiary(fixtureMember(), 'ben-2')?.fullName).toBe('Aliou Diallo');
    expect(findBeneficiary(fixtureMember(), 'nope')).toBeUndefined();
  });
});
