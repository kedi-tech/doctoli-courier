import { describe, expect, it } from 'vitest';
import { bps, gnf, type Bps } from '../src/money';
import type { InsuredMember } from '../src/coverage';
import { CareVoucherError, issueVoucher, splitShares } from '../src/care-voucher';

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
      { id: 'ben-2', fullName: 'Aliou Diallo', relation: 'enfant', coverageRateBps: bps(5000) },
    ],
    ...over,
  };
}

const NOW = new Date('2026-11-23T09:00:00.000Z');

function voucherInput(over: Partial<Parameters<typeof issueVoucher>[0]> = {}) {
  return {
    member: fixtureMember(),
    beneficiaryId: 'ben-1',
    establishmentId: 'est-1',
    act: 'Consultation de médecine générale',
    tariff: gnf(25_000),
    now: NOW,
    id: 'bon-1',
    ...over,
  };
}

describe('splitShares', () => {
  it('splits 25 000 at 8000 bps with plenty of ceiling left', () => {
    expect(splitShares(gnf(25_000), bps(8000), gnf(100_000))).toEqual({ insurerShare: 20_000, patientShare: 5_000 });
  });

  it('caps the insurer at the remaining ceiling and the patient pays the rest', () => {
    expect(splitShares(gnf(25_000), bps(8000), gnf(12_000))).toEqual({ insurerShare: 12_000, patientShare: 13_000 });
  });

  it('gives the patient everything when the ceiling is exhausted', () => {
    expect(splitShares(gnf(25_000), bps(8000), gnf(0))).toEqual({ insurerShare: 0, patientShare: 25_000 });
  });

  it('rounds the insurer share down', () => {
    expect(splitShares(gnf(999), bps(7999), gnf(1_000_000))).toEqual({ insurerShare: 799, patientShare: 200 });
  });

  it('rejects a rate outside 0..10 000', () => {
    expect(() => splitShares(gnf(1000), 10_001 as Bps, gnf(0))).toThrow(Error);
    expect(() => splitShares(gnf(1000), -1 as Bps, gnf(0))).toThrow(Error);
  });

  it('keeps every split integral, non-negative, capped and exact', () => {
    const amounts = [1, 999, 25_000, 1_234_567];
    const rates = [0, 1, 5000, 7999, 10_000];
    const remainings = [0, 500, Number.MAX_SAFE_INTEGER];
    for (const a of amounts) {
      for (const r of rates) {
        for (const rem of remainings) {
          const { insurerShare, patientShare } = splitShares(gnf(a), bps(r), gnf(rem));
          expect(Number.isInteger(insurerShare)).toBe(true);
          expect(Number.isInteger(patientShare)).toBe(true);
          expect(insurerShare).toBeGreaterThanOrEqual(0);
          expect(patientShare).toBeGreaterThanOrEqual(0);
          expect(insurerShare).toBeLessThanOrEqual(rem);
          expect(insurerShare + patientShare).toBe(a);
        }
      }
    }
  });
});

describe('issueVoucher', () => {
  it('issues an emis voucher with the titulaire split', () => {
    expect(issueVoucher(voucherInput())).toEqual({
      id: 'bon-1',
      memberId: 'mem-1',
      beneficiaryId: 'ben-1',
      establishmentId: 'est-1',
      act: 'Consultation de médecine générale',
      tariff: 25_000,
      insurerShare: 20_000,
      patientShare: 5_000,
      issuedAt: NOW,
      status: 'emis',
    });
  });

  it('uses the child beneficiary 5000 bps rate, giving a different split from the titulaire', () => {
    const titulaire = issueVoucher(voucherInput());
    const child = issueVoucher(voucherInput({ beneficiaryId: 'ben-2' }));
    expect(child.insurerShare).toBe(12_500);
    expect(child.patientShare).toBe(12_500);
    expect(child.patientShare).not.toBe(titulaire.patientShare);
  });

  it('caps the insurer share at the remaining annual ceiling', () => {
    const v = issueVoucher(voucherInput({ member: fixtureMember({ consumed: gnf(4_988_000) }) }));
    expect(v.insurerShare).toBe(12_000);
    expect(v.patientShare).toBe(13_000);
  });

  it('refuses an en_attente member with the French error', () => {
    const run = () => issueVoucher(voucherInput({ member: fixtureMember({ status: 'en_attente' }) }));
    expect(run).toThrow(CareVoucherError);
    expect(run).toThrow('Droits non vérifiés : prise en charge impossible.');
  });

  it('refuses a member whose rights have lapsed at now', () => {
    const run = () => issueVoucher(voucherInput({ now: new Date('2027-01-01T00:00:00.000Z') }));
    expect(run).toThrow('Droits non vérifiés : prise en charge impossible.');
  });

  it('refuses an unknown beneficiary', () => {
    expect(() => issueVoucher(voucherInput({ beneficiaryId: 'ben-x' }))).toThrow(
      'Bénéficiaire inconnu pour cet assuré.',
    );
  });
});
