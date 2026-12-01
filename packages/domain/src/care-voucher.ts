/**
 * The bon de prise en charge électronique: what the establishment holds before
 * care is given, and what tells the patient up front what they will pay (the
 * ticket modérateur).
 */

import { findBeneficiary, remainingCeiling, rightsAt, type InsuredMember } from './coverage';
import { BPS_DENOMINATOR, gnf, splitCovered, type Bps, type Gnf } from './money';

/**
 * Splits an amount between insurer and patient, capped by what is left of the
 * annual ceiling.
 *
 * Builds on `splitCovered`, which already floors the insurer's share
 * (floor(amount × rate / 10 000)) and gives the patient the remainder. The only
 * addition here is the ceiling cap: the insurer never pays more than
 * `remaining`, and whatever it does not pay falls to the patient, so
 * `insurerShare + patientShare === amount` still holds exactly.
 */
export function splitShares(amount: Gnf, rateBps: Bps, remaining: Gnf): { insurerShare: Gnf; patientShare: Gnf } {
  if (!Number.isInteger(rateBps) || rateBps < 0 || rateBps > BPS_DENOMINATOR) {
    throw new RangeError(`Coverage rates must be between 0 and ${BPS_DENOMINATOR}, received ${rateBps}`);
  }
  const { insurer } = splitCovered(amount, rateBps);
  const insurerShare = gnf(Math.min(insurer, remaining));
  return { insurerShare, patientShare: gnf(amount - insurerShare) };
}

export type CareVoucher = {
  id: string;
  memberId: string;
  beneficiaryId: string;
  establishmentId: string;
  act: string;
  tariff: Gnf;
  insurerShare: Gnf;
  /** The ticket modérateur. */
  patientShare: Gnf;
  issuedAt: Date;
  status: 'emis' | 'utilise' | 'annule';
};

/** Refusal to issue a voucher. French, because the reception desk shows it as is. */
export class CareVoucherError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CareVoucherError';
  }
}

export function issueVoucher(input: {
  member: InsuredMember;
  beneficiaryId: string;
  establishmentId: string;
  act: string;
  tariff: Gnf;
  now: Date;
  id: string;
}): CareVoucher {
  const { member, beneficiaryId, establishmentId, act, tariff, now, id } = input;
  if (rightsAt(member, now) !== 'verifie') {
    throw new CareVoucherError('Droits non vérifiés : prise en charge impossible.');
  }
  const beneficiary = findBeneficiary(member, beneficiaryId);
  if (!beneficiary) {
    throw new CareVoucherError('Bénéficiaire inconnu pour cet assuré.');
  }
  const { insurerShare, patientShare } = splitShares(tariff, beneficiary.coverageRateBps, remainingCeiling(member));
  return {
    id,
    memberId: member.id,
    beneficiaryId,
    establishmentId,
    act,
    tariff,
    insurerShare,
    patientShare,
    issuedAt: now,
    status: 'emis',
  };
}
