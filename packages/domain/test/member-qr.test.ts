import { describe, expect, it } from 'vitest';
import { bps, gnf } from '../src/money';
import type { InsuredMember } from '../src/coverage';
import {
  MEMBER_QR_TTL_MS,
  encodeMemberQr,
  memberQrRejectionMessage,
  parseMemberQr,
  verifyMemberQr,
  type MemberQr,
  type MemberQrRejection,
} from '../src/member-qr';

const member: InsuredMember = {
  id: 'mem-1',
  insurerId: 'ins-mdc',
  insurerName: 'Mutuelle Démo Conakry',
  policyNumber: 'POL-001',
  memberNumber: 'MDC-0001',
  validUntil: new Date('2030-01-01T00:00:00.000Z'),
  status: 'verifie',
  annualCeiling: gnf(5_000_000),
  consumed: gnf(0),
  beneficiaries: [
    { id: 'ben-1', fullName: 'Diaby Ibrahim', relation: 'titulaire', coverageRateBps: bps(8000) },
    { id: 'ben-2', fullName: 'Sekou Keita', relation: 'conjoint', coverageRateBps: bps(8000) },
  ],
};
const lookup = (id: string) => (id === member.id ? member : undefined);
const t0 = Date.UTC(2026, 10, 23, 12, 0, 0);
const qr: MemberQr = { memberId: 'mem-1', beneficiaryId: 'ben-2', issuedAt: t0, nonce: 'abc123' };
const raw = encodeMemberQr(qr);

describe('member QR', () => {
  it('round-trips', () => {
    expect(raw).toBe(`doctoli:member:mem-1:ben-2:${t0}:abc123`);
    expect(parseMemberQr(raw)).toEqual(qr);
  });
  it('returns null on malformed input', () => {
    expect(parseMemberQr('doctoli:pickup:X')).toBeNull();
    expect(parseMemberQr('doctoli:member:mem-1:ben-2:abc:n')).toBeNull();
    expect(parseMemberQr(`${raw}:extra`)).toBeNull();
    expect(parseMemberQr('doctoli:member:mem-1:ben-2:5:')).toBeNull();
  });
  it('throws when an id or nonce contains a colon', () => {
    expect(() => encodeMemberQr({ ...qr, nonce: 'a:b' })).toThrow(Error);
    expect(() => encodeMemberQr({ ...qr, memberId: 'a:b' })).toThrow(Error);
    expect(() => encodeMemberQr({ ...qr, beneficiaryId: 'a:b' })).toThrow(Error);
  });
  it('accepts a QR just inside the TTL and refuses it at the TTL', () => {
    const ok = verifyMemberQr(raw, t0 + MEMBER_QR_TTL_MS - 1, lookup);
    expect(ok.ok).toBe(true);
    if (ok.ok) expect(ok.beneficiary.id).toBe('ben-2');
    expect(verifyMemberQr(raw, t0 + MEMBER_QR_TTL_MS, lookup)).toEqual({ ok: false, reason: 'expired' });
  });
  it('tolerates 60 s of clock skew, refuses beyond as clock_skew', () => {
    expect(verifyMemberQr(raw, t0 - 60_000, lookup).ok).toBe(true);
    expect(verifyMemberQr(raw, t0 - 60_001, lookup)).toEqual({ ok: false, reason: 'clock_skew' });
  });
  it('tells the patient to fix their phone clock', () => {
    expect(memberQrRejectionMessage('clock_skew')).toBe(
      "L'heure de votre téléphone est incorrecte. Réglez-la puis réessayez.",
    );
  });
  it('rejects garbage as malformed', () => {
    expect(verifyMemberQr('nope', t0, lookup)).toEqual({ ok: false, reason: 'malformed' });
  });
  it('rejects an unknown member', () => {
    const r = encodeMemberQr({ ...qr, memberId: 'zzz' });
    expect(verifyMemberQr(r, t0, lookup)).toEqual({ ok: false, reason: 'unknown_member' });
  });
  it('rejects a beneficiary not on the member', () => {
    const r = encodeMemberQr({ ...qr, beneficiaryId: 'ben-9' });
    expect(verifyMemberQr(r, t0, lookup)).toEqual({ ok: false, reason: 'unknown_beneficiary' });
  });
  it('rejects inactive rights (en_attente, refuse, expire)', () => {
    for (const status of ['en_attente', 'refuse'] as const) {
      const l = () => ({ ...member, status });
      expect(verifyMemberQr(raw, t0, l)).toEqual({ ok: false, reason: 'rights_inactive' });
    }
    const lapsed = () => ({ ...member, validUntil: new Date(t0 - 1) });
    expect(verifyMemberQr(raw, t0, lapsed)).toEqual({ ok: false, reason: 'rights_inactive' });
  });
  it('checks expired before unknown_member', () => {
    const r = encodeMemberQr({ ...qr, memberId: 'zzz' });
    expect(verifyMemberQr(r, t0 + MEMBER_QR_TTL_MS, lookup)).toEqual({ ok: false, reason: 'expired' });
  });
  it('has a French message for every rejection', () => {
    const all: MemberQrRejection[] = [
      'malformed',
      'clock_skew',
      'expired',
      'unknown_member',
      'unknown_beneficiary',
      'rights_inactive',
    ];
    for (const r of all) expect(memberQrRejectionMessage(r).length).toBeGreaterThan(0);
  });
});
