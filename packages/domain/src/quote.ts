/**
 * The devis (quote) the pharmacist builds and the patient approves.
 *
 * Coverage is decided per line, not per order. A prescription routinely mixes
 * a fully covered molecule, one covered at a reduced rate, and something the
 * policy does not cover at all — so the 20/80 headline the patient sees is an
 * outcome of the lines, never an input. Computing it the other way round is
 * how you end up billing an insurer for a line they exclude.
 */

import { splitShares } from './care-voucher';
import type { CatalogueItemId } from './catalogue';
import { addGnf, Bps, Gnf, gnf, multiplyGnf, NOT_COVERED, splitCovered, ZERO } from './money';

export type QuoteLineId = string;

export type QuoteLine = {
  id: QuoteLineId;
  /** Catalogue label, e.g. `Amoxicilline 500mg — boîte de 12`. */
  label: string;
  /** The catalogue item, when the line was picked from the catalogue. */
  catalogueItemId?: CatalogueItemId;
  quantity: number;
  unitPrice: Gnf;
  /** The insurer's rate for this line. `NOT_COVERED` falls entirely to the patient. */
  coverageRate: Bps;
  /**
   * The insurer's formulary rate for this item, snapshotted from the order's
   * formulary when the line was added. The pharmacist may still change
   * `coverageRate`, but the counter then shows a warning: the rate never moves
   * silently away from what the insurer publishes.
   */
  formularyRate?: Bps;
  /**
   * Set when the pharmacist dispenses a generic in place of the prescribed
   * brand. Surfaced to the patient as a `substitution` badge — they are
   * entitled to see that what arrives is not literally what was written.
   */
  substitutedFor?: string;
  /** Set when this line cannot proceed without the insurer's accord préalable. */
  requiresPriorAuthorisation?: boolean;
  /** The insurer's authorisation number, once granted. */
  authorisationNumber?: string;
  /**
   * A patient may refuse a single non-covered line and approve the rest.
   * Refused lines stay on the quote for the audit trail but contribute
   * nothing to any total.
   */
  refusedByPatient?: boolean;
};

export type Quote = {
  lines: QuoteLine[];
  /** Charged to the patient in full; insurers do not reimburse delivery. */
  deliveryFee: Gnf;
  /** When the quote stops being honourable and the order expires. */
  expiresAt: Date;
  /** Set once the patient approves, after which prices are frozen. */
  lockedAt?: Date;
};

export function isLineActive(line: QuoteLine): boolean {
  return !line.refusedByPatient;
}

export function lineTotal(line: QuoteLine): Gnf {
  return multiplyGnf(line.unitPrice, line.quantity);
}

export type QuoteTotals = {
  /** Every active medicine line, before the coverage split. */
  medicines: Gnf;
  /** The patient's ticket modérateur across all active lines. */
  patientShare: Gnf;
  /** The tiers-payant share, which becomes the pharmacy's créance. */
  insurerShare: Gnf;
  deliveryFee: Gnf;
  /** What the patient's Mobile Money wallet is actually debited. */
  patientPaysNow: Gnf;
};

/** What is left of the member's annual ceiling, snapshotted on the order. */
export type CeilingSnapshot = { remaining: Gnf };

/**
 * Totals a quote by splitting each active line individually and summing the
 * results. Because every line is split with exact integer arithmetic and the
 * patient absorbs each line's remainder, `patientShare + insurerShare` equals
 * `medicines` exactly — there is no drift to reconcile later.
 *
 * With a `ceiling`, every active line goes through `splitShares` in order and
 * consumes what is left of the annual ceiling, exactly as `preAuthorise` does
 * at checkout (same floor rule): the pharmacy quote, the insurer invoice and
 * the patient's pre-authorisation then agree to the franc. Every insured
 * caller must pass it; without one the split is uncapped (direct baskets,
 * uninsured orders).
 */
export function totalQuote(quote: Quote, ceiling?: CeilingSnapshot): QuoteTotals {
  const active = quote.lines.filter(isLineActive);

  let medicines = ZERO;
  let patientShare = ZERO;
  let insurerShare = ZERO;
  let left: Gnf | undefined = ceiling?.remaining;

  for (const line of active) {
    const total = lineTotal(line);
    // A line still awaiting accord préalable is quoted but not yet billable to
    // the insurer, so it is split as if uncovered until the authorisation lands
    // (and consumes none of the ceiling).
    const effectiveRate =
      line.requiresPriorAuthorisation && !line.authorisationNumber ? NOT_COVERED : line.coverageRate;

    let insurer: Gnf;
    let patient: Gnf;
    if (left === undefined) {
      const split = splitCovered(total, effectiveRate);
      insurer = split.insurer;
      patient = split.patient;
    } else {
      const split = splitShares(total, effectiveRate, left);
      insurer = split.insurerShare;
      patient = split.patientShare;
      left = gnf(left - insurer);
    }

    medicines = addGnf(medicines, total);
    patientShare = addGnf(patientShare, patient);
    insurerShare = addGnf(insurerShare, insurer);
  }

  return {
    medicines,
    patientShare,
    insurerShare,
    deliveryFee: quote.deliveryFee,
    patientPaysNow: addGnf(patientShare, quote.deliveryFee),
  };
}

/** True when the pharmacist set a rate other than the insurer's formulary snapshot. */
export function rateDiffersFromFormulary(line: QuoteLine): boolean {
  return line.formularyRate !== undefined && line.coverageRate !== line.formularyRate;
}

/** Lines the insurer must answer on before the order can move. */
export function pendingAuthorisations(quote: Quote): QuoteLine[] {
  return quote.lines
    .filter(isLineActive)
    .filter((line) => line.requiresPriorAuthorisation && !line.authorisationNumber);
}

export function isBlockedOnInsurer(quote: Quote): boolean {
  return pendingAuthorisations(quote).length > 0;
}

export function isExpired(quote: Quote, now: Date = new Date()): boolean {
  return !quote.lockedAt && quote.expiresAt.getTime() <= now.getTime();
}

/**
 * The share of the medicines the patient carries, as a percentage, for the
 * "Couverture active — 80%" style badge. Derived from the computed totals
 * rather than from the policy, so a quote containing an uncovered line tells
 * the truth about *this* order instead of repeating the headline rate.
 */
export function effectiveCoveragePercent(totals: QuoteTotals): number {
  if (totals.medicines === 0) return 0;
  return Math.round((totals.insurerShare / totals.medicines) * 100);
}

export function emptyQuote(deliveryFee: Gnf, expiresAt: Date): Quote {
  return { lines: [], deliveryFee, expiresAt };
}
