/**
 * Checks run on an ordonnance before it is dispensed against an insurer:
 * expiry, whether the prescriber is in the insurer's network, and whether the
 * same ordonnance has already been used.
 */

import { DEFAULT_VALIDITY_DAYS, expiryFrom } from './prescription';

export type PrescriptionIssue = 'expiree' | 'doublon' | 'prescripteur_non_partenaire';

export type PrescriptionFingerprint = {
  /** Whose prescription it is: two patients given the same standard lines hold two prescriptions. */
  beneficiaryId: string;
  prescriberId: string;
  /** YYYY-MM-DD, UTC. */
  issuedOn: string;
  /** Sorted, de-duplicated catalogue ids. */
  lines: string[];
};

type PrescriptionInput = { beneficiaryId: string; prescriberId: string; issuedAt: Date; lineIds: string[] };

/**
 * `${beneficiaryId}|${prescriberId}|${YYYY-MM-DD UTC}|${sorted unique lineIds joined by ','}`.
 * Line order and repeated ids do not change it, so a re-photographed or
 * re-typed copy of the same ordonnance is still recognised. The beneficiary is
 * part of it: one doctor writing the same standard prescription for two
 * patients on the same day is two prescriptions, not a duplicate.
 */
export function fingerprint(p: PrescriptionInput): string {
  const issuedOn = p.issuedAt.toISOString().slice(0, 10);
  const lines = [...new Set(p.lineIds)].sort();
  return `${p.beneficiaryId}|${p.prescriberId}|${issuedOn}|${lines.join(',')}`;
}

/** Issues in a fixed order: expiree, prescripteur_non_partenaire, doublon. */
export function checkPrescription(
  p: PrescriptionInput,
  ctx: { now: Date; partnerIds: ReadonlySet<string>; seenFingerprints: ReadonlySet<string> },
): PrescriptionIssue[] {
  const issues: PrescriptionIssue[] = [];
  // Uses the same expiry rule as prescription.ts so the two cannot drift.
  if (ctx.now.getTime() > expiryFrom(p.issuedAt, DEFAULT_VALIDITY_DAYS).getTime()) {
    issues.push('expiree');
  }
  if (!ctx.partnerIds.has(p.prescriberId)) {
    issues.push('prescripteur_non_partenaire');
  }
  if (ctx.seenFingerprints.has(fingerprint(p))) {
    issues.push('doublon');
  }
  return issues;
}

export function issueLabel(i: PrescriptionIssue): string {
  switch (i) {
    case 'expiree':
      return 'Ordonnance expirée';
    case 'prescripteur_non_partenaire':
      return 'Prescripteur hors réseau de votre assureur';
    case 'doublon':
      return 'Ordonnance déjà utilisée';
  }
}
