import { describe, expect, it } from 'vitest';
import { detectFraud, fraudLabel, type ClaimForFraud } from '../src/fraud';
import { gnf } from '../src/money';

const day = 86_400_000;
const t0 = new Date('2026-03-01T08:00:00Z').getTime();
const M = 'm-diaby-ibrahim';
/** Default: each claim 20 days apart, unique fingerprint, so nothing trips. */
const c = (id: string, o: Partial<ClaimForFraud> = {}): ClaimForFraud => ({
  id,
  memberId: M,
  pharmacyId: 'ph-1',
  prescriptionFingerprint: `fp-${id}`,
  amount: gnf(10_000),
  submittedAt: new Date(t0 + Number(id.replace(/\D/g, '') || 0) * 20 * day),
  ...o,
});
const ctx = { ceilingFor: () => gnf(1_000_000), consumedFor: () => gnf(0) };
const mk = (id: string, d: number) => c(id, { submittedAt: new Date(t0 + d * day) });

describe('detectFraud', () => {
  it('clean set returns []', () => {
    expect(detectFraud([c('c1'), c('c2'), c('c3')], ctx)).toEqual([]);
  });
  it('doublon_ordonnance: same pharmacy, same fingerprint', () => {
    const r = detectFraud(
      [c('c2', { prescriptionFingerprint: 'X' }), c('c1', { prescriptionFingerprint: 'X' })],
      ctx,
    );
    expect(r).toEqual([{ kind: 'doublon_ordonnance', claimIds: ['c1', 'c2'], memberId: M }]);
  });
  it('multi_pharmacies: same fingerprint, 2 pharmacies', () => {
    const r = detectFraud(
      [
        c('c1', { prescriptionFingerprint: 'X' }),
        c('c2', { prescriptionFingerprint: 'X', pharmacyId: 'ph-2' }),
      ],
      ctx,
    );
    expect(r).toEqual([{ kind: 'multi_pharmacies', claimIds: ['c1', 'c2'], memberId: M }]);
  });
  it('never groups the same fingerprint across two members', () => {
    const r = detectFraud(
      [
        c('c1', { prescriptionFingerprint: 'X' }),
        c('c2', { prescriptionFingerprint: 'X', memberId: 'm-other' }),
        c('c3', { prescriptionFingerprint: 'X', memberId: 'm-other', pharmacyId: 'ph-2' }),
      ],
      ctx,
    );
    // c2 and c3 belong to the same member in two pharmacies; c1 is someone else's.
    expect(r).toEqual([{ kind: 'multi_pharmacies', claimIds: ['c2', 'c3'], memberId: 'm-other' }]);
  });
  it('mixed: one fingerprint billed twice at one pharmacy and once at another', () => {
    const r = detectFraud(
      [
        c('c1', { prescriptionFingerprint: 'X' }),
        c('c2', { prescriptionFingerprint: 'X' }),
        c('c3', { prescriptionFingerprint: 'X', pharmacyId: 'ph-2' }),
      ],
      ctx,
    );
    expect(r).toEqual([
      { kind: 'doublon_ordonnance', claimIds: ['c1', 'c2'], memberId: M },
      { kind: 'multi_pharmacies', claimIds: ['c1', 'c2', 'c3'], memberId: M },
    ]);
  });
  it('plafond_depasse: consumption already past the ceiling flags every claim', () => {
    const r = detectFraud([c('c1', { amount: gnf(1) }), c('c2', { amount: gnf(1) })], {
      ceilingFor: () => gnf(100_000),
      consumedFor: () => gnf(120_000),
    });
    expect(r).toEqual([
      { kind: 'plafond_depasse', claimIds: ['c1'], memberId: M },
      { kind: 'plafond_depasse', claimIds: ['c2'], memberId: M },
    ]);
  });
  it('plafond_depasse: running total exceeds ceiling', () => {
    const r = detectFraud([c('c1', { amount: gnf(60_000) }), c('c2', { amount: gnf(60_000) })], {
      ceilingFor: () => gnf(100_000),
      consumedFor: () => gnf(0),
    });
    expect(r).toEqual([{ kind: 'plafond_depasse', claimIds: ['c2'], memberId: M }]);
  });
  it('plafond_depasse accumulates from consumedFor', () => {
    const r = detectFraud([c('c1', { amount: gnf(20_000) })], {
      ceilingFor: () => gnf(100_000),
      consumedFor: () => gnf(90_000),
    });
    expect(r.map((s) => s.kind)).toEqual(['plafond_depasse']);
  });
  it('ecart_position: one signal per claim over 500 m', () => {
    const r = detectFraud(
      [
        c('c1', { locationVarianceMetres: 501 }),
        c('c2', { locationVarianceMetres: 500 }),
        c('c3', { locationVarianceMetres: 900 }),
      ],
      ctx,
    );
    expect(r).toEqual([
      { kind: 'ecart_position', claimIds: ['c1'], memberId: M },
      { kind: 'ecart_position', claimIds: ['c3'], memberId: M },
    ]);
  });
  it('frequence_anormale: 4 claims within 7 days (inclusive)', () => {
    const r = detectFraud([mk('c1', 0), mk('c2', 2), mk('c3', 5), mk('c4', 7), mk('c5', 30)], ctx);
    expect(r).toEqual([
      { kind: 'frequence_anormale', claimIds: ['c1', 'c2', 'c3', 'c4'], memberId: M },
    ]);
  });
  it('3 claims in a week is not flagged; 4 claims over 8 days neither', () => {
    expect(detectFraud([mk('c1', 0), mk('c2', 1), mk('c3', 2)], ctx)).toEqual([]);
    expect(detectFraud([mk('c1', 0), mk('c2', 3), mk('c3', 6), mk('c4', 8)], ctx)).toEqual([]);
  });
  it('sorts by kind then memberId', () => {
    const r = detectFraud(
      [
        c('c1', { memberId: 'm-b', locationVarianceMetres: 600 }),
        c('c2', { memberId: 'm-a', locationVarianceMetres: 600 }),
        c('c3', { memberId: 'm-c', prescriptionFingerprint: 'X' }),
        c('c4', { memberId: 'm-c', prescriptionFingerprint: 'X' }),
      ],
      ctx,
    );
    expect(r.map((s) => `${s.kind}:${s.memberId}`)).toEqual([
      'doublon_ordonnance:m-c',
      'ecart_position:m-a',
      'ecart_position:m-b',
    ]);
  });
  it('labels in French', () => {
    expect(fraudLabel('doublon_ordonnance')).toBe('Ordonnance facturée deux fois');
    expect(fraudLabel('multi_pharmacies')).toBe('Même ordonnance dans plusieurs pharmacies');
    expect(fraudLabel('plafond_depasse')).toBe('Plafond annuel dépassé');
    expect(fraudLabel('ecart_position')).toBe("Livraison loin de l'adresse");
    expect(fraudLabel('frequence_anormale')).toBe('Fréquence de réclamations anormale');
  });
});
