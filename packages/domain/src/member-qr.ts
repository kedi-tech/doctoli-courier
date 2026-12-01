import { findBeneficiary, rightsAt, type Beneficiary, type InsuredMember } from './coverage';

/** A member QR is valid for this long after it was issued. */
export const MEMBER_QR_TTL_MS = 120_000;

/**
 * Clock skew tolerated between the patient's phone and the verifier: a QR
 * issued up to 60 s "in the future" is accepted; further than that is refused
 * as `clock_skew` — the phone's clock is wrong, not the card.
 */
const MAX_CLOCK_SKEW_MS = 60_000;

export type MemberQr = {
  memberId: string;
  beneficiaryId: string;
  issuedAt: number;
  nonce: string;
};

const PREFIX = 'doctoli:member:';

/** Format: `doctoli:member:<memberId>:<beneficiaryId>:<issuedAt>:<nonce>`. Fields must not contain ':'. */
export function encodeMemberQr(q: MemberQr): string {
  for (const [name, value] of [
    ['memberId', q.memberId],
    ['beneficiaryId', q.beneficiaryId],
    ['nonce', q.nonce],
  ] as const) {
    if (value.includes(':')) {
      throw new Error(`MemberQr.${name} must not contain ':'`);
    }
  }
  return `${PREFIX}${q.memberId}:${q.beneficiaryId}:${q.issuedAt}:${q.nonce}`;
}

/** Returns null on any malformed input. */
export function parseMemberQr(raw: string): MemberQr | null {
  if (!raw.startsWith(PREFIX)) return null;
  const parts = raw.slice(PREFIX.length).split(':');
  if (parts.length !== 4) return null;
  const [memberId, beneficiaryId, issuedAtRaw, nonce] = parts as [string, string, string, string];
  if (!memberId || !beneficiaryId || !nonce || !/^\d+$/.test(issuedAtRaw)) return null;
  const issuedAt = Number(issuedAtRaw);
  if (!Number.isSafeInteger(issuedAt)) return null;
  return { memberId, beneficiaryId, issuedAt, nonce };
}

export type MemberQrRejection =
  | 'malformed'
  /** Issued more than 60 s in the verifier's future: the phone's clock is wrong. */
  | 'clock_skew'
  | 'expired'
  | 'unknown_member'
  | 'unknown_beneficiary'
  | 'rights_inactive';

/**
 * Order of checks: malformed → clock_skew (issued more than 60 s in the
 * future) → expired → unknown_member → unknown_beneficiary → rights_inactive.
 * Advisory only: the server is authoritative.
 */
export function verifyMemberQr(
  raw: string,
  now: number,
  lookup: (memberId: string) => InsuredMember | undefined,
):
  | { ok: true; member: InsuredMember; beneficiary: Beneficiary }
  | { ok: false; reason: MemberQrRejection } {
  const qr = parseMemberQr(raw);
  if (!qr) return { ok: false, reason: 'malformed' };
  if (qr.issuedAt > now + MAX_CLOCK_SKEW_MS) return { ok: false, reason: 'clock_skew' };
  if (now - qr.issuedAt >= MEMBER_QR_TTL_MS) return { ok: false, reason: 'expired' };
  const member = lookup(qr.memberId);
  if (!member) return { ok: false, reason: 'unknown_member' };
  const beneficiary = findBeneficiary(member, qr.beneficiaryId);
  if (!beneficiary) return { ok: false, reason: 'unknown_beneficiary' };
  if (rightsAt(member, new Date(now)) !== 'verifie') return { ok: false, reason: 'rights_inactive' };
  return { ok: true, member, beneficiary };
}

const MESSAGES: Record<MemberQrRejection, string> = {
  malformed: 'Ce code n’est pas une carte d’assuré DÔCTÔLI valide.',
  clock_skew: "L'heure de votre téléphone est incorrecte. Réglez-la puis réessayez.",
  expired: 'Ce code a expiré. Demandez à l’assuré d’en générer un nouveau.',
  unknown_member: 'Assuré introuvable.',
  unknown_beneficiary: 'Ce bénéficiaire ne figure pas sur la police de l’assuré.',
  rights_inactive: 'Les droits de cet assuré ne sont pas actifs.',
};

export function memberQrRejectionMessage(r: MemberQrRejection): string {
  return MESSAGES[r];
}
