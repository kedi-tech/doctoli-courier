/**
 * Per-medicine pre-authorisation: before dispensing, the patient sees for each
 * line whether the insurer covers it and how the amount splits.
 */

import { splitShares } from './care-voucher';
import type { CatalogueItemId } from './catalogue';
import type { Beneficiary } from './coverage';
import { addGnf, gnf, NOT_COVERED, ZERO, type Bps, type Gnf } from './money';
import type { QuoteLine } from './quote';

export type FormularyEntry = {
  catalogueItemId: CatalogueItemId;
  covered: boolean;
  rateBps?: Bps;
  requiresPriorAuthorisation?: boolean;
};

export type LineDecision = {
  catalogueItemId: CatalogueItemId;
  covered: boolean;
  requiresPriorAuthorisation: boolean;
  insurerShare: Gnf;
  patientShare: Gnf;
};

/**
 * Decides each line in input order, consuming the remaining ceiling as it goes.
 *
 * - Not in the formulary, or `covered: false`: patient pays all.
 * - `requiresPriorAuthorisation`: covered, but the insurer pays 0 until the
 *   accord préalable lands (the same rule as `totalQuote` in quote.ts), and the
 *   ceiling is not consumed.
 * - Otherwise: the entry's `rateBps`, else the beneficiary's rate, capped by
 *   what is left of the ceiling.
 *
 * If the formulary lists the same item twice, the first entry wins.
 */
export function preAuthorise(
  lines: Array<{ catalogueItemId: CatalogueItemId; amount: Gnf }>,
  formulary: FormularyEntry[],
  beneficiary: Beneficiary,
  remaining: Gnf,
): { lines: LineDecision[]; insurerTotal: Gnf; patientTotal: Gnf } {
  const byId = new Map<CatalogueItemId, FormularyEntry>();
  for (const entry of formulary) {
    if (!byId.has(entry.catalogueItemId)) byId.set(entry.catalogueItemId, entry);
  }

  let left = remaining;
  let insurerTotal = ZERO;
  let patientTotal = ZERO;
  const decisions: LineDecision[] = [];

  for (const { catalogueItemId, amount } of lines) {
    const entry = byId.get(catalogueItemId);
    let decision: LineDecision;
    if (!entry || !entry.covered) {
      decision = { catalogueItemId, covered: false, requiresPriorAuthorisation: false, insurerShare: ZERO, patientShare: amount };
    } else if (entry.requiresPriorAuthorisation) {
      decision = { catalogueItemId, covered: true, requiresPriorAuthorisation: true, insurerShare: ZERO, patientShare: amount };
    } else {
      const split = splitShares(amount, entry.rateBps ?? beneficiary.coverageRateBps, left);
      left = gnf(left - split.insurerShare);
      decision = { catalogueItemId, covered: true, requiresPriorAuthorisation: false, ...split };
    }
    insurerTotal = addGnf(insurerTotal, decision.insurerShare);
    patientTotal = addGnf(patientTotal, decision.patientShare);
    decisions.push(decision);
  }

  return { lines: decisions, insurerTotal, patientTotal };
}

/**
 * The coverage fields of a quote line, read from the insurer's formulary for
 * this beneficiary with the rule `preAuthorise` applies (entry rate, else the
 * beneficiary's rate; not listed or `covered: false` → not covered). The rate
 * is written twice: `coverageRate`, which the pharmacist may still change, and
 * `formularyRate`, the snapshot the counter warns against.
 */
export function formularyLine(
  catalogueItemId: CatalogueItemId,
  formulary: FormularyEntry[],
  beneficiary: Pick<Beneficiary, 'coverageRateBps'>,
): Pick<QuoteLine, 'catalogueItemId' | 'coverageRate' | 'formularyRate' | 'requiresPriorAuthorisation'> {
  const entry = formulary.find((e) => e.catalogueItemId === catalogueItemId);
  const rate: Bps = entry?.covered ? (entry.rateBps ?? beneficiary.coverageRateBps) : NOT_COVERED;
  return {
    catalogueItemId,
    coverageRate: rate,
    formularyRate: rate,
    requiresPriorAuthorisation: !!entry?.covered && !!entry.requiresPriorAuthorisation,
  };
}
