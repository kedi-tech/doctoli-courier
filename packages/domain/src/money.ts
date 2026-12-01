/**
 * Money in DÔCTÔLI is always GNF (Guinean Franc), a zero-decimal currency:
 * there are no centimes in circulation. Every amount is therefore a whole
 * number of francs, stored as an integer, and never a float.
 *
 * Floats are banned here on purpose. `0.2 * 100_000` is exact today but the
 * coverage rates come from the insurer and will not stay round, and a
 * half-franc drift between the patient's share and the insurer's claim is a
 * reconciliation bug that only shows up in the bordereau weeks later.
 */

/** A whole number of Guinean Francs. Always an integer, never negative. */
export type Gnf = number & { readonly __brand: 'GNF' };

/**
 * A coverage rate expressed in basis points (1/100th of a percent), so that
 * rates stay integers too. 80% -> 8000 bps.
 */
export type Bps = number & { readonly __brand: 'BPS' };

export const BPS_DENOMINATOR = 10_000;

export function gnf(amount: number): Gnf {
  if (!Number.isInteger(amount)) {
    throw new RangeError(`GNF amounts must be whole francs, received ${amount}`);
  }
  if (amount < 0) {
    throw new RangeError(`GNF amounts must not be negative, received ${amount}`);
  }
  return amount as Gnf;
}

export function bps(rate: number): Bps {
  if (!Number.isInteger(rate)) {
    throw new RangeError(`Coverage rates must be whole basis points, received ${rate}`);
  }
  if (rate < 0 || rate > BPS_DENOMINATOR) {
    throw new RangeError(`Coverage rates must be between 0 and ${BPS_DENOMINATOR}, received ${rate}`);
  }
  return rate as Bps;
}

export const ZERO = gnf(0);
export const FULLY_COVERED = bps(BPS_DENOMINATOR);
export const NOT_COVERED = bps(0);

export function addGnf(...amounts: Gnf[]): Gnf {
  return gnf(amounts.reduce((total, amount) => total + amount, 0));
}

export function multiplyGnf(amount: Gnf, quantity: number): Gnf {
  if (!Number.isInteger(quantity) || quantity < 0) {
    throw new RangeError(`Quantity must be a non-negative integer, received ${quantity}`);
  }
  return gnf(amount * quantity);
}

/**
 * Formats an amount the way it is shown to users in Conakry: space-grouped
 * thousands and a trailing GNF, e.g. `20 000 GNF`.
 *
 * The separator is a non-breaking space so an amount never wraps across two
 * lines — a quote reading "20" at the end of one line and "000 GNF" at the
 * start of the next is exactly the kind of thing that loses a patient's trust.
 */
export function formatGnf(amount: Gnf): string {
  return `${amount.toLocaleString('fr-FR').replace(/ |\s/g, ' ')} GNF`;
}

/**
 * Splits one covered amount between the insurer and the patient.
 *
 * The insurer's share is rounded down and the patient absorbs the remainder,
 * so that `patient + insurer === total` holds exactly, always. Rounding down
 * the insurer's side is the conservative choice: it never bills the insurer a
 * franc more than the rate entitles them to be billed, which is the side an
 * auditor checks.
 */
export function splitCovered(total: Gnf, rate: Bps): { patient: Gnf; insurer: Gnf } {
  const insurer = gnf(Math.floor((total * rate) / BPS_DENOMINATOR));
  return { insurer, patient: gnf(total - insurer) };
}
