/**
 * How reliably an insurer settles pharmacy invoices, shown to pharmacies.
 */

export type SettledClaim = {
  insurerId: string;
  submittedAt: Date;
  decidedAt?: Date;
  paidAt?: Date;
  rejected: boolean;
};

export type InsurerScore = {
  insurerId: string;
  /** Mean days from submission to payment over paid claims; null when none paid. */
  averageDaysToPay: number | null;
  /** Rejected claims as a percentage of decided claims (integer). */
  rejectionRatePct: number;
  /** Number of claims for this insurer. */
  sample: number;
};

const DAY_MS = 86_400_000;

export function insurerScore(insurerId: string, claims: SettledClaim[]): InsurerScore {
  const own = claims.filter((c) => c.insurerId === insurerId);
  const paid = own.filter((c) => c.paidAt);
  const averageDaysToPay =
    paid.length === 0
      ? null
      : Math.round(
          (paid.reduce((sum, c) => sum + (c.paidAt!.getTime() - c.submittedAt.getTime()), 0) /
            paid.length /
            DAY_MS) *
            10,
        ) / 10;
  const decided = own.filter((c) => c.decidedAt || c.rejected);
  const rejected = decided.filter((c) => c.rejected).length;
  return {
    insurerId,
    averageDaysToPay,
    rejectionRatePct: decided.length === 0 ? 0 : Math.round((100 * rejected) / decided.length),
    sample: own.length,
  };
}
