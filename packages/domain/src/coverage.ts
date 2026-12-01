import type { Bps, Gnf } from './money';
import { gnf } from './money';

export type RightsStatus = 'en_attente' | 'verifie' | 'refuse' | 'expire';
export type Relation = 'titulaire' | 'conjoint' | 'enfant';

export type Beneficiary = {
  id: string;
  fullName: string;
  relation: Relation;
  coverageRateBps: Bps;
};

export type InsuredMember = {
  id: string;
  insurerId: string;
  insurerName: string;
  companyId?: string;
  companyName?: string;
  policyNumber: string;
  memberNumber: string;
  validUntil: Date;
  status: RightsStatus;
  annualCeiling: Gnf;
  consumed: Gnf;
  /** Index 0 is always the titulaire. */
  beneficiaries: Beneficiary[];
};

/** What is left of the annual ceiling; never negative. */
export function remainingCeiling(m: InsuredMember): Gnf {
  return gnf(Math.max(0, m.annualCeiling - m.consumed));
}

/** Rights at an instant: 'expire' once `now` is strictly after `validUntil`, else the stored status. */
export function rightsAt(m: InsuredMember, now: Date): RightsStatus {
  return now.getTime() > m.validUntil.getTime() ? 'expire' : m.status;
}

export function findBeneficiary(m: InsuredMember, id: string): Beneficiary | undefined {
  return m.beneficiaries.find((b) => b.id === id);
}
